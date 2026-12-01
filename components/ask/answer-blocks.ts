export type AnswerBlock =
  | { kind: "text"; text: string }
  | { kind: "table"; headers: string[]; rows: string[][] };

const TABLE_SEPARATOR = /^\s*\|?\s*:?-{3,}:?\s*(?:\|\s*:?-{3,}:?\s*)+\|?\s*$/;

function splitRow(value: string) {
  let line = value.trim();
  if (line.startsWith("|")) line = line.slice(1);
  if (line.endsWith("|")) line = line.slice(0, -1);
  return line.split("|").map((cell) => cell.trim());
}

function isTableStart(lines: string[], index: number) {
  return lines[index].includes("|") && TABLE_SEPARATOR.test(lines[index + 1] ?? "");
}

// The answer model replies with Markdown. Render the schema tables it produces as real tables,
// and keep every other line as prose with the citation markers intact.
export function parseAnswerBlocks(text: string): AnswerBlock[] {
  const lines = text.split("\n");
  const blocks: AnswerBlock[] = [];
  let buffer: string[] = [];

  const flush = () => {
    const value = buffer.join("\n").trim();
    if (value) blocks.push({ kind: "text", text: value });
    buffer = [];
  };

  for (let index = 0; index < lines.length; index += 1) {
    if (!isTableStart(lines, index)) {
      buffer.push(lines[index]);
      continue;
    }

    flush();
    const headers = splitRow(lines[index]);
    const rows: string[][] = [];
    index += 2;

    while (index < lines.length && lines[index].includes("|")) {
      rows.push(splitRow(lines[index]));
      index += 1;
    }
    index -= 1;

    blocks.push({ kind: "table", headers, rows });
  }

  flush();
  return blocks;
}
