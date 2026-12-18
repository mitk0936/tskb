import type { ExplorerNode, PositionedNode } from "../types";
import { isGhost, hasChildren } from "../types";
import type { GraphStore } from "../store/graph-store";

// ─── Constants ───────────────────────────────────────────────────────────────

export const CARD_W = 210;
const GHOST_W = 160;
const CARD_H = 32;
/** A card with Docs / Flows chips needs a second row. */
const CARD_WITH_CHIPS_H = 50;
const GHOST_H = 24;

const LANE_PADDING = 28;
const LANE_HEADER_H = 28;
const LANE_GAP = 72;
/** Horizontal gap between depth columns; the expand pill and edges live in it. */
const H_GAP = 96;
const V_GAP = 20;
const EXTERNALS_PER_ROW = 3;

/**
 * Room kept around a boundary's subtree, so its outline and label never touch a
 * neighbour. Also what the boundary renderer inflates the outline by.
 */
export const BOUNDARY_PAD = { top: 34, side: 20, bottom: 18 };

// ─── Visible tree ────────────────────────────────────────────────────────────

/** A visible node and its visible children, in display order. */
export interface TreeItem {
  node: ExplorerNode;
  children: TreeItem[];
}

export type IsExpandedFn = (node: ExplorerNode) => boolean;

/**
 * The nodes that are visible right now, as a forest: what is under the root, and
 * under every expanded folder or module whose chunk is loaded. The map and the
 * sidebar outline both draw this, so they always show the same thing.
 */
export function buildVisibleTree(store: GraphStore, isExpanded: IsExpandedFn): TreeItem[] {
  if (!store.meta) return [];
  const { topFolders, topModules = [], topFiles = [] } = store.meta;

  const build = (node: ExplorerNode): TreeItem => ({
    node,
    children:
      hasChildren(node) && isExpanded(node)
        ? childrenOf(store, node)
            .filter((c) => c.id !== node.id || c.type !== node.type)
            .map(build)
        : [],
  });
  return [...topFolders, ...topModules, ...topFiles].map(build);
}

/** Direct children of a folder or module, as far as their chunk is loaded. */
export function childrenOf(store: GraphStore, node: ExplorerNode): ExplorerNode[] {
  if (node.type === "folder") {
    const chunk = store.folderChunks.get(node.id);
    if (!chunk) return [];
    return [
      ...chunk.subfolders,
      ...chunk.modules,
      ...chunk.exports.filter((e) => e.parentId === node.id),
      ...(chunk.files ?? []),
    ];
  }
  if (node.type === "module") {
    const chunk = node.parentId ? store.folderChunks.get(node.parentId) : undefined;
    return chunk?.exports.filter((e) => e.parentId === node.id) ?? [];
  }
  return [];
}

// ─── Layout ──────────────────────────────────────────────────────────────────

/** The rectangle a boundary's whole visible subtree occupies. */
export interface BoundaryBox {
  id: string;
  name: string;
  x: number;
  y: number;
  w: number;
  h: number;
}

export interface LaneLayout {
  structureNodes: PositionedNode[];
  externalNodes: PositionedNode[];
  /** Outermost first, so nested boundaries draw on top. */
  boundaries: BoundaryBox[];
  /** Y origin of the externals lane */
  externalsLaneY: number;
}

/**
 * Positions every visible node. Each depth is a column, and a parent sits level
 * with its first child, so every subtree owns a rectangle no other node enters:
 * expanding a folder only pushes down what is below it, and a boundary outline is
 * exactly the box around its members.
 */
export function computeLayout(
  store: GraphStore,
  isExpanded: IsExpandedFn,
  hasRefs: (nodeId: string) => boolean = () => false
): LaneLayout {
  const structureNodes: PositionedNode[] = [];
  const boundaries: BoundaryBox[] = [];

  const sized = (node: ExplorerNode, x: number, y: number): PositionedNode => {
    const ghost = isGhost(node);
    return {
      ...node,
      x,
      y,
      w: ghost ? GHOST_W : CARD_W,
      h: ghost ? GHOST_H : hasRefs(node.id) ? CARD_WITH_CHIPS_H : CARD_H,
    };
  };

  /** Places a subtree with its top at `y`; returns the edges of what it used. */
  const place = (item: TreeItem, depth: number, y: number): { right: number; bottom: number } => {
    const boundary = item.node.detail.boundary as string | undefined;
    const top = boundary ? y + BOUNDARY_PAD.top : y;
    const positioned = sized(item.node, LANE_PADDING + depth * (CARD_W + H_GAP), top);
    structureNodes.push(positioned);

    // Reserve the outline's slot now so an outer boundary draws before inner ones.
    const box: BoundaryBox | null = boundary
      ? { id: item.node.id, name: boundary, x: 0, y: 0, w: 0, h: 0 }
      : null;
    if (box) boundaries.push(box);

    let right = positioned.x + positioned.w;
    let bottom = top + positioned.h;
    let childY = top;
    for (const child of item.children) {
      const used = place(child, depth + 1, childY);
      right = Math.max(right, used.right);
      bottom = Math.max(bottom, used.bottom);
      childY = used.bottom + V_GAP;
    }

    if (!box) return { right, bottom };
    box.x = positioned.x - BOUNDARY_PAD.side;
    box.y = y;
    box.w = right + BOUNDARY_PAD.side - box.x;
    box.h = bottom + BOUNDARY_PAD.bottom - box.y;
    return { right: box.x + box.w, bottom: box.y + box.h };
  };

  let y = LANE_HEADER_H + LANE_PADDING;
  for (const item of buildVisibleTree(store, isExpanded)) {
    y = place(item, 0, y).bottom + V_GAP;
  }

  const externalsLaneY = y + LANE_GAP;
  const externalNodes = (store.meta?.externals ?? []).map((node, i) =>
    sized(
      node,
      LANE_PADDING + (i % EXTERNALS_PER_ROW) * (CARD_W + H_GAP / 2),
      externalsLaneY +
        LANE_HEADER_H +
        Math.floor(i / EXTERNALS_PER_ROW) * (CARD_WITH_CHIPS_H + V_GAP)
    )
  );

  return { structureNodes, externalNodes, boundaries, externalsLaneY };
}
