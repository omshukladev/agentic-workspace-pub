import { Prisma } from "@/lib/generated/prisma/client";
import { prisma } from "@/lib/prisma";
import { knowledgeConfig } from "./config";
import { embedQuestion } from "./embeddings";
import { KnowledgeUnavailableError } from "./errors";
import { denseSearch } from "./qdrant";
import type { AskChunkType } from "./types";

export type RetrievedChunk = {
  id: string;
  workspaceId: string;
  chunkType: AskChunkType;
  sourceId: string;
  content: string;
  workspace: { name: string };
};

type Candidate = {
  chunkId: string;
  workspaceId: string;
  score: number;
};

type SelectionChunk = {
  chunkType: AskChunkType;
  content: string;
};

type QuestionIntent = {
  wantsSummary: boolean;
  wantsArchitecture: boolean;
  wantsTableContent: boolean;
  specificTable: string | null;
};

const SUMMARY_BOOST = 0.012;
const TABLE_BOOST = 0.008;
const EXACT_TABLE_BOOST = 0.012;
const CANVAS_DETAIL_BOOST = 0.012;
const HEADING_PENALTY = 0.02;
const GENERIC_INTRO_PENALTY = 0.02;
const CANVAS_TITLE_PENALTY = 0.008;

function questionIntent(question: string): QuestionIntent {
  const lower = question.toLowerCase();
  const wantsSummary =
    /\btables\b|\blist\b|\boverview\b|\bsummary\b|\bwhat do (?:we|i) have\b|\bwhat (?:is|'s) in\b/.test(
      lower
    );
  const wantsArchitecture =
    /\b(architect\w*|diagram|system design|components?|infrastructure|topology)\b/.test(lower) ||
    /\bhow does\b.*\bwork\b/.test(lower);
  const wantsTableContent = /\b(columns?|fields?|schema|tables?)\b/.test(lower);
  const specificTable = wantsSummary
    ? null
    : lower.match(/\b([a-z][a-z0-9_]*)\s+tables?\b/)?.[1] ?? null;

  return { wantsSummary, wantsArchitecture, wantsTableContent, specificTable };
}

function isHeadingOnlyChunk(chunk: SelectionChunk) {
  return chunk.chunkType === "DOC_BLOCK" && /^Section: .+\nType: Heading \d+\n/m.test(chunk.content);
}

function isGenericIntroChunk(chunk: SelectionChunk) {
  if (chunk.chunkType !== "DOC_BLOCK") return false;
  const lines = chunk.content.split("\n");
  const typeIndex = lines.findIndex((line) => line.startsWith("Type: "));
  if (typeIndex === -1 || lines[typeIndex] !== "Type: Paragraph") return false;
  const body = lines.slice(typeIndex + 1).join(" ").trim();
  return /^(This|The) (document|workspace|page) (outlines|describes|covers|contains)\b/i.test(body);
}

function isTableChunk(chunk: SelectionChunk) {
  if (chunk.chunkType === "CANVAS_SHAPE") return /^Table: /m.test(chunk.content);
  return chunk.chunkType === "DOC_BLOCK" && /^Type: Table$/m.test(chunk.content);
}

function isArchitectureDetailChunk(chunk: SelectionChunk) {
  return chunk.chunkType === "CANVAS_SHAPE" && /^(?:Shape: |Arrow: ")/m.test(chunk.content);
}

function isCanvasTitleChunk(chunk: SelectionChunk) {
  return chunk.chunkType === "CANVAS_SHAPE" && /^Text\nLabel: /m.test(chunk.content);
}

function tableName(chunk: SelectionChunk) {
  if (chunk.chunkType === "CANVAS_SHAPE") {
    return chunk.content.match(/^Table: ([^\n]+)/m)?.[1]?.trim() ?? null;
  }
  if (chunk.chunkType !== "DOC_BLOCK") return null;

  const section = chunk.content.match(/^Section: .* > ([^\n]+)$/m)?.[1]?.trim();
  return section ? section.replace(/^\d+\.\s*/, "") : null;
}

function selectionPriority(score: number, chunk: SelectionChunk, intent: QuestionIntent) {
  let priority = score;

  if (intent.wantsSummary && chunk.chunkType === "WORKSPACE_SUMMARY") priority += SUMMARY_BOOST;
  if (intent.wantsTableContent && isTableChunk(chunk)) priority += TABLE_BOOST;
  if (
    intent.specificTable &&
    isTableChunk(chunk) &&
    tableName(chunk)?.toLowerCase() === intent.specificTable
  ) {
    priority += EXACT_TABLE_BOOST;
  }
  if (intent.wantsArchitecture && isArchitectureDetailChunk(chunk)) {
    priority += CANVAS_DETAIL_BOOST;
  }
  if (isHeadingOnlyChunk(chunk)) priority -= HEADING_PENALTY;
  if (isGenericIntroChunk(chunk)) priority -= GENERIC_INTRO_PENALTY;
  if (isCanvasTitleChunk(chunk)) priority -= CANVAS_TITLE_PENALTY;

  return priority;
}

export async function retrieveChunks(
  question: string,
  workspaceIds: string[]
): Promise<RetrievedChunk[]> {
  if (!workspaceIds.length) return [];

  const config = knowledgeConfig();

  let queryVector: number[];
  try {
    queryVector = await embedQuestion(question);
  } catch (error) {
    // A query embedding failure cannot fall back to dense search, and answering without the
    // vector would not be grounded. Fail closed with the same 503 path.
    throw new KnowledgeUnavailableError("Could not embed the question.", { cause: error });
  }

  const dense = await denseSearch(
    queryVector,
    workspaceIds,
    config.denseLimit,
    config.scoreThreshold
  );
  const keyword = await keywordSearch(question, workspaceIds, config.keywordLimit);

  const merged = new Map<string, Candidate>();
  const add = (chunkId: string, workspaceId: string, score: number) => {
    if (!chunkId || !workspaceId) return;
    const current = merged.get(chunkId);
    if (current) current.score += score;
    else merged.set(chunkId, { chunkId, workspaceId, score });
  };

  dense.forEach((hit, index) => {
    add(hit.chunkId, hit.workspaceId, 1 / (config.rrfK + index + 1));
  });
  keyword.forEach((hit, index) => {
    add(hit.id, hit.workspaceId, 1 / (config.rrfK + index + 1));
  });

  const allowed = new Set(workspaceIds);
  const intent = questionIntent(question);
  const candidateIds = [...merged.keys()];
  if (!candidateIds.length) return [];

  const rows = await prisma.knowledgeChunk.findMany({
    where: { id: { in: candidateIds }, workspaceId: { in: workspaceIds } },
    select: {
      id: true,
      workspaceId: true,
      chunkType: true,
      sourceId: true,
      content: true,
      workspace: { select: { name: true } },
    },
  });
  const byId = new Map(rows.map((row) => [row.id, row]));

  const ranked = [...merged.values()]
    .filter((candidate) => allowed.has(candidate.workspaceId))
    .map((candidate) => ({ candidate, row: byId.get(candidate.chunkId) }))
    .filter(
      (entry): entry is { candidate: Candidate; row: (typeof rows)[number] } =>
        Boolean(entry.row)
    )
    .sort(
      (a, b) =>
        selectionPriority(b.candidate.score, b.row, intent) -
        selectionPriority(a.candidate.score, a.row, intent)
    );

  const selected: RetrievedChunk[] = [];
  const perWorkspace = new Map<string, number>();

  for (const { row } of ranked) {
    if (selected.length >= config.maxChunks) break;
    const count = perWorkspace.get(row.workspaceId) ?? 0;
    if (count >= config.maxPerWorkspace) continue;

    selected.push({
      id: row.id,
      workspaceId: row.workspaceId,
      chunkType: row.chunkType as AskChunkType,
      sourceId: row.sourceId,
      content: row.content,
      workspace: row.workspace,
    });
    perWorkspace.set(row.workspaceId, count + 1);
  }

  return selected;
}

async function keywordSearch(question: string, workspaceIds: string[], limit: number) {
  if (!workspaceIds.length) return [];

  return prisma.$queryRaw<Array<{ id: string; workspaceId: string }>>(Prisma.sql`
    SELECT "id", "workspaceId"
    FROM "KnowledgeChunk"
    WHERE "workspaceId" IN (${Prisma.join(workspaceIds)})
      AND "searchVector" @@ websearch_to_tsquery('simple', ${question})
    ORDER BY ts_rank_cd("searchVector", websearch_to_tsquery('simple', ${question})) DESC
    LIMIT ${limit}
  `);
}
