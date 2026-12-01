import { knowledgeConfig } from "./config";

// Split an oversized block with overlap, preferring a line break near the end. The chunk cap is
// measured in characters because the tokenizer is not on the server path.
export function splitChunkText(text: string) {
  const { chunkMaxChars, chunkOverlapChars } = knowledgeConfig();
  if (text.length <= chunkMaxChars) return [text];

  const parts: string[] = [];
  let start = 0;

  while (start < text.length) {
    let end = Math.min(start + chunkMaxChars, text.length);
    if (end < text.length) {
      const lineBreak = text.lastIndexOf("\n", end);
      if (lineBreak > start + Math.floor(chunkMaxChars * 0.6)) end = lineBreak;
    }

    parts.push(text.slice(start, end));
    if (end >= text.length) break;
    start = Math.max(end - chunkOverlapChars, start + 1);
  }

  return parts;
}

export function collapseWhitespace(text: string) {
  return text.replace(/\s+/g, " ").trim();
}
