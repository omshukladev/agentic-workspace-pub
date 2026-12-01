import { splitChunkText } from "./chunking";
import { approxTokens } from "./hash";
import type { KnowledgeChunkDraft } from "./types";

type JsonRecord = Record<string, unknown>;
type Heading = { level: number; text: string };

function isRecord(value: unknown): value is JsonRecord {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

// BlockNote content is a tree of inline nodes, table rows, and nested blocks. This flattens the
// readable text without depending on the editor (the indexer runs on the server).
function inlineText(value: unknown): string {
  if (typeof value === "string") return value;
  if (Array.isArray(value)) return value.map(inlineText).join("");
  if (!isRecord(value)) return "";

  if (typeof value.text === "string") return value.text;

  if (value.type === "tableContent" && Array.isArray(value.rows)) {
    return value.rows
      .map((row) => {
        if (!isRecord(row) || !Array.isArray(row.cells)) return "";
        return row.cells.map((cell) => inlineText(cell).trim()).join(" | ");
      })
      .filter(Boolean)
      .join("\n");
  }

  if (Array.isArray(value.content)) return value.content.map(inlineText).join("");
  return "";
}

function blockTypeLabel(block: JsonRecord) {
  const type = typeof block.type === "string" ? block.type : "block";
  const props = isRecord(block.props) ? block.props : {};

  if (type === "heading") {
    const level = typeof props.level === "number" ? props.level : 1;
    return `Heading ${level}`;
  }

  const labels: Record<string, string> = {
    paragraph: "Paragraph",
    bulletListItem: "Bullet list item",
    numberedListItem: "Numbered list item",
    checkListItem: "Checklist item",
    table: "Table",
    codeBlock: "Code block",
    quote: "Quote",
    image: "Image",
  };
  return labels[type] ?? type;
}

function blockHeader(block: JsonRecord, path: Heading[]) {
  const type = typeof block.type === "string" ? block.type : "block";
  const props = isRecord(block.props) ? block.props : {};
  const lines: string[] = [];

  if (path.length) lines.push(`Section: ${path.map((heading) => heading.text).join(" > ")}`);
  lines.push(`Type: ${blockTypeLabel(block)}`);

  if (type === "checkListItem") lines.push(`State: ${props.checked ? "checked" : "unchecked"}`);
  if (type === "codeBlock" && typeof props.language === "string" && props.language) {
    lines.push(`Language: ${props.language}`);
  }
  if (type === "image") {
    if (typeof props.caption === "string" && props.caption.trim()) lines.push(`Caption: ${props.caption.trim()}`);
    if (typeof props.url === "string" && props.url) lines.push(`URL: ${props.url}`);
  }

  return lines.join("\n");
}

export function buildDocChunks(content: unknown): KnowledgeChunkDraft[] {
  const chunks: KnowledgeChunkDraft[] = [];
  const headingStack: Heading[] = [];

  const walk = (blocks: unknown) => {
    if (!Array.isArray(blocks)) return;

    for (const raw of blocks) {
      if (!isRecord(raw)) continue;

      if (raw.type === "heading") {
        const text = inlineText(raw.content).trim();
        if (text) {
          const props = isRecord(raw.props) ? raw.props : {};
          const level = typeof props.level === "number" ? props.level : 1;
          while (headingStack.length && headingStack[headingStack.length - 1].level >= level) {
            headingStack.pop();
          }
          headingStack.push({ level, text });
        }
      }

      const id = typeof raw.id === "string" ? raw.id : "";
      const blockType = typeof raw.type === "string" ? raw.type : "block";
      const text = inlineText(raw.content).trim();

      if (id && (text || blockType === "image")) {
        const header = blockHeader(raw, headingStack);
        const parts = splitChunkText(text);

        parts.forEach((part, index) => {
          const content = part ? `${header}\n${part}` : header;
          chunks.push({
            chunkType: "DOC_BLOCK",
            sourceId: id,
            chunkIndex: index,
            content,
            metadata: {
              headingPath: headingStack.map((heading) => heading.text),
              blockType,
              part: index,
              totalParts: parts.length,
            },
            tokenCount: approxTokens(content),
          });
        });
      }

      const stackDepth = headingStack.length;
      walk(raw.children);
      headingStack.length = stackDepth;
    }
  };

  walk(content);
  return chunks;
}

export function collectDocHeadings(content: unknown) {
  const headings: { level: number; text: string }[] = [];

  const walk = (blocks: unknown) => {
    if (!Array.isArray(blocks)) return;

    for (const raw of blocks) {
      if (!isRecord(raw)) continue;

      if (raw.type === "heading") {
        const text = inlineText(raw.content).trim();
        const props = isRecord(raw.props) ? raw.props : {};
        if (text) {
          headings.push({
            level: typeof props.level === "number" ? props.level : 1,
            text,
          });
        }
      }

      walk(raw.children);
    }
  };

  walk(content);
  return headings;
}
