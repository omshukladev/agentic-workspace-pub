import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("@/actions/check-user", () => ({ checkUser: vi.fn() }));
vi.mock("@/lib/prisma", () => ({
  prisma: { knowledgeQuery: { create: vi.fn(), update: vi.fn() } },
}));
vi.mock("@/lib/knowledge/scope", () => ({ resolveAskScope: vi.fn() }));
vi.mock("@/lib/knowledge/usage", () => ({
  askUsage: vi.fn(),
  cleanupOldQueries: vi.fn(),
}));
vi.mock("@/lib/knowledge/qdrant", () => ({
  ensureCollectionReady: vi.fn(),
  upsertPoints: vi.fn(),
  deletePoints: vi.fn(),
}));
vi.mock("@/lib/knowledge/indexer", () => ({
  reindexWorkspaces: vi.fn(),
}));
vi.mock("@/lib/knowledge/retrieval", () => ({ retrieveChunks: vi.fn() }));
vi.mock("ai", async (importOriginal) => {
  const actual = await importOriginal<typeof import("ai")>();
  return {
    ...actual,
    streamText: vi.fn(() => ({
      textStream: (async function* () {
        yield "Blog posts are retained for ";
        yield "365 days [1].";
      })(),
      finishReason: Promise.resolve("stop"),
      text: Promise.resolve("Blog posts are retained for 365 days [1]."),
    })),
  };
});

import { streamText } from "ai";
import { checkUser } from "@/actions/check-user";
import { prisma } from "@/lib/prisma";
import { resolveAskScope } from "@/lib/knowledge/scope";
import { askUsage } from "@/lib/knowledge/usage";
import { ensureCollectionReady } from "@/lib/knowledge/qdrant";
import { reindexWorkspaces } from "@/lib/knowledge/indexer";
import { retrieveChunks } from "@/lib/knowledge/retrieval";
import { POST } from "./route";

const checkUserMock = checkUser as unknown as ReturnType<typeof vi.fn>;
const streamTextMock = streamText as unknown as ReturnType<typeof vi.fn>;
const scopeMock = resolveAskScope as unknown as ReturnType<typeof vi.fn>;
const usageMock = askUsage as unknown as ReturnType<typeof vi.fn>;
const retrieveMock = retrieveChunks as unknown as ReturnType<typeof vi.fn>;
const ensureMock = ensureCollectionReady as unknown as ReturnType<typeof vi.fn>;
const reindexMock = reindexWorkspaces as unknown as ReturnType<typeof vi.fn>;

const prismaMock = prisma as unknown as {
  knowledgeQuery: {
    create: ReturnType<typeof vi.fn>;
    update: ReturnType<typeof vi.fn>;
  };
};

function request(body: unknown) {
  return new Request("http://localhost/api/ask", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify(body),
  });
}

const validBody = {
  scope: "organization",
  messages: [
    {
      id: "m1",
      role: "user",
      parts: [{ type: "text", text: "What is the retention policy?" }],
    },
  ],
};

const source = {
  id: "c1",
  workspaceId: "w1",
  chunkType: "DOC_BLOCK",
  sourceId: "b1",
  content: "Retention is 365 days.",
  workspace: { name: "Blog Policy" },
};

function defaultAnswer() {
  return {
    textStream: (async function* () {
      yield "Blog posts are retained for ";
      yield "365 days [1].";
    })(),
    finishReason: Promise.resolve("stop"),
    text: Promise.resolve("Blog posts are retained for 365 days [1]."),
  };
}

beforeEach(() => {
  vi.clearAllMocks();
  streamTextMock.mockImplementation(defaultAnswer);
  checkUserMock.mockResolvedValue({ id: "u1", clerkId: "c1" });
  scopeMock.mockResolvedValue({
    ownerId: "o1",
    workspaceIds: ["w1"],
    allowedWorkspaceIds: ["w1"],
    workspaces: [{ id: "w1", name: "Blog Policy" }],
    warnings: [],
  });
  usageMock.mockResolvedValue({ allowed: true, limit: 50, used: 1, resetAt: new Date() });
  ensureMock.mockResolvedValue(undefined);
  reindexMock.mockResolvedValue({ warnings: [], indexedWorkspaces: 1 });
  retrieveMock.mockResolvedValue([]);
  prismaMock.knowledgeQuery.create.mockResolvedValue({ id: "q1" });
  prismaMock.knowledgeQuery.update.mockResolvedValue({});
});

afterEach(() => {
  vi.unstubAllEnvs();
});

describe("POST /api/ask", () => {
  it("returns 401 when no user is signed in", async () => {
    checkUserMock.mockResolvedValue(null);

    const response = await POST(request(validBody));

    expect(response.status).toBe(401);
  });

  it("returns 400 for a body with no messages", async () => {
    const response = await POST(request({ scope: "organization", messages: [] }));
    expect(response.status).toBe(400);
  });

  it("returns 400 for an unknown scope", async () => {
    const response = await POST(request({ ...validBody, scope: "team" }));
    expect(response.status).toBe(400);
  });

  it("returns 404 when the workspace is not visible to the user", async () => {
    scopeMock.mockResolvedValue(null);

    const response = await POST(request(validBody));

    expect(response.status).toBe(404);
  });

  it("returns 429 when the daily ask limit is reached", async () => {
    usageMock.mockResolvedValue({
      allowed: false,
      limit: 1,
      used: 1,
      resetAt: new Date("2026-01-01T00:00:00Z"),
    });

    const response = await POST(request(validBody));

    expect(response.status).toBe(429);
    expect(await response.text()).toContain("Daily ask limit reached");
  });

  it("streams the no answer text and the no results flag when nothing matches", async () => {
    const response = await POST(request(validBody));
    const body = await response.text();

    expect(response.status).toBe(200);
    expect(body).toContain("I could not find an answer");
    expect(body).toContain('"noResults":true');
    expect(body).toContain('"citationWarning":true');
  });

  it("streams the model answer with the retrieved sources", async () => {
    retrieveMock.mockResolvedValue([source]);

    const response = await POST(request(validBody));
    const body = await response.text();

    expect(response.status).toBe(200);
    expect(body).toContain("365 days [1].");
    expect(body).toContain('"workspaceName":"Blog Policy"');
    expect(body).toContain('"citationWarning":false');
    expect(prismaMock.knowledgeQuery.update).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({
          finishReason: "stop",
          retried: false,
          interrupted: false,
        }),
      })
    );
  });

  it("reindexes the capped list but retrieves from every accessible workspace", async () => {
    scopeMock.mockResolvedValue({
      ownerId: "o1",
      workspaceIds: ["w1"],
      allowedWorkspaceIds: ["w1", "w2"],
      workspaces: [{ id: "w1", name: "Blog Policy" }],
      warnings: ["The scope has 21 workspaces. Only the 20 most recently updated were searched."],
    });

    const response = await POST(request(validBody));
    await response.text();

    expect(reindexMock).toHaveBeenCalledWith(["w1"], expect.any(Number));
    expect(retrieveMock).toHaveBeenCalledWith("What is the retention policy?", ["w1", "w2"]);
  });

  it("retries an interrupted answer and returns only the retry text", async () => {
    retrieveMock.mockResolvedValue([source]);
    streamTextMock.mockReturnValueOnce({
      textStream: (async function* () {
        yield "The columns";
      })(),
      finishReason: Promise.resolve("other"),
      text: Promise.resolve("The columns"),
    });

    const response = await POST(request(validBody));
    const body = await response.text();

    expect(streamTextMock).toHaveBeenCalledTimes(2);
    expect(streamTextMock.mock.calls[1]?.[0]).toMatchObject({ maxOutputTokens: 1200 });
    expect(body).not.toContain("The columns");
    expect(body).toContain("365 days [1].");
    expect(body).toContain('"citationWarning":false');
    expect(prismaMock.knowledgeQuery.update).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({ retried: true, interrupted: false }),
      })
    );
  });

  it("shows only the interrupted notice when both attempts end other", async () => {
    retrieveMock.mockResolvedValue([source]);
    streamTextMock.mockReturnValue({
      textStream: (async function* () {
        yield "The columns";
      })(),
      finishReason: Promise.resolve("other"),
      text: Promise.resolve("The columns"),
    });

    const response = await POST(request(validBody));
    const body = await response.text();

    expect(streamTextMock).toHaveBeenCalledTimes(2);
    expect(body).not.toContain("The columns");
    expect(body).toContain("interrupted before it finished");
    expect(body).toContain('"citationWarning":true');
    expect(prismaMock.knowledgeQuery.update).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({ retried: true, interrupted: true, finishReason: "other" }),
      })
    );
  });

  it("forces one other finish through the test hook and returns the retry", async () => {
    retrieveMock.mockResolvedValue([source]);
    vi.stubEnv("KNOWLEDGE_TEST_HOOKS", "1");
    vi.stubEnv("KNOWLEDGE_TEST_FINISH", "other-once");

    const response = await POST(request(validBody));
    const body = await response.text();

    expect(streamTextMock).toHaveBeenCalledTimes(2);
    expect(body).toContain("365 days [1].");
    expect(body).not.toContain("interrupted before it finished");
    expect(prismaMock.knowledgeQuery.update).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({ finishReason: "stop", retried: true, interrupted: false }),
      })
    );
  });

  it("skips the retry once the cutoff has passed", async () => {
    retrieveMock.mockResolvedValue([source]);
    vi.stubEnv("KNOWLEDGE_TEST_HOOKS", "1");
    vi.stubEnv("KNOWLEDGE_TEST_FINISH", "other");
    vi.stubEnv("KNOWLEDGE_TEST_RETRY_CUTOFF_MS", "0");

    const response = await POST(request(validBody));
    const body = await response.text();

    expect(streamTextMock).toHaveBeenCalledTimes(1);
    expect(body).not.toContain("365 days [1].");
    expect(body).toContain("interrupted before it finished");
    expect(prismaMock.knowledgeQuery.update).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({ finishReason: "other", retried: false, interrupted: true }),
      })
    );
  });

  it("aborts an attempt that outlives the timeout", async () => {
    retrieveMock.mockResolvedValue([source]);
    vi.stubEnv("KNOWLEDGE_TEST_HOOKS", "1");
    vi.stubEnv("KNOWLEDGE_TEST_ATTEMPT_TIMEOUT_MS", "20");
    vi.stubEnv("KNOWLEDGE_TEST_DELAY_MS", "500");
    const errorSpy = vi.spyOn(console, "error").mockImplementation(() => {});

    const response = await POST(request(validBody));
    const body = await response.text();

    expect(streamTextMock).not.toHaveBeenCalled();
    expect(body).toContain("could not be completed");
    expect(body).toContain('"citationWarning":true');
    expect(prismaMock.knowledgeQuery.update).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({ finishReason: "error", retried: false, interrupted: false }),
      })
    );
    errorSpy.mockRestore();
  });

  it("leaves the test hooks inert without the opt in", async () => {
    retrieveMock.mockResolvedValue([source]);
    vi.stubEnv("KNOWLEDGE_TEST_FINISH", "other");

    const response = await POST(request(validBody));
    const body = await response.text();

    expect(streamTextMock).toHaveBeenCalledTimes(1);
    expect(body).toContain("365 days [1].");
    expect(prismaMock.knowledgeQuery.update).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({ finishReason: "stop", retried: false, interrupted: false }),
      })
    );
  });

  it("passes a length finish through as terminal", async () => {
    retrieveMock.mockResolvedValue([source]);
    streamTextMock.mockReturnValueOnce({
      textStream: (async function* () {
        yield "Blog posts are retained for ";
        yield "365 days [1].";
      })(),
      finishReason: Promise.resolve("length"),
      text: Promise.resolve("Blog posts are retained for 365 days [1]."),
    });

    const response = await POST(request(validBody));
    const body = await response.text();

    expect(streamTextMock).toHaveBeenCalledTimes(1);
    expect(body).toContain("365 days [1].");
    expect(body).not.toContain("interrupted before it finished");
    expect(prismaMock.knowledgeQuery.update).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({ finishReason: "length", retried: false }),
      })
    );
  });
});
