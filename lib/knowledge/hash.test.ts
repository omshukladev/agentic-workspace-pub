import { describe, expect, it } from "vitest";
import { approxTokens, hashJson, sha256 } from "./hash";

describe("sha256", () => {
  it("returns the same digest for the same text", () => {
    expect(sha256("hello")).toBe(sha256("hello"));
  });

  it("returns a different digest for different text", () => {
    expect(sha256("hello")).not.toBe(sha256("hello "));
  });

  it("returns a 64 character hex digest", () => {
    expect(sha256("hello")).toMatch(/^[0-9a-f]{64}$/);
  });
});

describe("hashJson", () => {
  it("hashes null and undefined the same", () => {
    expect(hashJson(null)).toBe(hashJson(undefined));
  });

  it("hashes equal objects the same regardless of construction", () => {
    expect(hashJson({ a: 1, b: [2, 3] })).toBe(hashJson({ a: 1, b: [2, 3] }));
  });

  it("changes when the content changes", () => {
    expect(hashJson({ a: 1 })).not.toBe(hashJson({ a: 2 }));
  });
});

describe("approxTokens", () => {
  it("estimates four characters per token rounded up", () => {
    expect(approxTokens("")).toBe(0);
    expect(approxTokens("abcd")).toBe(1);
    expect(approxTokens("abcde")).toBe(2);
  });
});
