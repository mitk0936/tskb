// What the graph view knows: every node that takes part in the docs, and how they
// connect. Built once from the meta chunk, so it needs no folder to be loaded.

import type { MetaChunk } from "../graph/chunk-types";
import type { EdgeLinkType, NodeType } from "../types";
import { shortNodeLabel } from "../router/components/NodeLabel";

export interface GraphNode {
  id: string;
  type: NodeType;
  title: string;
  /** How many connections it has; sets how large it is drawn. */
  degree: number;
}

export interface GraphEdge {
  source: string;
  target: string;
  type: EdgeLinkType | "contains";
  label?: string;
}

export interface KnowledgeGraph {
  nodes: Map<string, GraphNode>;
  edges: GraphEdge[];
  /** The edges that start or end at a node. */
  edgesOf: Map<string, GraphEdge[]>;
}

export function buildGraph(meta: MetaChunk): KnowledgeGraph {
  const nodes = new Map<string, GraphNode>();
  const add = (id: string, type: NodeType, title: string): void => {
    if (!nodes.has(id)) nodes.set(id, { id, type, title, degree: 0 });
  };
  for (const n of meta.docs) add(n.id, "doc", n.description || n.label);
  for (const n of meta.flows) add(n.id, "flow", n.description || n.id);
  for (const n of meta.terms) add(n.id, "term", n.id);
  for (const n of meta.externals) add(n.id, "external", n.id);
  for (const [id, { type, display }] of Object.entries(meta.refs ?? {})) {
    add(id, type, shortNodeLabel(type, display));
  }
  // The folders and modules around those, so code that belongs together sits together.
  const folders = new Set(meta.folderIds);
  for (const id of [...nodes.keys()]) {
    for (let up = meta.parentOf[id]; up && !nodes.has(up); up = meta.parentOf[up]) {
      if (folders.has(up)) add(up, "folder", `${up.split("/").pop() || up}/`);
    }
  }
  for (const n of meta.topFolders) {
    const known = nodes.get(n.id);
    if (known) known.title = shortNodeLabel("folder", n.path ?? n.label);
  }

  const edges: GraphEdge[] = [];
  const edgesOf = new Map<string, GraphEdge[]>();
  const connect = (edge: GraphEdge): void => {
    const ends = [nodes.get(edge.source), nodes.get(edge.target)];
    if (!ends[0] || !ends[1] || edge.source === edge.target) return;
    edges.push(edge);
    for (const end of ends as GraphNode[]) {
      end.degree++;
      const list = edgesOf.get(end.id);
      if (list) list.push(edge);
      else edgesOf.set(end.id, [edge]);
    }
  };
  for (const e of meta.crossEdges) connect(e);
  for (const id of nodes.keys()) {
    const parent = nearestKnown(meta.parentOf, nodes, id);
    if (parent) connect({ source: parent, target: id, type: "contains" });
  }
  return { nodes, edges, edgesOf };
}

/** The closest ancestor that is in the graph. */
function nearestKnown(
  parentOf: Record<string, string>,
  nodes: Map<string, GraphNode>,
  id: string
): string | undefined {
  const seen = new Set([id]);
  let up: string | undefined = parentOf[id];
  while (up && !nodes.has(up) && !seen.has(up)) {
    seen.add(up);
    up = parentOf[up];
  }
  return up && nodes.has(up) ? up : undefined;
}
