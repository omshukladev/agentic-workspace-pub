import { QdrantClient } from "@qdrant/js-client-rest";
import { knowledgeConfig } from "./config";
import { KnowledgeUnavailableError } from "./errors";

export type QdrantPoint = {
  id: string;
  vector: number[];
  payload: Record<string, unknown>;
};

let client: QdrantClient | null = null;
let clientSignature = "";
let ensurePromise: Promise<void> | null = null;

export function isQdrantConfigured() {
  const config = knowledgeConfig();
  return Boolean(config.qdrantUrl && config.qdrantApiKey);
}

function getClient() {
  const config = knowledgeConfig();
  if (!config.qdrantUrl || !config.qdrantApiKey) {
    throw new KnowledgeUnavailableError("Knowledge search is not configured.");
  }

  const signature = `${config.qdrantUrl}\n${config.qdrantApiKey}`;
  if (!client || clientSignature !== signature) {
    client = new QdrantClient({
      url: config.qdrantUrl,
      apiKey: config.qdrantApiKey,
      checkCompatibility: false,
    });
    clientSignature = signature;
    ensurePromise = null;
  }

  return client;
}

// Every Qdrant failure becomes the same 503 path. A missing collection or a bad key must never
// turn into a model answer built from nothing.
async function call<T>(label: string, operation: () => Promise<T>): Promise<T> {
  try {
    return await operation();
  } catch (error) {
    if (error instanceof KnowledgeUnavailableError) throw error;
    throw new KnowledgeUnavailableError(`Knowledge search is temporarily unavailable (${label}).`, {
      cause: error,
    });
  }
}

export async function ensureCollection() {
  const config = knowledgeConfig();
  const qdrant = getClient();

  const exists = await call("collection check", () => qdrant.collectionExists(config.collection));
  if (!exists.exists) {
    await call("collection create", () =>
      qdrant.createCollection(config.collection, {
        vectors: { size: config.embeddingDimension, distance: "Cosine" },
      })
    );
  }

  const info = await call("collection info", () => qdrant.getCollection(config.collection));
  const payloadSchema = (info as { payload_schema?: Record<string, unknown> }).payload_schema ?? {};

  const vectorConfig = (
    info as { config?: { params?: { vectors?: { size?: number } } } }
  ).config?.params?.vectors;
  if (vectorConfig?.size && vectorConfig.size !== config.embeddingDimension) {
    throw new KnowledgeUnavailableError(
      `The Qdrant collection has ${vectorConfig.size} dimensions but ${config.embeddingDimension} is configured. Recreate the collection before asking.`
    );
  }

  if (!payloadSchema.workspaceId) {
    await call("workspace payload index", () =>
      qdrant.createPayloadIndex(config.collection, {
        field_name: "workspaceId",
        field_schema: "keyword",
        wait: true,
      })
    );
  }

  if (!payloadSchema.chunkType) {
    await call("chunkType payload index", () =>
      qdrant.createPayloadIndex(config.collection, {
        field_name: "chunkType",
        field_schema: "keyword",
        wait: true,
      })
    );
  }
}

// One collection check per process. The qdrant:init script does it once for a fresh deployment;
// this keeps a serverless instance honest without a round trip on every ask.
export async function ensureCollectionReady() {
  if (!ensurePromise) {
    ensurePromise = ensureCollection().catch((error) => {
      ensurePromise = null;
      throw error;
    });
  }
  return ensurePromise;
}

export async function healthCheck() {
  const qdrant = getClient();
  await call("health check", () => qdrant.getCollections());
}

export async function deleteCollection() {
  const config = knowledgeConfig();
  const qdrant = getClient();
  await call("collection delete", () => qdrant.deleteCollection(config.collection));
  ensurePromise = null;
}

export async function upsertPoints(points: QdrantPoint[]) {
  if (!points.length) return;

  const config = knowledgeConfig();
  const qdrant = getClient();

  for (let index = 0; index < points.length; index += 64) {
    const batch = points.slice(index, index + 64);
    await call("point upsert", () =>
      qdrant.upsert(config.collection, {
        wait: true,
        points: batch,
      })
    );
  }
}

export async function deletePoints(pointIds: string[]) {
  if (!pointIds.length) return;

  const config = knowledgeConfig();
  const qdrant = getClient();
  await call("point delete", () =>
    qdrant.delete(config.collection, {
      wait: true,
      points: pointIds,
    })
  );
}

export async function deleteWorkspacePoints(workspaceId: string) {
  const config = knowledgeConfig();
  const qdrant = getClient();
  await call("workspace point delete", () =>
    qdrant.delete(config.collection, {
      wait: true,
      filter: { must: [{ key: "workspaceId", match: { value: workspaceId } }] },
    })
  );
}

export type DenseHit = {
  chunkId: string;
  workspaceId: string;
  score: number;
};

export async function denseSearch(
  vector: number[],
  workspaceIds: string[],
  limit: number,
  scoreThreshold: number
) {
  if (!workspaceIds.length) return [];

  const config = knowledgeConfig();
  const qdrant = getClient();

  const response = await call("dense search", () =>
    qdrant.query(config.collection, {
      query: vector,
      filter: { must: [{ key: "workspaceId", match: { any: workspaceIds } }] },
      limit,
      with_payload: true,
      score_threshold: scoreThreshold,
    })
  );

  const hits: DenseHit[] = [];
  for (const point of response.points ?? []) {
    const payload = point.payload as Record<string, unknown> | null | undefined;
    const chunkId = typeof payload?.chunkId === "string" ? payload.chunkId : "";
    const workspaceId = typeof payload?.workspaceId === "string" ? payload.workspaceId : "";
    if (!chunkId || !workspaceId) continue;
    hits.push({ chunkId, workspaceId, score: point.score ?? 0 });
  }

  return hits;
}
