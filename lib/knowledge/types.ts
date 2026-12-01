import type { UIMessage } from "ai";

export type AskChunkType = "DOC_BLOCK" | "CANVAS_SHAPE" | "WORKSPACE_SUMMARY";

export type AskSourceColumn = {
  name: string;
  type: string;
  key: string;
};

// A readable rendering of the chunk content. The snippet stays the 200 character preview the
// contract specifies; this carries the same content with its structure intact for the panel.
export type AskSourcePreview =
  | {
      kind: "table";
      title: string;
      columns: AskSourceColumn[];
      relationships?: string[];
      moreColumns?: number;
    }
  | {
      kind: "diagram";
      title: string;
      from?: string;
      to?: string;
      label?: string;
    }
  | {
      kind: "text";
      heading?: string;
      blockType: string;
      excerpt: string;
    }
  | {
      kind: "summary";
      description?: string;
      headings: string[];
      tables: string[];
    };

// What the model cites and what the sources panel renders. The array order is the citation
// number: sources[0] is [1].
export type AskSource = {
  chunkId: string;
  workspaceId: string;
  workspaceName: string;
  chunkType: AskChunkType;
  sourceId: string;
  snippet: string;
  href: string;
  preview?: AskSourcePreview;
};

export type AskMeta = {
  searchedWorkspaces: { id: string; name: string }[];
  warnings: string[];
  citationWarning?: boolean;
  noResults?: boolean;
};

export type AskDataTypes = {
  sources: AskSource[];
  "ask-meta": AskMeta;
};

export type AskUIMessage = UIMessage<unknown, AskDataTypes>;

export type KnowledgeChunkDraft = {
  chunkType: AskChunkType;
  sourceId: string;
  chunkIndex: number;
  content: string;
  metadata: Record<string, unknown>;
  tokenCount: number;
};

export function askPartsFromMessage(message: UIMessage) {
  let sources: AskSource[] = [];
  let meta: AskMeta | undefined;
  let text = "";

  for (const part of message.parts) {
    if (part.type === "data-sources") {
      sources = (part as { data: AskSource[] }).data ?? sources;
    } else if (part.type === "data-ask-meta") {
      meta = { ...meta, ...(part as { data: AskMeta }).data };
    } else if (part.type === "text") {
      text += part.text;
    }
  }

  return { sources, meta, text };
}
