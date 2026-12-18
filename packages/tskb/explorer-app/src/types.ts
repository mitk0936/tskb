export type NodeType =
  | "folder"
  | "module"
  | "export"
  | "doc"
  | "flow"
  | "term"
  | "external"
  | "file";

export type EdgeLinkType = "imports" | "imports-type" | "references" | "related-to" | "flow-step";

export interface ExplorerNode {
  id: string;
  type: NodeType;
  /** Short display name (last segment of id or path) */
  label: string;
  description: string;
  path?: string;
  /** Parent node id (used for tree layout and edge inference) */
  parentId?: string;
  priority?: "essential" | "constraint" | "supplementary";
  edgeCount: number;
  /** Extra key-value fields shown in the detail panel */
  detail: Record<string, string | string[]>;
}

export interface ExplorerLink {
  source: string;
  target: string;
  type: EdgeLinkType;
  label?: string;
}

/** What a link to a node needs to render: its kind and a path (or name) to show. */
export interface NodeRefMeta {
  type: NodeType;
  display: string;
}

/** One row of the search results. Docs, flows and terms appear here even though the map can't draw them. */
export interface SearchResult {
  id: string;
  type: NodeType;
  label: string;
  desc: string;
  path?: string;
}

export const isGhost = (node: ExplorerNode): boolean => node.detail._ghost === "true";
export const hasChildren = (node: ExplorerNode): boolean => node.detail._hasChildren === "true";
export const childCount = (node: ExplorerNode): number =>
  parseInt((node.detail._childCount as string) ?? "0", 10);

/** ExplorerNode with its computed SVG box after layout */
export interface PositionedNode extends ExplorerNode {
  x: number;
  y: number;
  w: number;
  h: number;
}

// ── Panel view callbacks ───────────────────────────────────────────────────────

export type GetNodeFn = (nodeId: string) => ExplorerNode | undefined;
export type GetRefsForFn = (nodeId: string, kind: "docs" | "flows") => ExplorerNode[];
export type OnNodeRefClick = (nodeId: string, anchor: HTMLElement) => void;
export type OnNodeHighlightFn = (nodeId: string | null) => void;
export type OnNodePrefetchFn = (nodeId: string) => Promise<void>;
/** Highlights the matching relation arc on the canvas; pass null to clear. */
export type OnRelationHighlightFn = (edge: { from: string; to: string } | null) => void;

/** Callbacks and lookups supplied by the host so panel views never reach into the rest of the SPA. */
export interface NodeRefHooks {
  getNode: GetNodeFn;
  getRefsFor: GetRefsForFn;
  onNodeRef: OnNodeRefClick;
  /** Shows a node on the map while the current view stays open; false when it can't. */
  onPointAt: (nodeId: string) => boolean;
  onNodeHighlight: OnNodeHighlightFn;
  onNodePrefetch: OnNodePrefetchFn;
  onRelationHighlight: OnRelationHighlightFn;
  /** Kind and display text of a node whose chunk may not be loaded yet. */
  getRefMeta: (nodeId: string) => NodeRefMeta | undefined;
  /** Every cross edge that starts or ends at the node. */
  getLinks: (nodeId: string) => ExplorerLink[];
  /** Direct children of a folder or module, as far as they are loaded. */
  getChildren: (nodeId: string) => ExplorerNode[];
  /** Expands the map down to these nodes, frames them, and dims the rest. */
  onShowOnMap: (nodeIds: string[]) => void;
  /** The nodes a passage under the pointer mentions, so the graph can light them; empty to clear. */
  onPassage: (nodeIds: string[]) => void;
  /** The reader picked one step of the open flow. */
  onStep: (index: number) => void;
  /** The active view changed its own `route`: the URL has to follow. */
  onAddressChange: () => void;
  /** Asks the panel to render the active view again, after its data arrived. */
  onViewReady: () => void;
}
