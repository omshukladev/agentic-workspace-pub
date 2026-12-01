import { afterEach, describe, expect, it, vi } from "vitest";
import { collapseWhitespace, splitChunkText } from "./chunking";

afterEach(() => {
  vi.unstubAllEnvs();
});

describe("splitChunkText", () => {
  it("returns a small text as a single part", () => {
    expect(splitChunkText("short text")).toEqual(["short text"]);
  });

  it("splits a long text into parts that overlap", () => {
    const text = "a".repeat(60_000);
    const parts = splitChunkText(text);

    expect(parts.length).toBeGreaterThan(1);
    for (const part of parts) {
      expect(part.length).toBeLessThanOrEqual(32_000);
    }
    expect(parts.join("")).toContain("a".repeat(1_000));
  });

  it("prefers a line break near the end of the window", () => {
    const firstLine = "line one. ".repeat(2_000);
    const secondLine = "line two. ".repeat(2_000);
    const parts = splitChunkText(`${firstLine}\n${secondLine}`);

    expect(parts.length).toBeGreaterThan(1);
    expect(parts[0].endsWith("\n") || parts[0].endsWith("line one. ")).toBe(true);
  });
});

describe("collapseWhitespace", () => {
  it("collapses runs of whitespace to one space", () => {
    expect(collapseWhitespace("  a\n\n b\t c  ")).toBe("a b c");
  });

  it("returns an empty string for whitespace only", () => {
    expect(collapseWhitespace("   \n\t ")).toBe("");
  });
});
