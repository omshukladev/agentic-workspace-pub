import { afterEach, describe, expect, it, vi } from "vitest";
import { knowledgeConfig } from "./config";

afterEach(() => {
  vi.unstubAllEnvs();
});

describe("knowledgeConfig", () => {
  it("uses the spec defaults when no environment is set", () => {
    vi.stubEnv("QDRANT_URL", "");
    vi.stubEnv("QDRANT_API_KEY", "");
    vi.stubEnv("QDRANT_COLLECTION", "");

    const config = knowledgeConfig();

    expect(config.collection).toBe("omshukla-knowledge");
    expect(config.scoreThreshold).toBe(0.35);
    expect(config.maxChunks).toBe(8);
    expect(config.maxPerWorkspace).toBe(3);
    expect(config.maxIndexWorkspaces).toBe(20);
    expect(config.embeddingDimension).toBe(1536);
    expect(config.indexTransactionMs).toBe(15_000);
  });

  it("reads the Qdrant settings from the environment", () => {
    vi.stubEnv("QDRANT_URL", "https://qdrant.example");
    vi.stubEnv("QDRANT_API_KEY", "secret");
    vi.stubEnv("QDRANT_COLLECTION", "my-collection");

    const config = knowledgeConfig();

    expect(config.qdrantUrl).toBe("https://qdrant.example");
    expect(config.qdrantApiKey).toBe("secret");
    expect(config.collection).toBe("my-collection");
  });

  it("accepts a positive integer override and ignores an invalid one", () => {
    vi.stubEnv("KNOWLEDGE_DAILY_ASK_LIMIT", "7");
    vi.stubEnv("KNOWLEDGE_EMBEDDING_DIMENSION", "not a number");

    const config = knowledgeConfig();

    expect(config.dailyAskLimit).toBe(7);
    expect(config.embeddingDimension).toBe(1536);
  });
});
