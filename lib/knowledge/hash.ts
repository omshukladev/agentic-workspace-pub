import { createHash } from "node:crypto";

export function sha256(value: string) {
  return createHash("sha256").update(value).digest("hex");
}

// Stable enough for freshness: the value comes back from the same JSON column each time.
export function hashJson(value: unknown) {
  return sha256(JSON.stringify(value ?? null));
}

// Gemini's own tokenizer is not needed for a cap: four characters per token is the usual
// conservative estimate, and the chunker only uses this to stay under the 8k token ceiling.
export function approxTokens(text: string) {
  return Math.ceil(text.length / 4);
}
