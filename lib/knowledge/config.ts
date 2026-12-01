// Retrieval settings are starting values from spec 0001. They live here so the ask route, the
// lazy indexer, and the scripts all read the same numbers.
export function knowledgeConfig() {
  return {
    qdrantUrl: process.env.QDRANT_URL?.trim() ?? "",
    qdrantApiKey: process.env.QDRANT_API_KEY?.trim() ?? "",
    collection: process.env.QDRANT_COLLECTION?.trim() || "omshukla-knowledge",

    dailyAskLimit: intEnv("KNOWLEDGE_DAILY_ASK_LIMIT", 50),
    embeddingModel: process.env.KNOWLEDGE_EMBEDDING_MODEL?.trim() || "gemini-embedding-2",
    embeddingDimension: intEnv("KNOWLEDGE_EMBEDDING_DIMENSION", 1536),

    denseLimit: 40,
    keywordLimit: 40,
    rrfK: 60,
    scoreThreshold: 0.35,
    maxChunks: 8,
    maxPerWorkspace: 3,

    maxIndexWorkspaces: 20,
    indexBudgetMs: 10_000,
    indexTransactionMs: 15_000,
    sourceClaimMs: 2 * 60_000,

    chunkMaxChars: 32_000,
    chunkOverlapChars: 700,
    promptChunkChars: 6_000,
    snippetChars: 200,

    queryRetentionDays: 30,
    cleanupIntervalMs: 60 * 60_000,
  };
}

function intEnv(name: string, fallback: number) {
  const value = Number(process.env[name]);
  return Number.isFinite(value) && value > 0 ? Math.floor(value) : fallback;
}
