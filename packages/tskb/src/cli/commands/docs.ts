import type { DocNode } from "../../core/graph/types.js";
import { searchGraph } from "../../core/search/search-graph.js";
import { loadGraph } from "../utils/graph-loader.js";
import { parseLimit } from "../utils/limit.js";
import { jsonOut, plainOut } from "../utils/logger.js";
import { byPriority } from "../utils/priority.js";
import { formatCount, formatMatch, matchInfo, type MatchInfo } from "../utils/search-results.js";
import { createLogger } from "../../log/index.js";

const log = createLogger("cli:docs");

const DEFAULT_SEARCH_LIMIT = 10;

interface DocEntry {
  nodeId: string;
  explains: string;
  filePath: string;
  priority: string;
}

interface DocsResult {
  /** How many docs there are, before the cut at `--limit`. */
  total: number;
  docs: DocEntry[];
}

interface DocsSearchResult {
  query: string;
  /** How many docs matched, before the cut at `--limit`. */
  total: number;
  docs: (DocEntry & MatchInfo)[];
}

const toEntry = ({ id, explains, filePath, priority }: DocNode): DocEntry => ({
  nodeId: id,
  explains,
  filePath,
  priority,
});

/**
 * List all docs (constraints first, then essential, then supplementary),
 * or search them by question, keywords or name.
 */
export async function docs(
  query: string | undefined,
  limit: string | undefined,
  optimized: boolean,
  plain: boolean
): Promise<void> {
  const max = parseLimit(limit, query ? DEFAULT_SEARCH_LIMIT : Infinity);

  const loadDone = log.time("Loading graph");
  const graph = loadGraph(["docs"]);
  loadDone();

  if (!query) {
    const all = Object.values(graph.nodes.docs).sort(byPriority);
    const result: DocsResult = { total: all.length, docs: all.slice(0, max).map(toEntry) };
    log.debug(`   ${result.docs.length} docs listed`);
    if (plain) {
      plainOut(formatDocsListPlain(result));
    } else {
      jsonOut(result, optimized);
    }
    return;
  }

  const searchDone = log.time("Searching docs");
  const hits = searchGraph(graph, query, ["doc"]);
  searchDone();

  const result: DocsSearchResult = {
    query,
    total: hits.length,
    docs: hits
      .slice(0, max)
      .map((hit) => ({ ...toEntry(hit.entry.node as DocNode), ...matchInfo(hit) })),
  };
  log.debug(`   ${hits.length} matches, returning ${result.docs.length}`);

  if (plain) {
    plainOut(formatDocsSearchPlain(result));
  } else {
    jsonOut(result, optimized);
  }
}

function formatDocsListPlain({ total, docs }: DocsResult): string {
  const lines: string[] = [`Docs: ${formatCount(docs.length, total)} docs`, ""];

  for (const d of docs) {
    lines.push(`  id: ${d.nodeId} [${d.priority}] — ${d.explains}`);
  }

  return lines.join("\n").trimEnd();
}

function formatDocsSearchPlain({ query, total, docs }: DocsSearchResult): string {
  const lines: string[] = [`Docs: "${query}" — ${formatCount(docs.length, total)} results`, ""];

  for (const d of docs) {
    lines.push(`  id: ${d.nodeId} [${d.priority}] ${formatMatch(d)} — ${d.explains}`);
  }

  return lines.join("\n").trimEnd();
}
