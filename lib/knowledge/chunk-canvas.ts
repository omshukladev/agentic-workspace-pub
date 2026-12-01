import { splitChunkText } from "./chunking";
import { approxTokens } from "./hash";
import type { KnowledgeChunkDraft } from "./types";

type JsonRecord = Record<string, unknown>;

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function snapshotStore(content: unknown): Record<string, JsonRecord> {
  if (!isRecord(content)) return {};

  const document = isRecord(content.document) ? content.document : null;
  const rawStore = document && isRecord(document.store) ? document.store : content.store;
  if (!isRecord(rawStore)) return {};

  return Object.fromEntries(
    Object.entries(rawStore).filter((entry): entry is [string, JsonRecord] => isRecord(entry[1]))
  );
}

function richTextToPlain(value: unknown): string {
  if (!isRecord(value)) return "";
  if (typeof value.text === "string") return value.text;
  if (Array.isArray(value.content)) {
    return value.content
      .map(richTextToPlain)
      .join(" ")
      .replace(/\s+/g, " ")
      .trim();
  }
  return "";
}

function shapeLabel(shape: JsonRecord | undefined) {
  if (!shape) return "";
  const props = isRecord(shape.props) ? shape.props : {};
  if (shape.type === "entity-table" && typeof props.tableName === "string") return props.tableName;

  const rich = richTextToPlain(props.richText);
  if (rich) return rich;
  if (typeof props.text === "string") return props.text.trim();
  return "";
}

function arrowEnds(store: Record<string, JsonRecord>) {
  const ends = new Map<string, { fromId?: string; toId?: string }>();

  for (const record of Object.values(store)) {
    if (record.typeName !== "binding" || record.type !== "arrow") continue;
    if (typeof record.fromId !== "string") continue;

    const entry = ends.get(record.fromId) ?? {};
    const terminal = isRecord(record.props) && record.props.terminal === "start" ? "start" : "end";
    const targetId = typeof record.toId === "string" ? record.toId : undefined;

    if (terminal === "start") entry.fromId = targetId;
    else entry.toId = targetId;
    ends.set(record.fromId, entry);
  }

  return ends;
}

function tableRows(shape: JsonRecord) {
  const props = isRecord(shape.props) ? shape.props : {};
  if (!Array.isArray(props.rows)) return [];

  return props.rows.filter(isRecord).map((row) => ({
    name: typeof row.name === "string" ? row.name : "",
    dataType: typeof row.dataType === "string" ? row.dataType : "",
    isPK: row.isPK === true,
    isFK: row.isFK === true,
  }));
}

function relationshipsFor(
  id: string,
  store: Record<string, JsonRecord>,
  ends: Map<string, { fromId?: string; toId?: string }>
) {
  const relationships: { otherId: string; otherLabel: string; label: string }[] = [];

  for (const [arrowId, terminals] of ends) {
    if (terminals.fromId !== id && terminals.toId !== id) continue;

    const otherId = terminals.fromId === id ? terminals.toId : terminals.fromId;
    if (!otherId) continue;

    const arrow = store[arrowId];
    const arrowProps = arrow && isRecord(arrow.props) ? arrow.props : {};
    relationships.push({
      otherId,
      otherLabel: shapeLabel(store[otherId]) || store[otherId]?.type?.toString() || "an unnamed shape",
      label: richTextToPlain(arrowProps.richText),
    });
  }

  return relationships;
}

function chunkForShape(
  shapeId: string,
  shape: JsonRecord,
  store: Record<string, JsonRecord>,
  ends: Map<string, { fromId?: string; toId?: string }>
): { content: string; metadata: Record<string, unknown> } | null {
  const type = typeof shape.type === "string" ? shape.type : "shape";
  const props = isRecord(shape.props) ? shape.props : {};

  if (type === "entity-table") {
    const tableName = typeof props.tableName === "string" && props.tableName ? props.tableName : "Untitled table";
    const rows = tableRows(shape);
    const relationships = relationshipsFor(shapeId, store, ends);
    const lines = [`Table: ${tableName}`, `Columns: ${rows.length}`];

    for (const row of rows) {
      const keys = [row.isPK ? "PK" : "", row.isFK ? "FK" : ""].filter(Boolean).join(" ");
      lines.push(`- ${row.name || "unnamed"}: ${row.dataType || "text"}${keys ? ` ${keys}` : ""}`);
    }

    if (relationships.length) {
      lines.push("Relationships:");
      for (const relation of relationships) {
        lines.push(
          `- ${tableName} relates to ${relation.otherLabel}${relation.label ? ` (via "${relation.label}")` : ""}`
        );
      }
    }

    return {
      content: lines.join("\n"),
      metadata: {
        shapeType: type,
        tableName,
        columns: rows.map((row) => ({ name: row.name, dataType: row.dataType, isPK: row.isPK, isFK: row.isFK })),
        relationships: relationships.map((relation) => relation.otherLabel),
      },
    };
  }

  if (type === "arrow") {
    const terminals = ends.get(shapeId);
    const fromLabel = shapeLabel(terminals?.fromId ? store[terminals.fromId] : undefined);
    const toLabel = shapeLabel(terminals?.toId ? store[terminals.toId] : undefined);
    const label = richTextToPlain(props.richText);
    const lines = [`Arrow${label ? `: "${label}"` : ""}`];

    if (fromLabel) lines.push(`From: ${fromLabel}`);
    if (toLabel) lines.push(`To: ${toLabel}`);

    return {
      content: lines.join("\n"),
      metadata: { shapeType: type, label, from: fromLabel, to: toLabel },
    };
  }

  const label = shapeLabel(shape);
  const geo = typeof props.geo === "string" ? props.geo : "";
  const description = type === "text" ? "Text" : `Shape: ${type}${geo ? ` (${geo})` : ""}`;

  return {
    content: [description, label ? `Label: ${label}` : "Unlabeled"].join("\n"),
    metadata: { shapeType: type, label, ...(geo ? { geo } : {}) },
  };
}

export function buildCanvasChunks(content: unknown): KnowledgeChunkDraft[] {
  const store = snapshotStore(content);
  const ends = arrowEnds(store);
  const chunks: KnowledgeChunkDraft[] = [];

  for (const [shapeId, shape] of Object.entries(store)) {
    if (shape.typeName !== "shape") continue;

    const result = chunkForShape(shapeId, shape, store, ends);
    if (!result) continue;

    const parts = splitChunkText(result.content);
    parts.forEach((part, index) => {
      chunks.push({
        chunkType: "CANVAS_SHAPE",
        sourceId: shapeId,
        chunkIndex: index,
        content: part,
        metadata: { ...result.metadata, part: index, totalParts: parts.length },
        tokenCount: approxTokens(part),
      });
    });
  }

  return chunks;
}

export function canvasSummary(content: unknown) {
  const store = snapshotStore(content);
  const shapes = Object.values(store).filter((record) => record.typeName === "shape");

  const tables = shapes
    .filter((shape) => shape.type === "entity-table")
    .map((shape) => {
      const props = isRecord(shape.props) ? shape.props : {};
      return typeof props.tableName === "string" ? props.tableName : "";
    })
    .filter(Boolean);

  const counts: Record<string, number> = {};
  for (const shape of shapes) {
    const type = typeof shape.type === "string" ? shape.type : "shape";
    counts[type] = (counts[type] ?? 0) + 1;
  }

  return { tables, total: shapes.length, counts };
}
