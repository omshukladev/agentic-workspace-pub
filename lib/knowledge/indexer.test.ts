import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("@/lib/prisma", () => ({
  prisma: {
    workspace: { findUnique: vi.fn() },
    knowledgeSource: {
      createMany: vi.fn(),
      findMany: vi.fn(),
      updateMany: vi.fn(),
      update: vi.fn(),
    },
    knowledgeChunk: {
      findMany: vi.fn(),
      upsert: vi.fn(),
      deleteMany: vi.fn(),
    },
    $transaction: vi.fn(),
  },
}));

vi.mock("./embeddings", () => ({ embedDocumentTexts: vi.fn() }));
vi.mock("./qdrant", () => ({ upsertPoints: vi.fn(), deletePoints: vi.fn() }));

import { prisma } from "@/lib/prisma";
import { embedDocumentTexts } from "./embeddings";
import { upsertPoints } from "./qdrant";
import { reindexWorkspaces } from "./indexer";

const mockPrisma = prisma as unknown as {
  workspace: { findUnique: ReturnType<typeof vi.fn> };
  knowledgeSource: {
    createMany: ReturnType<typeof vi.fn>;
    findMany: ReturnType<typeof vi.fn>;
    updateMany: ReturnType<typeof vi.fn>;
    update: ReturnType<typeof vi.fn>;
  };
  knowledgeChunk: {
    findMany: ReturnType<typeof vi.fn>;
    upsert: ReturnType<typeof vi.fn>;
    deleteMany: ReturnType<typeof vi.fn>;
  };
  $transaction: ReturnType<typeof vi.fn>;
};

const embedMock = embedDocumentTexts as unknown as ReturnType<typeof vi.fn>;
const upsertPointsMock = upsertPoints as unknown as ReturnType<typeof vi.fn>;

const docContent = [
  {
    id: "p1",
    type: "paragraph",
    props: {},
    content: [{ type: "text", text: "Retention is 365 days." }],
    children: [],
  },
];

beforeEach(() => {
  vi.clearAllMocks();

  mockPrisma.workspace.findUnique.mockResolvedValue({
    id: "w1",
    name: "Blog Policy",
    description: null,
    doc: { content: docContent },
    canvas: { content: null },
  });
  mockPrisma.knowledgeSource.createMany.mockResolvedValue({ count: 3 });
  mockPrisma.knowledgeSource.findMany.mockResolvedValue([
    {
      id: "s-doc",
      workspaceId: "w1",
      sourceType: "DOC",
      contentHash: "",
      status: "PENDING",
      updatedAt: new Date(0),
    },
  ]);
  mockPrisma.knowledgeSource.updateMany.mockResolvedValue({ count: 1 });
  mockPrisma.knowledgeSource.update.mockResolvedValue({});
  mockPrisma.knowledgeChunk.findMany.mockResolvedValue([]);
  mockPrisma.knowledgeChunk.upsert.mockReturnValue(Promise.resolve({}));
  mockPrisma.$transaction.mockResolvedValue([]);
  embedMock.mockResolvedValue([[0.1, 0.2, 0.3]]);
  upsertPointsMock.mockResolvedValue(undefined);
});

describe("reindexWorkspaces", () => {
  it("passes the configured timeout to the chunk upsert transaction", async () => {
    await reindexWorkspaces(["w1"], Date.now() + 60_000);

    expect(mockPrisma.$transaction).toHaveBeenCalledTimes(1);
    const [, options] = mockPrisma.$transaction.mock.calls[0];
    expect(options).toEqual({ timeout: 15_000 });
  });

  it("writes each changed chunk before the transaction", async () => {
    await reindexWorkspaces(["w1"], Date.now() + 60_000);

    expect(embedMock).toHaveBeenCalledTimes(1);
    expect(upsertPointsMock).toHaveBeenCalledTimes(1);
    expect(mockPrisma.$transaction.mock.calls[0][0]).toHaveLength(1);
  });

  it("marks the source READY after a successful index", async () => {
    await reindexWorkspaces(["w1"], Date.now() + 60_000);

    expect(mockPrisma.knowledgeSource.update).toHaveBeenCalledWith(
      expect.objectContaining({
        where: { id: "s-doc" },
        data: expect.objectContaining({ status: "READY", lastError: null }),
      })
    );
  });

  it("warns and marks the source FAILED when the transaction rejects", async () => {
    mockPrisma.$transaction.mockRejectedValue(new Error("Transaction API error: expired"));

    const result = await reindexWorkspaces(["w1"], Date.now() + 60_000);

    expect(result.warnings.join(" ")).toContain("Transaction API error");
    expect(mockPrisma.knowledgeSource.update).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({ status: "FAILED" }),
      })
    );
  });

  it("stops with a budget warning when the deadline has passed", async () => {
    const result = await reindexWorkspaces(["w1", "w2"], Date.now() - 1);

    expect(result.warnings.join(" ")).toContain("budget");
    expect(mockPrisma.workspace.findUnique).not.toHaveBeenCalled();
  });
});
