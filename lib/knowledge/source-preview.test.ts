import { describe, expect, it } from "vitest";
import { buildSourcePreview } from "./source-preview";

describe("buildSourcePreview", () => {
  it("parses a canvas table into columns and relationships", () => {
    const preview = buildSourcePreview(
      "CANVAS_SHAPE",
      [
        "Table: posts",
        "Columns: 3",
        "- id: uuid PK",
        "- user_id: uuid FK",
        "- title: varchar",
        "Relationships:",
        "- posts relates to comments",
      ].join("\n")
    );

    expect(preview).toEqual({
      kind: "table",
      title: "posts",
      columns: [
        { name: "id", type: "uuid", key: "PK" },
        { name: "user_id", type: "uuid", key: "FK" },
        { name: "title", type: "varchar", key: "" },
      ],
      relationships: ["posts relates to comments"],
      moreColumns: 0,
    });
  });

  it("parses a canvas arrow into its ends", () => {
    const preview = buildSourcePreview(
      "CANVAS_SHAPE",
      ["Arrow: \"API Requests\"", "From: Client (web / Mobile)", "To: API Gateway"].join("\n")
    );

    expect(preview).toEqual({
      kind: "diagram",
      title: "Arrow",
      label: "API Requests",
      from: "Client (web / Mobile)",
      to: "API Gateway",
    });
  });

  it("parses a doc table into its section and columns", () => {
    const preview = buildSourcePreview(
      "DOC_BLOCK",
      [
        "Section: Blog Database Specification > Tables > 2. posts",
        "Type: Table",
        "Column | Type | Constraints | Description",
        "id | uuid | PRIMARY KEY | Unique identifier for the post",
        "user_id | uuid | FOREIGN KEY (users.id) | Author of the post",
      ].join("\n")
    );

    expect(preview).toEqual({
      kind: "table",
      title: "2. posts",
      columns: [
        { name: "id", type: "uuid", key: "PRIMARY KEY" },
        { name: "user_id", type: "uuid", key: "FOREIGN KEY (users.id)" },
      ],
      moreColumns: 0,
    });
  });

  it("parses a doc paragraph into a heading and excerpt", () => {
    const preview = buildSourcePreview(
      "DOC_BLOCK",
      [
        "Section: Blog Database Specification > Tables",
        "Type: Paragraph",
        "This document outlines the database schema.",
      ].join("\n")
    );

    expect(preview).toEqual({
      kind: "text",
      heading: "Blog Database Specification > Tables",
      blockType: "Paragraph",
      excerpt: "This document outlines the database schema.",
    });
  });

  it("parses a workspace summary into its description and headings", () => {
    const preview = buildSourcePreview(
      "WORKSPACE_SUMMARY",
      [
        "Workspace: Design a blog database",
        "Description: Design a blog database and document each table",
        "Doc headings:",
        "- Blog Database Specification",
        "  - Tables",
        "    - 1. users",
        "    - 2. posts",
        "Canvas tables: posts, users",
        "Canvas shapes: 6 (entity-table 2, arrow 2, text 1)",
      ].join("\n")
    );

    expect(preview).toEqual({
      kind: "summary",
      description: "Design a blog database and document each table",
      headings: ["Blog Database Specification", "Tables", "1. users", "2. posts"],
      tables: ["posts", "users"],
    });
  });

  it("returns undefined for a shape with no readable structure", () => {
    expect(buildSourcePreview("CANVAS_SHAPE", "unknown content")).toBeUndefined();
  });
});
