// Where things go when the graph shows one node: pure functions, no canvas.
// Coordinates are relative to the node in the middle.

import type { NodeType } from "../types";
import type { GraphEdge, KnowledgeGraph } from "./model";

export interface SceneItem {
  /** Unique in the scene. A flow can pass through one node more than once. */
  key: string;
  id: string;
  type: NodeType;
  title: string;
  x: number;
  y: number;
  /** Which way the text runs from the dot. */
  side: "left" | "right" | "below";
  /** Lines the title may take. */
  lines: number;
  /** A second, quieter text: how the two nodes are connected, or what a step does. */
  note?: string;
  /** Position in the flow, from 1. */
  step?: number;
}

export interface SceneHeading {
  text: string;
  x: number;
  y: number;
  side: "left" | "right";
}

export interface SceneEdge {
  from: string;
  to: string;
  type: NodeType;
}

export interface Scene {
  focusId: string;
  kind: "node" | "flow";
  items: SceneItem[];
  headings: SceneHeading[];
  edges: SceneEdge[];
  /** Laid out for a narrow place: readable text matters more than seeing all of it at once. */
  compact: boolean;
  bounds: { x0: number; y0: number; x1: number; y1: number };
}

/** Width kept for a label, next to its dot. */
export const LABEL_W = 190;
const LABEL_GAP = 14;
const LINE_H = 16;
const ROW_GAP = 13;
const GROUP_GAP = 18;
const HEADING_H = 24;
/** A column taller than this continues in a second one, further out. */
const COLUMN_MAX_H = 1000;
const COLUMN_X = 215;
const COLUMN_STEP = LABEL_W + 70;
/** How far the ends of a column bend towards the middle. */
const BEND = 110;
const CHARS_PER_LINE = 27;
/** More than this on one side is a wall; the panel still lists them all. */
export const MAX_PER_SIDE = 48;
/** Compact scenes have one column, close to the node. */
const COMPACT_X = 105;
/** With everything on one side, a list longer than this is spread over both. */
const SPREAD_OVER = 6;

interface Row {
  id: string;
  type: NodeType;
  title: string;
  note?: string;
}
interface Group {
  text: string;
  rows: Row[];
}

const KIND_GROUPS: Array<[NodeType, string]> = [
  ["term", "Terms"],
  ["folder", "Folders"],
  ["module", "Modules"],
  ["export", "Exports"],
  ["file", "Files"],
  ["external", "Externals"],
];

/**
 * One node in the middle and everything connected to it on both sides: on the left
 * what leads to it, on the right what it leads to. Where there is little width,
 * `compact` puts everything on the right. Null when the graph does not know the node.
 */
export function nodeScene(graph: KnowledgeGraph, focusId: string, compact = false): Scene | null {
  const focus = graph.nodes.get(focusId);
  if (!focus) return null;
  const ties = connections(graph, focusId);
  const { left, right } = compact
    ? { left: [], right: [...ties.left, ...ties.right] }
    : balance(ties);

  const items: SceneItem[] = [
    {
      key: focusId,
      id: focusId,
      type: focus.type,
      title: focus.title,
      x: 0,
      y: 0,
      side: "below",
      lines: compact ? 0 : 4, // the panel names it
    },
  ];
  const headings: SceneHeading[] = [];
  placeSide(left, "left", items, headings);
  placeSide(right, "right", items, headings, compact);
  const edges = items.slice(1).map((i) => ({ from: focusId, to: i.key, type: i.type }));
  const bounds = boundsOf(items, headings);
  return { focusId, kind: "node", items, headings, edges, compact, bounds };
}

/** What a node is connected to, in named groups. Each node is listed once, under its strongest tie. */
function connections(graph: KnowledgeGraph, id: string): { left: Group[]; right: Group[] } {
  const seen = new Set([id]);
  const pick = (text: string, test: (e: GraphEdge) => boolean, withNote = false): Group => {
    const rows: Row[] = [];
    for (const edge of graph.edgesOf.get(id) ?? []) {
      const other = edge.source === id ? edge.target : edge.source;
      if (!test(edge) || seen.has(other)) continue;
      seen.add(other);
      const { type, title } = graph.nodes.get(other)!;
      rows.push({ id: other, type, title, ...(withNote && edge.label && { note: edge.label }) });
    }
    return { text, rows };
  };
  const into = (type: GraphEdge["type"]) => (e: GraphEdge) => e.type === type && e.target === id;
  const out = (type: GraphEdge["type"]) => (e: GraphEdge) => e.type === type && e.source === id;
  const imports = (e: GraphEdge): boolean => e.type === "imports" || e.type === "imports-type";

  const left = [
    pick("Docs", into("references")),
    pick("Flows", into("flow-step")),
    pick("Related", into("related-to"), true),
  ];
  const right = [
    pick("Related", out("related-to"), true),
    ...KIND_GROUPS.map(([type, text]) =>
      pick(text, (e) => out("references")(e) && graph.nodes.get(e.target)!.type === type)
    ),
    pick("Docs", out("references")),
    pick("Imports", (e) => imports(e) && e.source === id),
  ];
  left.push(pick("Imported by", (e) => imports(e) && e.target === id));
  left.push(pick("Part of", into("contains")));
  right.push(pick("Contains", out("contains")));
  const filled = (groups: Group[]): Group[] => groups.filter((g) => g.rows.length);
  return { left: filled(left), right: filled(right) };
}

const rowCount = (groups: Group[]): number => groups.reduce((n, g) => n + g.rows.length, 0);

/** Spreads a long one-sided list over both sides, keeping groups whole where it can. */
function balance({ left, right }: { left: Group[]; right: Group[] }): {
  left: Group[];
  right: Group[];
} {
  if (left.length && right.length) return { left, right };
  const all = left.length ? left : right;
  const total = rowCount(all);
  if (total <= SPREAD_OVER) return { left, right };
  const sides = { right: [] as Group[], left: [] as Group[] };
  let taken = 0;
  for (const group of all) {
    const room = Math.ceil(total / 2) - taken;
    if (room >= group.rows.length) sides.right.push(group);
    else if (room > 2 && group.rows.length - room > 2) {
      sides.right.push({ ...group, rows: group.rows.slice(0, room) });
      sides.left.push({ ...group, rows: group.rows.slice(room) });
    } else sides.left.push(group);
    taken += group.rows.length;
  }
  return sides;
}

const linesFor = (title: string): number => (title.length > CHARS_PER_LINE ? 2 : 1);
const rowHeight = (r: Row): number => (linesFor(r.title) + (r.note ? 1 : 0)) * LINE_H + ROW_GAP;

/** Stacks one side's groups in columns, each bent around the middle. */
function placeSide(
  groups: Group[],
  side: "left" | "right",
  items: SceneItem[],
  headings: SceneHeading[],
  compact = false
): void {
  type Cell = { y: number } & ({ heading: string } | { row: Row });
  const columnX = compact ? COMPACT_X : COLUMN_X;
  const maxH = compact ? Infinity : COLUMN_MAX_H;
  const columns: Array<{ cells: Cell[]; h: number }> = [{ cells: [], h: 0 }];
  let room = MAX_PER_SIDE;
  let hidden = 0;
  for (const group of groups) {
    const rows = group.rows.slice(0, room);
    hidden += group.rows.length - rows.length;
    room -= rows.length;
    if (!rows.length) continue;
    let column = columns[columns.length - 1];
    const startColumn = (): void => {
      column = { cells: [], h: 0 };
      columns.push(column);
    };
    if (column.h && column.h + GROUP_GAP + HEADING_H + rowHeight(rows[0]) > maxH) {
      startColumn();
    }
    if (column.h) column.h += GROUP_GAP;
    column.cells.push({ y: column.h + HEADING_H / 2, heading: group.text });
    column.h += HEADING_H;
    for (const row of rows) {
      const h = rowHeight(row);
      if (column.h + h > maxH) startColumn();
      column.cells.push({ y: column.h + h / 2, row });
      column.h += h;
    }
  }
  if (hidden) {
    const last = columns[columns.length - 1];
    last.cells.push({ y: last.h + HEADING_H / 2, heading: `and ${hidden} more in the panel` });
    last.h += HEADING_H;
  }

  const dir = side === "left" ? -1 : 1;
  columns.forEach(({ cells, h }, c) => {
    for (const cell of cells) {
      const y = cell.y - h / 2;
      const t = y / (Math.max(h, COLUMN_MAX_H) / 2);
      const x = dir * (columnX + c * COLUMN_STEP - Math.min(BEND, columnX / 2) * t * t);
      if ("heading" in cell) {
        headings.push({ text: cell.heading, x: x + dir * LABEL_GAP, y, side });
      } else {
        const { row } = cell;
        items.push({ key: row.id, ...row, x, y, side, lines: linesFor(row.title) });
      }
    }
  });
}

const STEP_Y = 104;
const STEP_X = 95;
const COMPACT_STEP_Y = 76;

/** A flow as a path from top to bottom, one stop per step. `compact` makes it a straight line. */
export function flowScene(
  graph: KnowledgeGraph,
  flowId: string,
  steps: Array<{ nodeId: string; label?: string; type?: string; display?: string }>,
  compact = false
): Scene | null {
  const flow = graph.nodes.get(flowId);
  if (!flow || !steps.length) return null;
  const visits = new Map<string, number>();
  const items: SceneItem[] = steps.map((step, i) => {
    const node = graph.nodes.get(step.nodeId);
    const visit = visits.get(step.nodeId) ?? 0;
    visits.set(step.nodeId, visit + 1);
    return {
      key: visit ? `${step.nodeId}#${visit}` : step.nodeId,
      id: step.nodeId,
      type: node?.type ?? (step.type as NodeType | undefined) ?? "module",
      title: node?.title ?? step.display ?? step.nodeId,
      x: compact ? 0 : i % 2 ? STEP_X : -STEP_X,
      y: i * (compact ? COMPACT_STEP_Y : STEP_Y),
      side: compact || i % 2 ? "right" : "left",
      lines: 1,
      note: step.label,
      step: i + 1,
    };
  });
  const edges = items.slice(1).map((item, i) => ({
    from: items[i].key,
    to: item.key,
    type: "flow" as const,
  }));
  return {
    focusId: flowId,
    kind: "flow",
    items,
    headings: [],
    edges,
    compact,
    bounds: boundsOf(items, []),
  };
}

function boundsOf(items: SceneItem[], headings: SceneHeading[]): Scene["bounds"] {
  const b = { x0: 0, y0: -40, x1: 0, y1: 40 };
  const reach = LABEL_GAP + LABEL_W;
  for (const item of [...items, ...headings]) {
    const { x, y, side } = item;
    const centred = "lines" in item && side === "below" && item.lines ? LABEL_W / 2 : 30;
    b.x0 = Math.min(b.x0, side === "left" ? x - reach : x - centred);
    b.x1 = Math.max(b.x1, side === "right" ? x + reach : x + centred);
    b.y0 = Math.min(b.y0, y - 30);
    b.y1 = Math.max(b.y1, y + (side === "below" ? 110 : 36));
  }
  return b;
}
