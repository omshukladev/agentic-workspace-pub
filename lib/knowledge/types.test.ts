import { describe, expect, it } from "vitest";
import type { UIMessage } from "ai";
import { askPartsFromMessage } from "./types";
import type { AskMeta, AskSource } from "./types";

const source: AskSource = {
  chunkId: "c1",
  workspaceId: "w1",
  workspaceName: "Blog",
  chunkType: "DOC_BLOCK",
  sourceId: "b1",
  snippet: "Retention is 365 days",
  href: "/workspace/w1?view=doc&block=b1",
};

const meta: AskMeta = {
  searchedWorkspaces: [{ id: "w1", name: "Blog" }],
  warnings: [],
};

function message(parts: UIMessage["parts"]): UIMessage {
  return { id: "m1", role: "assistant", parts };
}

describe("askPartsFromMessage", () => {
  it("joins every text part into one answer", () => {
    const result = askPartsFromMessage(
      message([
        { type: "text", text: "Retained for " },
        { type: "text", text: "365 days [1]." },
      ])
    );

    expect(result.text).toBe("Retained for 365 days [1].");
  });

  it("reads the sources data part", () => {
    const result = askPartsFromMessage(message([{ type: "data-sources", data: [source] }]));
    expect(result.sources).toEqual([source]);
  });

  it("merges successive ask meta parts", () => {
    const result = askPartsFromMessage(
      message([
        { type: "data-ask-meta", data: meta },
        { type: "data-ask-meta", data: { ...meta, citationWarning: true } },
      ])
    );

    expect(result.meta?.searchedWorkspaces).toEqual(meta.searchedWorkspaces);
    expect(result.meta?.citationWarning).toBe(true);
  });

  it("returns empty values for a message with no ask parts", () => {
    const result = askPartsFromMessage(message([]));
    expect(result).toEqual({ sources: [], meta: undefined, text: "" });
  });
});
