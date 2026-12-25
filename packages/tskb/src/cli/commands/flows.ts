import type { FlowNode } from "../../core/graph/types.js";
import { searchGraph } from "../../core/search/search-graph.js";
import { loadGraph } from "../utils/graph-loader.js";
import { parseLimit } from "../utils/limit.js";
import { jsonOut, plainOut } from "../utils/logger.js";
import { byPriority } from "../utils/priority.js";
import { formatCount, formatMatch, matchInfo, type MatchInfo } from "../utils/search-results.js";
import { createLogger } from "../../log/index.js";

const log = createLogger("cli:flows");

const DEFAULT_SEARCH_LIMIT = 10;

interface FlowEntry {
  nodeId: string;
  desc: string;
  priority: string;
  steps: Array<{ nodeId: string; order: number; label?: string }>;
}

interface FlowsResult {
  /** How many flows there are, before the cut at `--limit`. */
  total: number;
  flows: FlowEntry[];
}

interface FlowsSearchResult {
  query: string;
  /** How many flows matched, before the cut at `--limit`. */
  total: number;
  flows: (FlowEntry & MatchInfo)[];
}

function toEntry(flow: FlowNode): FlowEntry {
  return {
    nodeId: flow.id,
    desc: flow.desc,
    priority: flow.priority,
    steps: flow.steps.map((s) => ({
      nodeId: s.nodeId,
      order: s.order,
      ...(s.label ? { label: s.label } : {}),
    })),
  };
}

/**
 * List all flows (constraints first, then essential, then supplementary),
 * or search them by question, keywords or name.
 */
export async function flows(
  query: string | undefined,
  limit: string | undefined,
  optimized: boolean,
  plain: boolean
): Promise<void> {
  const max = parseLimit(limit, query ? DEFAULT_SEARCH_LIMIT : Infinity);

  const loadDone = log.time("Loading graph");
  const graph = loadGraph(["flows"]);
  loadDone();

  if (!query) {
    const all = Object.values(graph.nodes.flows).sort(byPriority);
    const result: FlowsResult = { total: all.length, flows: all.slice(0, max).map(toEntry) };
    log.debug(`   ${result.flows.length} flows listed`);
    if (plain) {
      plainOut(formatFlowsListPlain(result));
    } else {
      jsonOut(result, optimized);
    }
    return;
  }

  const searchDone = log.time("Searching flows");
  const hits = searchGraph(graph, query, ["flow"]);
  searchDone();

  const result: FlowsSearchResult = {
    query,
    total: hits.length,
    flows: hits
      .slice(0, max)
      .map((hit) => ({ ...toEntry(hit.entry.node as FlowNode), ...matchInfo(hit) })),
  };
  log.debug(`   ${hits.length} matches, returning ${result.flows.length}`);

  if (plain) {
    plainOut(formatFlowsSearchPlain(result));
  } else {
    jsonOut(result, optimized);
  }
}

const formatSteps = (flow: FlowEntry): string =>
  `     ${flow.steps.map((s) => s.nodeId).join(" → ")}`;

function formatFlowsListPlain({ total, flows }: FlowsResult): string {
  if (total === 0) return "Flows: 0 flows";

  const lines: string[] = [`Flows: ${formatCount(flows.length, total)} flows`, ""];

  for (const f of flows) {
    lines.push(`  id: ${f.nodeId} [${f.priority}] — ${f.desc}`, formatSteps(f));
  }

  return lines.join("\n").trimEnd();
}

function formatFlowsSearchPlain({ query, total, flows }: FlowsSearchResult): string {
  const lines: string[] = [`Flows: "${query}" — ${formatCount(flows.length, total)} results`, ""];

  for (const f of flows) {
    lines.push(`  id: ${f.nodeId} [${f.priority}] ${formatMatch(f)} — ${f.desc}`, formatSteps(f));
  }

  return lines.join("\n").trimEnd();
}
