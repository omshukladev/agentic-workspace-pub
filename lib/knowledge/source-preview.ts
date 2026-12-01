import { collapseWhitespace } from "./chunking";
import type { AskChunkType, AskSourceColumn, AskSourcePreview } from "./types";

const MAX_COLUMNS = 6;
const MAX_RELATIONSHIPS = 3;
const MAX_HEADINGS = 5;
const MAX_EXCERPT = 160;

function lines(content: string) {
  return content.split("\n").map((line) => line.trimEnd());
}

function shortTitle(path: string) {
  const parts = path
    .split(" > ")
    .map((part) => part.trim())
    .filter(Boolean);
  return parts[parts.length - 1] ?? "";
}

function canvasColumn(value: string): AskSourceColumn | null {
  const separator = value.indexOf(": ");
  if (separator === -1) return null;

  const name = value.slice(0, separator).trim();
  let type = value.slice(separator + 2).trim();
  const keys: string[] = [];

  while (type.endsWith(" PK") || type.endsWith(" FK")) {
    keys.unshift(type.slice(-2));
    type = type.slice(0, -3).trim();
  }

  return { name: name || "unnamed", type: type || "text", key: keys.join(" ") };
}

function canvasPreview(content: string): AskSourcePreview | undefined {
  const rows = lines(content);
  const tableLine = rows.find((line) => line.startsWith("Table: "));

  if (tableLine) {
    const title = tableLine.slice("Table: ".length).trim() || "Table";
    const columns: AskSourceColumn[] = [];
    const relationships: string[] = [];
    let inRelationships = false;

    for (const line of rows) {
      if (line === "Relationships:") {
        inRelationships = true;
        continue;
      }
      if (!line.startsWith("- ")) continue;

      if (inRelationships) {
        relationships.push(line.slice(2).trim());
      } else {
        const column = canvasColumn(line.slice(2));
        if (column) columns.push(column);
      }
    }

    return {
      kind: "table",
      title,
      columns: columns.slice(0, MAX_COLUMNS),
      relationships: relationships.slice(0, MAX_RELATIONSHIPS),
      moreColumns: Math.max(0, columns.length - MAX_COLUMNS),
    };
  }

  const arrow = rows.find((line) => /^Arrow(?::|$)/.test(line));
  if (arrow) {
    return {
      kind: "diagram",
      title: "Arrow",
      label: arrow.match(/^Arrow:\s*"?(.+?)"?$/)?.[1]?.trim() ?? "",
      from: rows.find((line) => line.startsWith("From: "))?.slice(6).trim(),
      to: rows.find((line) => line.startsWith("To: "))?.slice(4).trim(),
    };
  }

  const shape = rows.find((line) => line.startsWith("Shape: ") || line === "Text");
  if (shape) {
    return {
      kind: "diagram",
      title: shape,
      label: rows.find((line) => line.startsWith("Label: "))?.slice(7).trim(),
    };
  }

  return undefined;
}

function docPreview(content: string): AskSourcePreview | undefined {
  const rows = lines(content);
  const section =
    rows.find((line) => line.startsWith("Section: "))?.slice("Section: ".length).trim() ?? "";
  const typeLine = rows.find((line) => line.startsWith("Type: "));
  const blockType = typeLine?.slice("Type: ".length).trim() ?? "";
  const bodyStart = typeLine ? rows.indexOf(typeLine) + 1 : 0;
  const body = rows.slice(bodyStart).filter((line) => line.trim().length > 0);

  if (blockType === "Table") {
    const tableRows = body
      .filter((line) => line.includes(" | "))
      .map((line) => line.split(" | ").map((cell) => cell.trim()));

    if (tableRows.length >= 2 && tableRows[0].length >= 3) {
      const data = tableRows.slice(1);
      const columns = data
        .map((cells) => ({
          name: cells[0] ?? "",
          type: cells[1] ?? "",
          key: cells[2] ?? "",
        }))
        .filter((column) => column.name);

      if (columns.length) {
        return {
          kind: "table",
          title: shortTitle(section) || "Table",
          columns: columns.slice(0, MAX_COLUMNS),
          moreColumns: Math.max(0, columns.length - MAX_COLUMNS),
        };
      }
    }
  }

  const excerpt = collapseWhitespace(body.join(" ")).slice(0, MAX_EXCERPT);
  if (section || blockType || excerpt) {
    return { kind: "text", heading: section, blockType: blockType || "Block", excerpt };
  }

  return undefined;
}

function summaryPreview(content: string): AskSourcePreview | undefined {
  const rows = lines(content);
  const description =
    rows.find((line) => line.startsWith("Description: "))?.slice("Description: ".length).trim() ?? "";
  const headings: string[] = [];
  let collecting = false;

  for (const line of rows) {
    if (line === "Doc headings:") {
      collecting = true;
      continue;
    }
    if (/^Canvas (tables|shapes):/.test(line)) {
      collecting = false;
      continue;
    }
    if (collecting) {
      const heading = line.match(/^\s*-\s*(.+)$/)?.[1]?.trim();
      if (heading) headings.push(heading);
    }
  }

  const tablesLine = rows.find((line) => line.startsWith("Canvas tables:"));
  const tables =
    tablesLine && !/none/i.test(tablesLine)
      ? tablesLine
          .slice("Canvas tables:".length)
          .split(",")
          .map((table) => table.trim())
          .filter(Boolean)
      : [];

  if (description || headings.length || tables.length) {
    return {
      kind: "summary",
      description,
      headings: headings.slice(0, MAX_HEADINGS),
      tables: tables.slice(0, MAX_HEADINGS),
    };
  }

  return undefined;
}

export function buildSourcePreview(
  chunkType: AskChunkType,
  content: string
): AskSourcePreview | undefined {
  if (chunkType === "CANVAS_SHAPE") return canvasPreview(content);
  if (chunkType === "DOC_BLOCK") return docPreview(content);
  return summaryPreview(content);
}
