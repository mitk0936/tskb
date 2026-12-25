import type { KnowledgeGraph } from "../../core/graph/types.js";
import { searchGraph } from "../../core/search/search-graph.js";

const MAX_SUGGESTIONS = 3;

/** The JSON `pick` and `context` answer with when no node has this id or path. */
export function nodeNotFound(graph: KnowledgeGraph, identifier: string) {
  const ids = new Set(searchGraph(graph, identifier).map((hit) => hit.entry.id));
  const didYouMean = [...ids].slice(0, MAX_SUGGESTIONS);
  return {
    error: "Node not found in graph",
    identifier,
    ...(didYouMean.length > 0 ? { didYouMean } : {}),
    suggestion:
      "Use a valid node ID (folder, module, export, file, term, doc) or a filesystem path. Run `tskb ls` to see available folders.",
  };
}
