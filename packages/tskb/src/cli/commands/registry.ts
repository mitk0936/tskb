import type { KnowledgeGraph } from "../../core/graph/types.js";
import type { SearchEntry } from "../../core/search/rank.js";
import { searchGraph, toSearchEntries } from "../../core/search/search-graph.js";
import { loadGraph } from "../utils/graph-loader.js";
import { parseLimit } from "../utils/limit.js";
import { jsonOut, plainOut } from "../utils/logger.js";
import { formatCount, formatMatch, matchInfo, type MatchInfo } from "../utils/search-results.js";
import { createLogger } from "../../log/index.js";

const log = createLogger("cli:registry");

type RegistryKind = "folder" | "module" | "export" | "file" | "external" | "term";

const VALID_KINDS: RegistryKind[] = ["folder", "module", "export", "file", "external", "term"];

const SAMPLE_SIZE = 5;
const DEFAULT_SEARCH_LIMIT = 20;

interface RegistryEntry {
  nodeId: string;
  kind: RegistryKind;
  desc: string;
  path?: string;
}

interface RegistryListResult {
  type?: RegistryKind;
  query?: string;
  /** How many nodes there are, before the cut at `--limit`. */
  total: number;
  nodes: (RegistryEntry & Partial<MatchInfo>)[];
}

interface RegistryOverviewResult {
  counts: Record<RegistryKind, number>;
  samples: Record<RegistryKind, RegistryEntry[]>;
}

const toEntry = ({ id, type, desc, path }: SearchEntry): RegistryEntry => ({
  nodeId: id,
  kind: type as RegistryKind,
  desc,
  ...(path ? { path } : {}),
});

/** Every node of a kind, by id. */
function listKind(graph: KnowledgeGraph, kind: RegistryKind): RegistryEntry[] {
  return toSearchEntries(graph, [kind])
    .map(toEntry)
    .sort((a, b) => a.nodeId.localeCompare(b.nodeId));
}

/**
 * List or search the registry — folders, modules, exports, files, externals,
 * and terms. Designed for doc authors who need to discover what already
 * exists before declaring something new (reuse a Term, link to a known
 * External, find sibling Modules in an area).
 *
 * - No args: overview with counts and a sample of each kind.
 * - `<query>`: search by question, keywords or name, like `tskb search`.
 * - `--type=<kind>`: scope listing or search to one kind.
 * - `--limit=<n>`: how many nodes to show (per kind in the overview).
 */
export async function registry(
  query: string | undefined,
  options: { type?: string; limit?: string },
  optimized: boolean,
  plain: boolean
): Promise<void> {
  const kind = VALID_KINDS.find((k) => k === options.type);
  if (options.type && !kind) {
    log.error(`Error: --type must be one of: ${VALID_KINDS.join(", ")}`);
    process.exit(1);
  }
  const defaultLimit = kind ? Infinity : SAMPLE_SIZE;
  const limit = parseLimit(options.limit, query ? DEFAULT_SEARCH_LIMIT : defaultLimit);
  const graph = loadRegistry();

  if (!query && !kind) {
    const result = overview(graph, limit);
    if (plain) plainOut(formatOverviewPlain(result));
    else jsonOut(result, optimized);
    return;
  }

  const result = query
    ? searchRegistry(graph, query, kind, limit)
    : listRegistry(graph, kind!, limit);
  if (plain) plainOut(formatListPlain(result));
  else jsonOut(result, optimized);
}

function loadRegistry(): KnowledgeGraph {
  const loadDone = log.time("Loading graph");
  const graph = loadGraph(["folders", "modules", "exports", "files", "externals", "terms"]);
  loadDone();
  return graph;
}

function searchRegistry(
  graph: KnowledgeGraph,
  query: string,
  kind: RegistryKind | undefined,
  limit: number
): RegistryListResult {
  const searchDone = log.time("Searching registry");
  const hits = searchGraph(graph, query, kind ? [kind] : VALID_KINDS);
  searchDone();
  const nodes = hits.slice(0, limit).map((hit) => ({ ...toEntry(hit.entry), ...matchInfo(hit) }));
  log.debug(`   ${hits.length} matches, returning ${nodes.length}`);
  return { ...(kind ? { type: kind } : {}), query, total: hits.length, nodes };
}

function listRegistry(
  graph: KnowledgeGraph,
  kind: RegistryKind,
  limit: number
): RegistryListResult {
  const all = listKind(graph, kind);
  log.debug(`   ${all.length} ${kind}${all.length === 1 ? "" : "s"} listed`);
  return { type: kind, total: all.length, nodes: all.slice(0, limit) };
}

/** How many nodes each kind has, with the first few as a sample. */
function overview(graph: KnowledgeGraph, sampleSize: number): RegistryOverviewResult {
  const result = { counts: {}, samples: {} } as RegistryOverviewResult;
  for (const kind of VALID_KINDS) {
    const all = listKind(graph, kind);
    result.counts[kind] = all.length;
    result.samples[kind] = all.slice(0, sampleSize);
  }
  return result;
}

function formatOverviewPlain(result: RegistryOverviewResult): string {
  const total = Object.values(result.counts).reduce((a, b) => a + b, 0);
  const lines: string[] = [`Registry overview: ${total} nodes`, ""];

  for (const kind of VALID_KINDS) {
    const count = result.counts[kind];
    const samples = result.samples[kind];
    lines.push(`  ${kind}s: ${count}`);
    for (const s of samples) {
      lines.push(`    ${s.nodeId} — ${s.desc}`);
    }
    if (count > samples.length) {
      lines.push(`    ... ${count - samples.length} more (use --type=${kind} to list all)`);
    }
    lines.push("");
  }

  return lines.join("\n").trimEnd();
}

const isMatch = <T extends object>(node: T): node is T & MatchInfo => "score" in node;

function formatListPlain(result: RegistryListResult): string {
  const parts: string[] = [];
  if (result.type) parts.push(`${result.type}s`);
  if (result.query) parts.push(`matching "${result.query}"`);
  const filter = parts.length > 0 ? ` — ${parts.join(" ")}` : "";

  const count = formatCount(result.nodes.length, result.total);
  const header = `Registry: ${count} ${result.total === 1 ? "node" : "nodes"}${filter}`;
  if (result.nodes.length === 0) return header;

  const lines: string[] = [header, ""];
  for (const n of result.nodes) {
    const score = isMatch(n) ? ` ${formatMatch(n)}` : "";
    const pathSuffix = n.path ? ` (${n.path})` : "";
    lines.push(`  ${n.nodeId} (${n.kind})${score}${pathSuffix}`);
    lines.push(`    ${n.desc}`);
  }
  return lines.join("\n").trimEnd();
}
