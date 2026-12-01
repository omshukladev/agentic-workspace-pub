import { describe, expect, it } from "vitest";
import { createCitationStream } from "./citations";

function run(deltas: string[], sourceCount = 3) {
  const stream = createCitationStream(sourceCount);
  let text = "";
  for (const delta of deltas) text += stream.push(delta);
  text += stream.flush().text;
  return { text, counts: stream.counts() };
}

describe("createCitationStream", () => {
  it("keeps a valid in range citation and counts it", () => {
    const { text, counts } = run(["Retained for 365 days ", "[1]."]);
    expect(text).toBe("Retained for 365 days [1].");
    expect(counts).toEqual({ valid: 1, invalid: 0 });
  });

  it("drops an out of range citation without leaving a marker", () => {
    const { text, counts } = run(["Answer [9]."], 3);
    expect(text).toBe("Answer .");
    expect(counts).toEqual({ valid: 0, invalid: 1 });
  });

  it("keeps the valid numbers and drops the invalid ones in a mixed marker", () => {
    const { text, counts } = run(["Both ", "[1, 9]."], 3);
    expect(text).toBe("Both [1].");
    expect(counts).toEqual({ valid: 1, invalid: 1 });
  });

  it("holds a marker split across deltas until the closing bracket arrives", () => {
    const { text, counts } = run(["See ", "[2", "]"]);
    expect(text).toBe("See [2]");
    expect(counts).toEqual({ valid: 1, invalid: 0 });
  });

  it("does not emit a partial marker that never closes until the flush", () => {
    const { text, counts } = run(["Done ", "[1"]);
    expect(text).toBe("Done [1");
    expect(counts).toEqual({ valid: 0, invalid: 0 });
  });

  it("removes an out of range marker split across deltas", () => {
    const { text } = run(["[4", "] extra"], 3);
    expect(text).toBe(" extra");
  });

  it("passes plain text with no markers through unchanged", () => {
    const { text, counts } = run(["No citations here."]);
    expect(text).toBe("No citations here.");
    expect(counts).toEqual({ valid: 0, invalid: 0 });
  });

  it("counts several valid markers across deltas", () => {
    const { counts } = run(["[1] and [2] and [3]"], 3);
    expect(counts).toEqual({ valid: 3, invalid: 0 });
  });
});
