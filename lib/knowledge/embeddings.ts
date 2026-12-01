import { google } from "@ai-sdk/google";
import { embed, embedMany } from "ai";
import { knowledgeConfig } from "./config";

// Batching keeps a large doc from becoming one huge request. embedMany handles the retries.
const BATCH_SIZE = 16;

export async function embedDocumentTexts(values: string[], abortSignal?: AbortSignal) {
  if (!values.length) return [];

  const config = knowledgeConfig();
  const vectors: number[][] = [];

  for (let index = 0; index < values.length; index += BATCH_SIZE) {
    const batch = values.slice(index, index + BATCH_SIZE);
    const { embeddings } = await embedMany({
      model: google.textEmbeddingModel(config.embeddingModel),
      values: batch,
      maxParallelCalls: 4,
      abortSignal,
      providerOptions: {
        google: {
          taskType: "RETRIEVAL_DOCUMENT",
          outputDimensionality: config.embeddingDimension,
        },
      },
    });
    vectors.push(...embeddings);
  }

  return vectors;
}

export async function embedQuestion(value: string, abortSignal?: AbortSignal) {
  const config = knowledgeConfig();
  const { embedding } = await embed({
    model: google.textEmbeddingModel(config.embeddingModel),
    value,
    abortSignal,
    providerOptions: {
      google: {
        taskType: "RETRIEVAL_QUERY",
        outputDimensionality: config.embeddingDimension,
      },
    },
  });
  return embedding;
}
