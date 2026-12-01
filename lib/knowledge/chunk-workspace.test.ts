import { describe, expect, it } from "vitest";
import { buildWorkspaceChunks, buildWorkspaceSummary } from "./chunk-workspace";

const base = {
  id: "w1",
  name: "Design a blog database",
  description: "Schema notes",
  docContent: [
    {
      id: "h1",
      type: "heading",
      props: { level: 1 },
      content: [{ type: "text", text: "Blog Database Specification", styles: {} }],
      children: [],
    },
  ],
  canvasContent: {
    document: {
      store: {
        "shape:posts": {
          typeName: "shape",
          type: "entity-table",
          props: { tableName: "posts" },
        },
        "shape:arrow": { typeName: "shape", type: "arrow", props: {} },
      },
    },
  },
};

describe("buildWorkspaceSummary", () => {
  it("lists the name, description, headings, tables, and shape counts", () => {
    const summary = buildWorkspaceSummary(base);

    expect(summary).toContain("Workspace: Design a blog database");
    expect(summary).toContain("Description: Schema notes");
    expect(summary).toContain("- Blog Database Specification");
    expect(summary).toContain("Canvas tables: posts");
    expect(summary).toContain("Canvas shapes: 2 (1 arrow, 1 entity-table)");
  });

  it("says none when there are no headings or tables", () => {
    const summary = buildWorkspaceSummary({
      ...base,
      description: null,
      docContent: [],
      canvasContent: null,
    });

    expect(summary).toContain("Doc headings: none");
    expect(summary).toContain("Canvas tables: none");
    expect(summary).toContain("Canvas shapes: 0");
    expect(summary).not.toContain("Description:");
  });

  it("indents nested headings by level", () => {
    const summary = buildWorkspaceSummary({
      ...base,
      docContent: [
        { id: "a", type: "heading", props: { level: 1 }, content: [{ type: "text", text: "Top" }] },
        { id: "b", type: "heading", props: { level: 2 }, content: [{ type: "text", text: "Nested" }] },
      ],
    });

    expect(summary).toContain("- Top");
    expect(summary).toContain("  - Nested");
  });

  it("returns a stable hash and one summary chunk", () => {
    const first = buildWorkspaceChunks(base);
    const second = buildWorkspaceChunks(base);

    expect(first.hash).toBe(second.hash);
    expect(first.chunks).toHaveLength(1);
    expect(first.chunks[0].chunkType).toBe("WORKSPACE_SUMMARY");
    expect(first.chunks[0].sourceId).toBe("w1");
    expect(first.chunks[0].content).toBe(first.summary);
  });
});
