import { describe, expect, it } from "vitest";
import { buildCanvasChunks, canvasSummary } from "./chunk-canvas";

function store(shapes: Record<string, unknown>) {
  return { document: { store: shapes } };
}

describe("buildCanvasChunks", () => {
  it("chunks an entity table with its table name and columns", () => {
    const content = store({
      "shape:posts": {
        id: "shape:posts",
        typeName: "shape",
        type: "entity-table",
        props: {
          tableName: "posts",
          rows: [
            { name: "id", dataType: "uuid", isPK: true, isFK: false },
            { name: "user_id", dataType: "uuid", isPK: false, isFK: true },
          ],
        },
      },
    });

    const chunks = buildCanvasChunks(content);

    expect(chunks).toHaveLength(1);
    expect(chunks[0].sourceId).toBe("shape:posts");
    expect(chunks[0].content).toContain("Table: posts");
    expect(chunks[0].content).toContain("Columns: 2");
    expect(chunks[0].content).toContain("- id: uuid PK");
    expect(chunks[0].content).toContain("- user_id: uuid FK");
  });

  it("describes an arrow with its label and both endpoint labels", () => {
    const content = store({
      "shape:assets": {
        id: "shape:assets",
        typeName: "shape",
        type: "geo",
        props: { richText: { type: "doc", content: [{ type: "paragraph", content: [{ type: "text", text: "Static Assets" }] }] } },
      },
      "shape:gateway": {
        id: "shape:gateway",
        typeName: "shape",
        type: "geo",
        props: { richText: { type: "doc", content: [{ type: "paragraph", content: [{ type: "text", text: "API Gateway" }] }] } },
      },
      "shape:arrow": {
        id: "shape:arrow",
        typeName: "shape",
        type: "arrow",
        props: { richText: { type: "doc", content: [{ type: "paragraph", content: [{ type: "text", text: "API Requests" }] }] } },
      },
      "binding:start": {
        typeName: "binding",
        type: "arrow",
        fromId: "shape:arrow",
        toId: "shape:assets",
        props: { terminal: "start" },
      },
      "binding:end": {
        typeName: "binding",
        type: "arrow",
        fromId: "shape:arrow",
        toId: "shape:gateway",
        props: { terminal: "end" },
      },
    });

    const chunks = buildCanvasChunks(content);
    const arrow = chunks.find((chunk) => chunk.sourceId === "shape:arrow");

    expect(arrow?.content).toContain('Arrow: "API Requests"');
    expect(arrow?.content).toContain("From: Static Assets");
    expect(arrow?.content).toContain("To: API Gateway");
  });

  it("lists table relationships from arrow bindings", () => {
    const content = store({
      "shape:users": {
        id: "shape:users",
        typeName: "shape",
        type: "entity-table",
        props: { tableName: "users", rows: [{ name: "id", dataType: "uuid", isPK: true }] },
      },
      "shape:posts": {
        id: "shape:posts",
        typeName: "shape",
        type: "entity-table",
        props: { tableName: "posts", rows: [{ name: "user_id", dataType: "uuid", isFK: true }] },
      },
      "shape:link": {
        id: "shape:link",
        typeName: "shape",
        type: "arrow",
        props: { richText: { type: "doc", content: [] } },
      },
      "binding:a": {
        typeName: "binding",
        type: "arrow",
        fromId: "shape:link",
        toId: "shape:posts",
        props: { terminal: "start" },
      },
      "binding:b": {
        typeName: "binding",
        type: "arrow",
        fromId: "shape:link",
        toId: "shape:users",
        props: { terminal: "end" },
      },
    });

    const chunks = buildCanvasChunks(content);
    const posts = chunks.find((chunk) => chunk.sourceId === "shape:posts");

    expect(posts?.content).toContain("Relationships:");
    expect(posts?.content).toContain("posts relates to users");
  });

  it("labels a plain text shape", () => {
    const content = store({
      "shape:note": {
        id: "shape:note",
        typeName: "shape",
        type: "text",
        props: { text: "Deploy on Friday" },
      },
    });

    const chunks = buildCanvasChunks(content);

    expect(chunks[0].content).toContain("Text");
    expect(chunks[0].content).toContain("Label: Deploy on Friday");
  });

  it("ignores bindings and assets", () => {
    const chunks = buildCanvasChunks(
      store({
        "binding:x": { typeName: "binding", type: "arrow", fromId: "a", toId: "b" },
        "asset:x": { typeName: "asset", type: "image" },
      })
    );

    expect(chunks).toEqual([]);
  });
});

describe("canvasSummary", () => {
  it("counts shapes by type and lists table names", () => {
    const summary = canvasSummary(
      store({
        a: { typeName: "shape", type: "entity-table", props: { tableName: "posts" } },
        b: { typeName: "shape", type: "entity-table", props: { tableName: "users" } },
        c: { typeName: "shape", type: "arrow", props: {} },
      })
    );

    expect(summary.tables).toEqual(["posts", "users"]);
    expect(summary.total).toBe(3);
    expect(summary.counts).toEqual({ "entity-table": 2, arrow: 1 });
  });
});
