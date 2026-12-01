import { describe, expect, it } from "vitest";
import { buildDocChunks, collectDocHeadings } from "./chunk-doc";

function text(value: string) {
  return [{ type: "text", text: value, styles: {} }];
}

function heading(value: string, level = 1) {
  return { id: `h-${value}`, type: "heading", props: { level }, content: text(value), children: [] };
}

function paragraph(id: string, value: string) {
  return { id, type: "paragraph", props: {}, content: text(value), children: [] };
}

describe("buildDocChunks", () => {
  it("prefixes a paragraph chunk with its section heading", () => {
    const chunks = buildDocChunks([heading("Blog Database Specification"), paragraph("p1", "Stores posts.")]);
    const paragraphChunk = chunks.find((chunk) => chunk.sourceId === "p1");

    expect(paragraphChunk?.content).toContain("Section: Blog Database Specification");
    expect(paragraphChunk?.content).toContain("Type: Paragraph");
    expect(paragraphChunk?.content).toContain("Stores posts.");
  });

  it("joins nested headings into a section path", () => {
    const chunks = buildDocChunks([
      heading("Blog Database Specification"),
      heading("Tables", 2),
      paragraph("p1", "Retention is 365 days."),
    ]);
    const paragraphChunk = chunks.find((chunk) => chunk.sourceId === "p1");

    expect(paragraphChunk?.content).toContain(
      "Section: Blog Database Specification > Tables"
    );
    expect(paragraphChunk?.metadata.headingPath).toEqual([
      "Blog Database Specification",
      "Tables",
    ]);
  });

  it("includes the section heading on a table block", () => {
    const table = {
      id: "t1",
      type: "table",
      props: {},
      content: {
        type: "tableContent",
        rows: [
          { cells: ["id", "uuid"] },
          { cells: ["title", "text"] },
        ],
      },
      children: [],
    };
    const chunks = buildDocChunks([heading("Tables"), table]);
    const tableChunk = chunks.find((chunk) => chunk.sourceId === "t1");

    expect(tableChunk?.content).toContain("Section: Tables");
    expect(tableChunk?.content).toContain("Type: Table");
    expect(tableChunk?.content).toContain("id | uuid");
    expect(tableChunk?.content).toContain("title | text");
  });

  it("gives the heading block its own section path", () => {
    const chunks = buildDocChunks([heading("Tables"), paragraph("p1", "Body.")]);
    const headingChunk = chunks.find((chunk) => chunk.sourceId === "h-Tables");

    expect(headingChunk?.content).toContain("Section: Tables");
    expect(headingChunk?.content).toContain("Heading 1");
    expect(headingChunk?.content).toContain("Tables");
  });

  it("resets nested child headings after the child block ends", () => {
    const chunks = buildDocChunks([
      heading("Parent"),
      {
        id: "child",
        type: "paragraph",
        props: {},
        content: text("Child body."),
        children: [heading("Child", 2), paragraph("p-child", "Inside child.")],
      },
      paragraph("p-after", "After child."),
    ]);
    const after = chunks.find((chunk) => chunk.sourceId === "p-after");

    expect(after?.content).toContain("Section: Parent");
    expect(after?.content).not.toContain("Child");
  });

  it("marks a checked checklist item", () => {
    const checklist = {
      id: "c1",
      type: "checkListItem",
      props: { checked: true },
      content: text("Ship it"),
      children: [],
    };
    const chunks = buildDocChunks([checklist]);
    const chunk = chunks.find((item) => item.sourceId === "c1");

    expect(chunk?.content).toContain("Type: Checklist item");
    expect(chunk?.content).toContain("State: checked");
  });

  it("splits an oversized block into parts that each keep the section and type", () => {
    const longBody = `${"line of content. ".repeat(2500)}`;
    const chunks = buildDocChunks([heading("Big Section"), paragraph("big", longBody)]);
    const parts = chunks.filter((chunk) => chunk.sourceId === "big");

    expect(parts.length).toBeGreaterThan(1);
    for (const part of parts) {
      expect(part.content).toContain("Section: Big Section");
      expect(part.content).toContain("Type: Paragraph");
      expect(Math.ceil(part.content.length / 4)).toBeLessThanOrEqual(8_100);
    }
    expect(parts[0].metadata.totalParts).toBe(parts.length);
  });

  it("returns no chunks for empty or non array content", () => {
    expect(buildDocChunks(null)).toEqual([]);
    expect(buildDocChunks({ type: "doc" })).toEqual([]);
  });
});

describe("collectDocHeadings", () => {
  it("collects headings at every nesting level with their level", () => {
    const headings = collectDocHeadings([
      heading("Top"),
      {
        id: "nested",
        type: "paragraph",
        props: {},
        content: text("Body"),
        children: [heading("Nested", 2)],
      },
    ]);

    expect(headings).toEqual([
      { level: 1, text: "Top" },
      { level: 2, text: "Nested" },
    ]);
  });
});
