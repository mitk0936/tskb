import type { AnyNode } from "../../core/graph/types.js";
import type { SearchHit } from "../../core/search/rank.js";
import { searchGraph, type GraphEntry } from "../../core/search/search-graph.js";
import { loadGraph } from "../utils/graph-loader.js";
import { parseLimit } from "../utils/limit.js";
import { jsonOut, plainOut } from "../utils/logger.js";
import { formatCount, formatMatch, matchInfo, type MatchInfo } from "../utils/search-results.js";
import { createLogger } from "../../log/index.js";

const log = createLogger("cli:search");

const NODE_TYPES: AnyNode["type"][] = [
  "folder",
  "module",
  "export",
  "file",
  "external",
  "term",
  "flow",
  "doc",
];

const DEFAULT_LIMIT = 10;

interface ResultRow extends MatchInfo {
  nodeId: string;
  type: string;
  desc: string;
  path: string;
  priority?: string;
  boundary?: string;
  structureSummary?: string;
  morphologySummary?: string;
  importsSummary?: string;
}

interface SearchResult {
  query: string;
  /** How many nodes matched, before the cut at `--limit`. */
  total: number;
  results: ResultRow[];
}

/** Search the whole graph, or one kind of node, by question, keywords or name. */
export async function search(
  query: string,
  options: { type?: string; limit?: string },
  optimized: boolean,
  plain: boolean
): Promise<void> {
  const limit = parseLimit(options.limit, DEFAULT_LIMIT);
  const type = NODE_TYPES.find((t) => t === options.type);
  if (options.type && !type) {
    throw new Error(`--type must be one of: ${NODE_TYPES.join(", ")}`);
  }

  const loadDone = log.time("Loading graph");
  const graph = loadGraph();
  loadDone();

  const searchDone = log.time("Searching");
  const hits = searchGraph(graph, query, type && [type]);
  searchDone();

  const result: SearchResult = {
    query,
    total: hits.length,
    results: hits.slice(0, limit).map(toRow),
  };
  log.debug(`   ${hits.length} matches, returning top ${result.results.length}`);

  if (plain) {
    plainOut(formatSearchPlain(result));
  } else {
    jsonOut(result, optimized);
  }
}

function toRow(hit: SearchHit<GraphEntry>): ResultRow {
  const { node, id, type, desc, path } = hit.entry;
  return { nodeId: id, type, desc, path: path ?? "", ...matchInfo(hit), ...extras(node) };
}

/** The extra fields a node has for its kind, left out when empty. */
function extras(node: AnyNode): Partial<ResultRow> {
  switch (node.type) {
    case "doc":
    case "flow":
      return { priority: node.priority };
    case "folder":
      return present({ boundary: node.boundary, structureSummary: node.structureSummary });
    case "module":
      return present({
        morphologySummary: node.morphologySummary,
        importsSummary: node.importsSummary,
      });
    case "export":
      return present({ morphologySummary: node.morphologySummary });
    default:
      return {};
  }
}

function present(fields: Record<string, string | undefined>): Partial<ResultRow> {
  return Object.fromEntries(Object.entries(fields).filter(([, value]) => value));
}

function formatSearchPlain({ query, total, results }: SearchResult): string {
  const lines: string[] = [
    `Search: "${query}" — ${formatCount(results.length, total)} results`,
    "",
  ];

  for (const r of results) {
    const kind = r.priority ? `${r.type}, ${r.priority}` : r.type;
    lines.push(`id: ${r.nodeId} (${kind}) ${formatMatch(r)}`);
    lines.push(`  ${r.desc}`);

    const meta: string[] = [];
    if (r.path) meta.push(`path: ${r.path}`);
    if (r.boundary) meta.push(`boundary: ${r.boundary}`);
    if (r.structureSummary) meta.push(r.structureSummary);
    if (r.morphologySummary) meta.push(r.morphologySummary);
    if (r.importsSummary) meta.push(r.importsSummary);
    if (meta.length > 0) lines.push(`  ${meta.join(" | ")}`);

    lines.push("");
  }

  return lines.join("\n").trimEnd();
}
