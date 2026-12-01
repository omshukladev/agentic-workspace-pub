import { splitChunkText } from "./chunking";
import { approxTokens, sha256 } from "./hash";
import { collectDocHeadings } from "./chunk-doc";
import { canvasSummary } from "./chunk-canvas";
import type { KnowledgeChunkDraft } from "./types";

type WorkspaceSurface = {
  id: string;
  name: string;
  description: string | null;
  docContent: unknown;
  canvasContent: unknown;
};

// Deterministic on purpose: no model call, so the summary is cheap and stable for hashing.
export function buildWorkspaceSummary(workspace: WorkspaceSurface) {
  const headings = collectDocHeadings(workspace.docContent);
  const canvas = canvasSummary(workspace.canvasContent);

  const lines = [`Workspace: ${workspace.name}`];
  if (workspace.description) lines.push(`Description: ${workspace.description}`);

  if (headings.length) {
    lines.push("Doc headings:");
    for (const heading of headings) {
      lines.push(`${"  ".repeat(Math.max(0, heading.level - 1))}- ${heading.text}`);
    }
  } else {
    lines.push("Doc headings: none");
  }

  lines.push(canvas.tables.length ? `Canvas tables: ${canvas.tables.join(", ")}` : "Canvas tables: none");

  const countParts = Object.entries(canvas.counts)
    .sort(([a], [b]) => a.localeCompare(b))
    .map(([type, count]) => `${count} ${type}`);
  lines.push(
    `Canvas shapes: ${canvas.total}${countParts.length ? ` (${countParts.join(", ")})` : ""}`
  );

  return lines.join("\n");
}

export function buildWorkspaceChunks(workspace: WorkspaceSurface) {
  const summary = buildWorkspaceSummary(workspace);
  const parts = splitChunkText(summary);

  const chunks: KnowledgeChunkDraft[] = parts.map((part, index) => ({
    chunkType: "WORKSPACE_SUMMARY",
    sourceId: workspace.id,
    chunkIndex: index,
    content: part,
    metadata: {
      workspaceId: workspace.id,
      part: index,
      totalParts: parts.length,
      tables: canvasSummary(workspace.canvasContent).tables,
    },
    tokenCount: approxTokens(part),
  }));

  return { summary, hash: sha256(summary), chunks };
}
