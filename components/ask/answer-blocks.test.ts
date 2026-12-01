import { describe, expect, it } from "vitest";
import { parseAnswerBlocks } from "./answer-blocks";

describe("parseAnswerBlocks", () => {
  it("parses an intro, a Markdown table, and a closing line", () => {
    const blocks = parseAnswerBlocks(
      [
        "The posts table has 5 columns [1, 2].",
        "",
        "| Column | Type | Key |",
        "| --- | --- | --- |",
        "| id | uuid | primary key |",
        "| title | varchar | required |",
        "",
        "The posts table relates to users.",
      ].join("\n")
    );

    expect(blocks).toHaveLength(3);
    expect(blocks[0]).toEqual({ kind: "text", text: "The posts table has 5 columns [1, 2]." });
    expect(blocks[1]).toEqual({
      kind: "table",
      headers: ["Column", "Type", "Key"],
      rows: [
        ["id", "uuid", "primary key"],
        ["title", "varchar", "required"],
      ],
    });
    expect(blocks[2]).toEqual({ kind: "text", text: "The posts table relates to users." });
  });

  it("parses a table without outer pipes and with aligned separators", () => {
    const blocks = parseAnswerBlocks(
      ["Column | Type | Key", ":--- | ---: | :---:", "id | uuid | primary key"].join("\n")
    );

    expect(blocks).toEqual([
      {
        kind: "table",
        headers: ["Column", "Type", "Key"],
        rows: [["id", "uuid", "primary key"]],
      },
    ]);
  });

  it("keeps citation markers inside table cells", () => {
    const blocks = parseAnswerBlocks(
      ["| Column | Type | Key |", "| --- | --- | --- |", "| id | uuid | primary key [2] |"].join(
        "\n"
      )
    );

    expect(blocks[0]).toEqual({
      kind: "table",
      headers: ["Column", "Type", "Key"],
      rows: [["id", "uuid", "primary key [2]"]],
    });
  });

  it("keeps prose that contains a pipe but no separator as text", () => {
    const blocks = parseAnswerBlocks("The posts table has id | title columns [1].");

    expect(blocks).toEqual([
      { kind: "text", text: "The posts table has id | title columns [1]." },
    ]);
  });

  it("returns no blocks for an empty answer", () => {
    expect(parseAnswerBlocks("   ")).toEqual([]);
  });
});
