import { randomUUID } from "node:crypto";
import { prisma } from "@/lib/prisma";
import type { Prisma } from "@/lib/generated/prisma/client";
import {
  KnowledgeChunkType,
  KnowledgeSourceStatus,
  KnowledgeSourceType,
} from "@/lib/generated/prisma/enums";
import type { KnowledgeChunkDraft } from "./types";
import { knowledgeConfig } from "./config";
import { hashJson, sha256 } from "./hash";
import { buildDocChunks } from "./chunk-doc";
import { buildCanvasChunks } from "./chunk-canvas";
import { buildWorkspaceChunks } from "./chunk-workspace";
import { embedDocumentTexts } from "./embeddings";
import { deletePoints, upsertPoints } from "./qdrant";
import { KnowledgeUnavailableError } from "./errors";

type WorkspaceSurface = {
  id: string;
  name: string;
  description: string | null;
  docContent: unknown;
  canvasContent: unknown;
};

type SourceRow = {
  id: string;
  workspaceId: string;
  sourceType: KnowledgeSourceType;
  contentHash: string;
  status: KnowledgeSourceStatus;
  updatedAt: Date;
};

type PreparedSource = {
  chunks: KnowledgeChunkDraft[];
  hash: string;
  label: string;
};

export type ReindexSummary = {
  warnings: string[];
  indexedWorkspaces: number;
};

class IndexBudgetExceeded extends Error {
  constructor() {
    super("Indexing budget exhausted");
    this.name = "IndexBudgetExceeded";
  }
}

function chunkTypeFor(sourceType: KnowledgeSourceType): KnowledgeChunkType {
  if (sourceType === KnowledgeSourceType.DOC) return KnowledgeChunkType.DOC_BLOCK;
  if (sourceType === KnowledgeSourceType.CANVAS) return KnowledgeChunkType.CANVAS_SHAPE;
  return KnowledgeChunkType.WORKSPACE_SUMMARY;
}

function draftKey(sourceId: string, chunkIndex: number) {
  return `${sourceId}\u0000${chunkIndex}`;
}

async function loadWorkspace(workspaceId: string): Promise<WorkspaceSurface | null> {
  const workspace = await prisma.workspace.findUnique({
    where: { id: workspaceId },
    select: {
      id: true,
      name: true,
      description: true,
      doc: { select: { content: true } },
      canvas: { select: { content: true } },
    },
  });

  if (!workspace) return null;

  return {
    id: workspace.id,
    name: workspace.name,
    description: workspace.description,
    docContent: workspace.doc?.content ?? null,
    canvasContent: workspace.canvas?.content ?? null,
  };
}

async function ensureSources(workspaceId: string) {
  const sourceTypes = [
    KnowledgeSourceType.DOC,
    KnowledgeSourceType.CANVAS,
    KnowledgeSourceType.WORKSPACE,
  ];

  // createMany + skipDuplicates never touches an existing row, so an in-flight INDEXING claim
  // keeps its updatedAt and can still expire after two minutes.
  await prisma.knowledgeSource.createMany({
    data: sourceTypes.map((sourceType) => ({ workspaceId, sourceType })),
    skipDuplicates: true,
  });

  return prisma.knowledgeSource.findMany({
    where: { workspaceId },
    select: {
      id: true,
      workspaceId: true,
      sourceType: true,
      contentHash: true,
      status: true,
      updatedAt: true,
    },
  });
}

function sourceLabel(sourceType: KnowledgeSourceType) {
  if (sourceType === KnowledgeSourceType.DOC) return "Doc";
  if (sourceType === KnowledgeSourceType.CANVAS) return "Canvas";
  return "Workspace summary";
}

// The hash is cheap; chunking runs only for a source that is actually stale.
function sourceHash(sourceType: KnowledgeSourceType, workspace: WorkspaceSurface) {
  if (sourceType === KnowledgeSourceType.DOC) return hashJson(workspace.docContent);
  if (sourceType === KnowledgeSourceType.CANVAS) return hashJson(workspace.canvasContent);
  return buildWorkspaceChunks(workspace).hash;
}

function sourceChunks(sourceType: KnowledgeSourceType, workspace: WorkspaceSurface) {
  if (sourceType === KnowledgeSourceType.DOC) return buildDocChunks(workspace.docContent);
  if (sourceType === KnowledgeSourceType.CANVAS) return buildCanvasChunks(workspace.canvasContent);
  return buildWorkspaceChunks(workspace).chunks;
}

async function claimSource(source: SourceRow) {
  const config = knowledgeConfig();
  const staleClaim = new Date(Date.now() - config.sourceClaimMs);

  const result = await prisma.knowledgeSource.updateMany({
    where: {
      id: source.id,
      OR: [
        { status: { not: KnowledgeSourceStatus.INDEXING } },
        { updatedAt: { lt: staleClaim } },
      ],
    },
    data: { status: KnowledgeSourceStatus.INDEXING },
  });

  return result.count === 1;
}

async function releaseSource(
  sourceId: string,
  status: KnowledgeSourceStatus,
  message: string | null = null
) {
  await prisma.knowledgeSource
    .update({
      where: { id: sourceId },
      data: { status, lastError: message },
    })
    .catch(() => undefined);
}

async function indexSource(
  source: SourceRow,
  prepared: PreparedSource,
  deadline: number,
  force: boolean
) {
  const config = knowledgeConfig();
  const chunkType = chunkTypeFor(source.sourceType);

  const existing = await prisma.knowledgeChunk.findMany({
    where: { workspaceId: source.workspaceId, chunkType },
    select: {
      id: true,
      sourceId: true,
      chunkIndex: true,
      contentHash: true,
      qdrantPointId: true,
    },
  });

  const existingByKey = new Map(
    existing.map((row) => [draftKey(row.sourceId, row.chunkIndex), row])
  );

  const toEmbed = prepared.chunks.filter((draft) => {
    if (force) return true;
    const current = existingByKey.get(draftKey(draft.sourceId, draft.chunkIndex));
    return !current || current.contentHash !== sha256(draft.content);
  });

  if (deadline && Date.now() >= deadline) throw new IndexBudgetExceeded();

  const embedIndexByKey = new Map(
    toEmbed.map((draft, index) => [draftKey(draft.sourceId, draft.chunkIndex), index])
  );

  let vectors: number[][] = [];
  if (toEmbed.length) {
    const signal = deadline
      ? AbortSignal.timeout(Math.max(1, deadline - Date.now()))
      : undefined;

    try {
      vectors = await embedDocumentTexts(
        toEmbed.map((draft) => draft.content),
        signal
      );
    } catch (error) {
      if (deadline && Date.now() >= deadline) throw new IndexBudgetExceeded();
      throw error;
    }
  }

  const upserts = prepared.chunks.map((draft) => {
    const key = draftKey(draft.sourceId, draft.chunkIndex);
    const current = existingByKey.get(key);
    const contentHash = sha256(draft.content);
    const changed = force || !current || current.contentHash !== contentHash;
    const embedIndex = embedIndexByKey.get(key);

    return {
      draft,
      current,
      changed,
      contentHash,
      chunkId: current?.id ?? randomUUID(),
      qdrantPointId: current?.qdrantPointId ?? randomUUID(),
      vector: changed && embedIndex !== undefined ? vectors[embedIndex] : undefined,
    };
  });

  const changedRows = upserts.filter((row) => row.changed);
  const points = changedRows.map((row) => ({
    id: row.qdrantPointId,
    vector: row.vector as number[],
    payload: {
      chunkId: row.chunkId,
      workspaceId: source.workspaceId,
      chunkType,
      sourceId: row.draft.sourceId,
      chunkIndex: row.draft.chunkIndex,
      contentHash: row.contentHash,
      embeddingModel: config.embeddingModel,
    },
  }));

  await upsertPoints(points);

  if (changedRows.length) {
    await prisma.$transaction(
      changedRows.map((row) =>
        prisma.knowledgeChunk.upsert({
          where: {
            workspaceId_chunkType_sourceId_chunkIndex: {
              workspaceId: source.workspaceId,
              chunkType,
              sourceId: row.draft.sourceId,
              chunkIndex: row.draft.chunkIndex,
            },
          },
          create: {
            id: row.chunkId,
            workspaceId: source.workspaceId,
            chunkType,
            sourceId: row.draft.sourceId,
            chunkIndex: row.draft.chunkIndex,
            content: row.draft.content,
            qdrantPointId: row.qdrantPointId,
            embeddingModel: config.embeddingModel,
            contentHash: row.contentHash,
            tokenCount: row.draft.tokenCount,
            metadata: row.draft.metadata as Prisma.InputJsonValue,
          },
          update: {
            content: row.draft.content,
            qdrantPointId: row.qdrantPointId,
            embeddingModel: config.embeddingModel,
            contentHash: row.contentHash,
            tokenCount: row.draft.tokenCount,
            metadata: row.draft.metadata as Prisma.InputJsonValue,
          },
        })
      ),
      { timeout: config.indexTransactionMs }
    );
  }

  const draftKeys = new Set(
    prepared.chunks.map((draft) => draftKey(draft.sourceId, draft.chunkIndex))
  );
  const removed = existing.filter((row) => !draftKeys.has(draftKey(row.sourceId, row.chunkIndex)));

  if (removed.length) {
    await deletePoints(removed.map((row) => row.qdrantPointId));
    await prisma.knowledgeChunk.deleteMany({
      where: { id: { in: removed.map((row) => row.id) } },
    });
  }

  await prisma.knowledgeSource.update({
    where: { id: source.id },
    data: {
      status: KnowledgeSourceStatus.READY,
      contentHash: prepared.hash,
      chunkCount: prepared.chunks.length,
      lastIndexedAt: new Date(),
      lastError: null,
    },
  });
}

// Reindex every stale source in the given workspace scope, stopping at the budget. A source that
// was claimed and then cut off goes back to PENDING so a later ask can retry it. Qdrant failures
// bubble up (503); document embedding failures mark one source FAILED and the rest still answer.
// `force` re-embeds every chunk and re-upserts every point, which is what rebuilds Qdrant from
// Postgres after the collection is dropped.
export async function reindexWorkspaces(
  workspaceIds: string[],
  deadline: number,
  options: { force?: boolean; budgetMs?: number } = {}
): Promise<ReindexSummary> {
  const config = knowledgeConfig();
  const force = options.force ?? false;
  const budgetSeconds = Math.round((options.budgetMs ?? config.indexBudgetMs) / 1000);
  const warnings: string[] = [];
  let indexedWorkspaces = 0;

  for (let index = 0; index < workspaceIds.length; index += 1) {
    if (Date.now() >= deadline) {
      const remaining = workspaceIds.length - index;
      warnings.push(
        `Indexing stopped at the ${budgetSeconds} second budget. ${remaining} workspace(s) will be indexed later.`
      );
      break;
    }

    const workspace = await loadWorkspace(workspaceIds[index]);
    if (!workspace) continue;

    const sources = await ensureSources(workspace.id);
    if (!sources.length) continue;

    let workspaceFailed = false;

    for (const source of sources) {
      if (Date.now() >= deadline) {
        warnings.push(
          `Indexing stopped at the ${budgetSeconds} second budget. Some sources will be indexed later.`
        );
        return { warnings, indexedWorkspaces };
      }

      const label = sourceLabel(source.sourceType);
      let hash: string;

      try {
        hash = sourceHash(source.sourceType, workspace);
      } catch (error) {
        const message = error instanceof Error ? error.message : "Unknown indexing error";
        workspaceFailed = true;
        warnings.push(`Could not read ${workspace.name} (${label}): ${message}`);
        continue;
      }

      const stale = force || source.status !== KnowledgeSourceStatus.READY || source.contentHash !== hash;
      if (!stale) continue;

      const claimed = await claimSource(source);
      if (!claimed) {
        warnings.push(`${workspace.name}: ${label} is already being indexed.`);
        continue;
      }

      try {
        const prepared: PreparedSource = {
          chunks: sourceChunks(source.sourceType, workspace),
          hash,
          label,
        };
        await indexSource(source, prepared, deadline, force);
      } catch (error) {
        if (error instanceof IndexBudgetExceeded) {
          await releaseSource(source.id, KnowledgeSourceStatus.PENDING);
          warnings.push(
            `${workspace.name}: indexing stopped at the ${budgetSeconds} second budget.`
          );
          return { warnings, indexedWorkspaces };
        }

        if (error instanceof KnowledgeUnavailableError) {
          await releaseSource(source.id, KnowledgeSourceStatus.FAILED, error.message);
          throw error;
        }

        const message = error instanceof Error ? error.message : "Unknown indexing error";
        await releaseSource(source.id, KnowledgeSourceStatus.FAILED, message);
        workspaceFailed = true;
        warnings.push(`Could not index ${workspace.name} (${label}): ${message}`);
      }
    }

    if (!workspaceFailed) indexedWorkspaces += 1;
  }

  return { warnings, indexedWorkspaces };
}
