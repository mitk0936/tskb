import type { AnyNode, FolderNode, KnowledgeGraph } from "../graph/types.js";
import { SearchIndex, type SearchEntry, type SearchHit } from "./rank.js";
import { stripHtml } from "./strip-html.js";

/** A searchable entry that remembers the graph node it was made from. */
export interface GraphEntry extends SearchEntry {
  node: AnyNode;
}

/** Ranks the graph's nodes against a question, keywords or a name. `types` narrows it to some kinds. */
export function searchGraph(
  graph: KnowledgeGraph,
  query: string,
  types?: AnyNode["type"][]
): SearchHit<GraphEntry>[] {
  return new SearchIndex(toSearchEntries(graph, types)).search(query);
}

/** Every node of the graph as text to search, optionally only the given kinds. */
export function toSearchEntries(graph: KnowledgeGraph, types?: AnyNode["type"][]): GraphEntry[] {
  return Object.values(graph.nodes)
    .flatMap((nodesById): AnyNode[] => Object.values(nodesById))
    .filter((node) => !types || types.includes(node.type))
    .map((node) => ({
      id: node.id,
      type: node.type,
      label: getLabel(node),
      desc: getDesc(node),
      path: getPath(node),
      content: getContent(node),
      node,
    }));
}

/** The name people use for a node: a doc's file name, or the last part of a dotted id. */
function getLabel(node: AnyNode): string {
  switch (node.type) {
    case "doc":
      return node.id
        .split("/")
        .pop()!
        .replace(/\.tskb\.tsx$/, "");
    case "term":
    case "flow":
    case "external":
      return node.id;
    default:
      return node.id.split(".").pop()!;
  }
}

function getDesc(node: AnyNode): string {
  if (node.type !== "doc") return node.desc;
  return node.explains || stripHtml(node.content).slice(0, 200);
}

function getPath(node: AnyNode): string | undefined {
  if ("resolvedPath" in node) return node.resolvedPath;
  if ("filePath" in node) return node.filePath;
  if ("path" in node) return node.path;
  return undefined;
}

/** What a node says beyond its name and description: doc text, code outline, children, steps. */
function getContent(node: AnyNode): string {
  switch (node.type) {
    case "doc":
      return stripHtml(node.content);
    case "folder":
      return joinText(node.packageName, node.boundary, ...childNames(node));
    case "module":
      return joinText(
        ...(node.morphology ?? []),
        ...(node.imports ?? []),
        node.morphologySummary,
        node.importsSummary
      );
    case "export":
      return joinText(...(node.morphology ?? []), node.morphologySummary);
    case "external":
      return joinText(...Object.entries(node.metadata ?? {}).map(([k, v]) => `${k}: ${v}`));
    case "flow":
      return joinText(...node.steps.flatMap((s) => [s.nodeId, s.label]));
    default:
      return "";
  }
}

const childNames = ({ children }: FolderNode): string[] =>
  children ? [...children.folders, ...children.files].map((child) => child.name) : [];

const joinText = (...parts: Array<string | undefined>): string => parts.filter(Boolean).join(" ");
