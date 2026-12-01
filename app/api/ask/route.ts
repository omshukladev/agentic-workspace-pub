import { google } from "@ai-sdk/google";
import {
  createUIMessageStream,
  createUIMessageStreamResponse,
  streamText,
  type UIMessage,
} from "ai";
import { checkUser } from "@/actions/check-user";
import { prisma } from "@/lib/prisma";
import { ASK_SYSTEM_PROMPT, buildAskPrompt, latestUserText, noAnswerText, toAskSource } from "@/lib/knowledge/answer";
import { createCitationStream } from "@/lib/knowledge/citations";
import { knowledgeConfig } from "@/lib/knowledge/config";
import { KnowledgeUnavailableError } from "@/lib/knowledge/errors";
import { reindexWorkspaces } from "@/lib/knowledge/indexer";
import { ensureCollectionReady } from "@/lib/knowledge/qdrant";
import { retrieveChunks, type RetrievedChunk } from "@/lib/knowledge/retrieval";
import { resolveAskScope } from "@/lib/knowledge/scope";
import type { AskMeta, AskUIMessage } from "@/lib/knowledge/types";
import { askUsage, cleanupOldQueries } from "@/lib/knowledge/usage";

export const runtime = "nodejs";
export const maxDuration = 120;

// The answer model occasionally ends with finishReason "other" and no safety signal. One buffered
// retry recovers it. Each attempt is aborted before the route deadline so a slow first call cannot
// leave a dropped stream; the retry is skipped once the route has spent 60 seconds.
const ATTEMPT_TIMEOUT_MS = 55_000;
const RETRY_CUTOFF_MS = 60_000;
const MAX_OUTPUT_TOKENS = 1_200;
const INTERRUPTED_TEXT = "The answer was interrupted before it finished. Please ask again.";

type AskBody = {
  messages: UIMessage[];
  scope: "workspace" | "organization";
  workspaceIds?: string[];
};

function parseBody(value: unknown): AskBody | null {
  if (typeof value !== "object" || value === null) return null;
  const body = value as Record<string, unknown>;

  if (value === null || !Array.isArray(body.messages) || body.messages.length === 0) return null;
  if (body.scope !== "workspace" && body.scope !== "organization") return null;

  const messagesValid = body.messages.every((message) => {
    if (typeof message !== "object" || message === null) return false;
    const candidate = message as Record<string, unknown>;
    return (
      (candidate.role === "user" || candidate.role === "assistant" || candidate.role === "system") &&
      Array.isArray(candidate.parts)
    );
  });
  if (!messagesValid) return null;

  if (body.workspaceIds !== undefined) {
    if (
      !Array.isArray(body.workspaceIds) ||
      body.workspaceIds.some((id) => typeof id !== "string")
    ) {
      return null;
    }
  }

  if (body.scope === "workspace" && (!Array.isArray(body.workspaceIds) || !body.workspaceIds.length)) {
    return null;
  }

  return {
    messages: body.messages as UIMessage[],
    scope: body.scope,
    workspaceIds: body.workspaceIds as string[] | undefined,
  };
}

type AnswerAttempt = {
  text: string;
  finishReason: string;
};

// Test only hooks: a local run can force a provider finish or slow an attempt so the retry,
// interrupted, abort, and skip branches can be exercised deterministically. They stay inert
// unless KNOWLEDGE_TEST_HOOKS is 1, and never run in a production build.
//   KNOWLEDGE_TEST_HOOKS=1
//   KNOWLEDGE_TEST_FINISH=other | other-once | length | content-filter | stop
//   KNOWLEDGE_TEST_ATTEMPT_TIMEOUT_MS, KNOWLEDGE_TEST_RETRY_CUTOFF_MS, KNOWLEDGE_TEST_DELAY_MS
function testValue(name: string): string | undefined {
  if (process.env.NODE_ENV === "production") return undefined;
  if (process.env.KNOWLEDGE_TEST_HOOKS !== "1") return undefined;
  return process.env[name];
}

function testNumber(name: string): number | null {
  const raw = testValue(name);
  if (!raw) return null;
  const value = Number(raw);
  return Number.isFinite(value) && value >= 0 ? value : null;
}

function forcedFinish(attemptNumber: number): string | null {
  const forced = testValue("KNOWLEDGE_TEST_FINISH");
  if (!forced) return null;
  if (forced === "other-once") return attemptNumber === 1 ? "other" : null;
  return forced;
}

async function waitBeforeAttempt(ms: number, signal: AbortSignal) {
  if (signal.aborted) throw signal.reason;
  await new Promise<void>((resolve, reject) => {
    const timer = setTimeout(resolve, ms);
    signal.addEventListener(
      "abort",
      () => {
        clearTimeout(timer);
        reject(signal.reason);
      },
      { once: true }
    );
  });
}

async function runAnswerAttempt(
  question: string,
  chunks: RetrievedChunk[],
  attemptNumber: number
): Promise<AnswerAttempt> {
  const signal = AbortSignal.timeout(testNumber("KNOWLEDGE_TEST_ATTEMPT_TIMEOUT_MS") ?? ATTEMPT_TIMEOUT_MS);
  const delayMs = testNumber("KNOWLEDGE_TEST_DELAY_MS");
  if (delayMs) await waitBeforeAttempt(delayMs, signal);

  const result = streamText({
    model: google("gemini-3.5-flash-lite"),
    system: ASK_SYSTEM_PROMPT,
    prompt: buildAskPrompt(question, chunks),
    maxOutputTokens: MAX_OUTPUT_TOKENS,
    abortSignal: signal,
  });

  let text = "";
  for await (const delta of result.textStream) text += delta;

  const finishReason =
    forcedFinish(attemptNumber) ?? (await Promise.resolve(result.finishReason).catch(() => "unknown"));
  return { text, finishReason };
}

export async function POST(req: Request) {
  const user = await checkUser();
  if (!user) return new Response("Unauthorized", { status: 401 });

  let rawBody: unknown;
  try {
    rawBody = await req.json();
  } catch {
    return new Response("Invalid request body", { status: 400 });
  }

  const body = parseBody(rawBody);
  if (!body) return new Response("Invalid request body", { status: 400 });

  const question = latestUserText(body.messages);
  if (!question) return new Response("A question is required", { status: 400 });

  const scope = await resolveAskScope({
    localUserId: user.id,
    clerkUserId: user.clerkId,
    workspaceIds: body.workspaceIds,
  });
  if (!scope) return new Response("Workspace not found", { status: 404 });

  const usage = await askUsage(user.id);
  if (!usage.allowed) {
    return new Response(
      `Daily ask limit reached (${usage.limit} asks per UTC day). It resets at ${usage.resetAt.toISOString()}.`,
      { status: 429 }
    );
  }

  cleanupOldQueries();

  const startedAt = Date.now();
  const config = knowledgeConfig();
  const warnings = [...scope.warnings];

  if (scope.workspaceIds.length) {
    try {
      await ensureCollectionReady();
    } catch (error) {
      if (error instanceof KnowledgeUnavailableError) {
        console.error("[ask] Qdrant unavailable", error);
        return new Response("Knowledge search is temporarily unavailable. Please try again.", {
          status: 503,
        });
      }
      throw error;
    }

    const deadline = Date.now() + config.indexBudgetMs;

    try {
      const reindex = await reindexWorkspaces(scope.workspaceIds, deadline);
      warnings.push(...reindex.warnings);
    } catch (error) {
      if (error instanceof KnowledgeUnavailableError) {
        console.error("[ask] reindex failed", error);
        return new Response("Knowledge search is temporarily unavailable. Please try again.", {
          status: 503,
        });
      }
      throw error;
    }
  }

  let chunks;
  try {
    chunks = await retrieveChunks(question, scope.allowedWorkspaceIds);
  } catch (error) {
    if (error instanceof KnowledgeUnavailableError) {
      console.error("[ask] retrieval failed", error);
      return new Response("Knowledge search is temporarily unavailable. Please try again.", {
        status: 503,
      });
    }
    throw error;
  }

  const query = await prisma.knowledgeQuery.create({
    data: {
      userId: user.id,
      ownerId: scope.ownerId,
      question,
      scopeWorkspaceIds: scope.allowedWorkspaceIds,
      retrievedChunkIds: chunks.map((chunk) => chunk.id),
      latencyMs: Date.now() - startedAt,
    },
  });

  const sources = chunks.map(toAskSource);
  const meta: AskMeta = {
    searchedWorkspaces: scope.workspaces,
    warnings,
    noResults: chunks.length === 0,
  };

  const stream = createUIMessageStream<AskUIMessage>({
    execute: async ({ writer }) => {
      const textId = "answer";
      let citationWarning = sources.length === 0;
      let finishReason: string | null = null;
      let retried = false;
      let interrupted = false;

      writer.write({ type: "start" });
      writer.write({ type: "data-sources", data: sources });
      writer.write({ type: "data-ask-meta", data: meta });
      writer.write({ type: "text-start", id: textId });

      try {
        if (!chunks.length) {
          writer.write({ type: "text-delta", id: textId, delta: noAnswerText(scope.workspaces) });
          citationWarning = true;
        } else {
          let attemptNumber = 0;
          let attempt = await runAnswerAttempt(question, chunks, ++attemptNumber);
          finishReason = attempt.finishReason;

          const retryCutoffMs = testNumber("KNOWLEDGE_TEST_RETRY_CUTOFF_MS") ?? RETRY_CUTOFF_MS;
          if (attempt.finishReason === "other" && Date.now() - startedAt < retryCutoffMs) {
            retried = true;
            attempt = await runAnswerAttempt(question, chunks, ++attemptNumber);
            finishReason = attempt.finishReason;
          }

          if (attempt.finishReason === "other") {
            interrupted = true;
            citationWarning = true;
            writer.write({ type: "text-delta", id: textId, delta: INTERRUPTED_TEXT });
          } else {
            const citations = createCitationStream(sources.length);
            const text = citations.push(attempt.text) + citations.flush().text;
            citationWarning = citations.counts().valid === 0;
            if (text) writer.write({ type: "text-delta", id: textId, delta: text });
          }

          if (citationWarning) {
            console.warn("[ask] answer had no valid citation", {
              question: question.slice(0, 100),
              finishReason,
              retried,
              interrupted,
              rawTail: attempt.text.slice(-120),
            });
          }
        }
      } catch (error) {
        console.error("[ask] answer stream failed", error);
        finishReason = finishReason ?? "error";
        writer.write({
          type: "text-delta",
          id: textId,
          delta: "The answer could not be completed. Please try again.",
        });
        citationWarning = true;
      }

      writer.write({ type: "text-end", id: textId });
      writer.write({ type: "data-ask-meta", data: { ...meta, citationWarning } });
      writer.write({ type: "finish", finishReason: "stop" });

      await prisma.knowledgeQuery
        .update({
          where: { id: query.id },
          data: {
            latencyMs: Date.now() - startedAt,
            finishReason,
            retried,
            interrupted,
          },
        })
        .catch(() => undefined);
    },
    onError: () => "The answer stream failed.",
  });

  return createUIMessageStreamResponse({ stream });
}
