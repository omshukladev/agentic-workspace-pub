import { describe, expect, it } from "vitest";
import type { UIMessage } from "ai";
import {
  ASK_SYSTEM_PROMPT,
  buildAskPrompt,
  buildSourcesPrompt,
  latestUserText,
  noAnswerText,
  sourceHref,
  toAskSource,
} from "./answer";
import type { RetrievedChunk } from "./retrieval";

function userMessage(id: string, text: string): UIMessage {
  return { id, role: "user", parts: [{ type: "text", text }] };
}

function chunk(overrides: Partial<RetrievedChunk> = {}): RetrievedChunk {
  return {
    id: "c1",
    workspaceId: "w1",
    chunkType: "DOC_BLOCK",
    sourceId: "block-1",
    content: "  Retention\n  policy   is 365 days ",
    workspace: { name: "Blog Policy" },
    ...overrides,
  };
}

describe("latestUserText", () => {
  it("returns the last user message text", () => {
    const text = latestUserText([userMessage("a", "first"), userMessage("b", "second")]);
    expect(text).toBe("second");
  });

  it("skips assistant messages and empty user messages", () => {
    const text = latestUserText([
      userMessage("a", "keep me"),
      { id: "assistant", role: "assistant", parts: [{ type: "text", text: "ignore" }] },
      userMessage("b", "   "),
    ]);
    expect(text).toBe("keep me");
  });

  it("joins multiple text parts", () => {
    const message = {
      id: "a",
      role: "user" as const,
      parts: [
        { type: "text" as const, text: "line one" },
        { type: "text" as const, text: "line two" },
      ],
    };
    expect(latestUserText([message])).toBe("line one\nline two");
  });

  it("returns an empty string when there is no user text", () => {
    expect(latestUserText([])).toBe("");
  });
});

describe("sourceHref", () => {
  it("links a doc block to its block", () => {
    expect(sourceHref("w1", "DOC_BLOCK", "block 1")).toBe("/workspace/w1?view=doc&block=block%201");
  });

  it("links a canvas shape to its shape", () => {
    expect(sourceHref("w1", "CANVAS_SHAPE", "shape:posts")).toBe(
      "/workspace/w1?view=canvas&shape=shape%3Aposts"
    );
  });

  it("links a workspace summary to the workspace", () => {
    expect(sourceHref("w1", "WORKSPACE_SUMMARY", "w1")).toBe("/workspace/w1");
  });
});

describe("toAskSource", () => {
  it("collapses whitespace and caps the snippet at 200 characters", () => {
    const source = toAskSource(chunk());
    expect(source.snippet).toBe("Retention policy is 365 days");
    expect(source.workspaceName).toBe("Blog Policy");
    expect(source.href).toBe("/workspace/w1?view=doc&block=block-1");
  });

  it("truncates a long snippet", () => {
    const source = toAskSource(chunk({ content: "x".repeat(500) }));
    expect(source.snippet).toHaveLength(200);
  });

  it("adds a readable preview without changing the snippet", () => {
    const source = toAskSource(chunk());
    expect(source.preview).toEqual({
      kind: "text",
      heading: "",
      blockType: "Block",
      excerpt: "Retention policy is 365 days",
    });
  });

  it("parses a doc table preview", () => {
    const source = toAskSource(
      chunk({
        content: [
          "Section: Blog Database Specification > Tables > 2. posts",
          "Type: Table",
          "Column | Type | Constraints | Description",
          "id | uuid | PRIMARY KEY | Unique identifier for the post",
        ].join("\n"),
      })
    );

    expect(source.preview).toEqual({
      kind: "table",
      title: "2. posts",
      columns: [{ name: "id", type: "uuid", key: "PRIMARY KEY" }],
      moreColumns: 0,
    });
  });
});

describe("noAnswerText", () => {
  it("explains that there are no workspaces", () => {
    expect(noAnswerText([])).toContain("no workspaces to search yet");
  });

  it("names up to five searched workspaces", () => {
    const text = noAnswerText([{ name: "A" }, { name: "B" }]);
    expect(text).toContain("I could not find an answer");
    expect(text).toContain("A, B");
  });

  it("summarizes more than five workspaces", () => {
    const workspaces = ["A", "B", "C", "D", "E", "F", "G"].map((name) => ({ name }));
    const text = noAnswerText(workspaces);
    expect(text).toContain("A, B, C, D, E, and 2 more");
  });
});

describe("buildSourcesPrompt", () => {
  it("numbers sources from one and names the workspace and type", () => {
    const prompt = buildSourcesPrompt([chunk(), chunk({ id: "c2", chunkType: "CANVAS_SHAPE" })]);
    expect(prompt).toContain("[1] Workspace: Blog Policy | Type: Doc block | Source id: block-1");
    expect(prompt).toContain("[2] Workspace: Blog Policy | Type: Canvas shape");
  });

  it("truncates source content at the prompt cap", () => {
    const prompt = buildSourcesPrompt([chunk({ content: "y".repeat(7_000) })]);
    expect(prompt).toContain("[truncated]");
    expect(prompt).not.toContain("y".repeat(7_000));
  });
});

describe("buildAskPrompt", () => {
  it("puts the question before the numbered sources", () => {
    const prompt = buildAskPrompt("What is the retention policy?", [chunk()]);
    expect(prompt.startsWith("Question: What is the retention policy?")).toBe(true);
    expect(prompt).toContain("[1] Workspace: Blog Policy");
  });
});

describe("ASK_SYSTEM_PROMPT", () => {
  it("treats canvas shapes and arrows as architecture evidence", () => {
    expect(ASK_SYSTEM_PROMPT).toContain(
      "Canvas shape sources can be labels, connections, and arrows."
    );
    expect(ASK_SYSTEM_PROMPT).toContain(
      "even when no single source contains a prose description"
    );
  });
});
