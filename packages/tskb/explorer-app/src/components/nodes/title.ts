import type { ExplorerNode, NodeType } from "../../types";

/** Colour of each node kind, as the theme token that carries it. */
export const NODE_COLORS: Record<NodeType, string> = {
  folder: "var(--n-folder)",
  module: "var(--n-module)",
  export: "var(--n-export)",
  doc: "var(--n-doc)",
  flow: "var(--n-flow)",
  term: "var(--n-term)",
  external: "var(--n-external)",
  file: "var(--n-file)",
};

/** What each node kind is called in the UI. */
export const NODE_NAMES: Record<NodeType, string> = {
  folder: "Folder",
  module: "Module",
  export: "Export",
  doc: "Doc",
  flow: "Flow",
  term: "Term",
  external: "External",
  file: "File",
};

/** Display label for an export node with a kind suffix: fn(...) or Class {...}. */
export function exportDisplayLabel(label: string, morphologySummary?: string): string {
  if (!morphologySummary) return label;
  if (morphologySummary.includes("function")) return `${label}(...)`;
  if (morphologySummary.includes("class")) return `${label} {...}`;
  return label;
}

/** The name a node goes by on its card, in the outline and at the top of its details. */
export function nodeTitle(node: ExplorerNode): string {
  switch (node.type) {
    case "folder":
    case "module":
    case "file":
      return node.path?.split("/").pop() || node.label;
    case "export":
      return exportDisplayLabel(node.label, node.detail.morphology as string | undefined);
    case "doc":
      return node.description || node.label;
    default:
      return node.id;
  }
}
