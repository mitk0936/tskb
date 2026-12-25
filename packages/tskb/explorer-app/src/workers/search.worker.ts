import { SearchIndex, type SearchEntry } from "../../../src/core/search/rank";
import { stripHtml } from "../../../src/core/search/strip-html";
import { createLogger } from "../log";
import type { ExplorerNode, SearchResult } from "../types";

const log = createLogger("app:search-worker");

/** The outline lists this many matches at most. */
const MAX_RESULTS = 50;

// ─── Protocol ────────────────────────────────────────────────────────────────

type InMessage = { type: "init"; url: string } | { type: "search"; query: string };

export type OutMessage =
  | { type: "ready" }
  | { type: "results"; query: string; results: SearchResult[] };

// ─── State ───────────────────────────────────────────────────────────────────

let index: SearchIndex | null = null;
/** Settles once init() has loaded the index (or failed); searches wait on it. */
let ready: Promise<void> = Promise.resolve();

function toSearchEntry(node: ExplorerNode): SearchEntry {
  const { code, html, _ghost } = node.detail ?? {};
  const content = Array.isArray(code)
    ? code.join(" ")
    : typeof html === "string"
      ? stripHtml(html)
      : "";
  return {
    id: node.id,
    type: node.type,
    label: node.label,
    desc: node.description ?? "",
    path: node.path,
    content,
    undocumented: _ghost === "true",
  };
}

async function init(url: string): Promise<void> {
  const res = await fetch(url);
  if (!res.ok) throw new Error(`search-index fetch failed: ${res.status}`);
  const raw: ExplorerNode[] = await res.json();
  index = new SearchIndex(raw.map(toSearchEntry));
  const out: OutMessage = { type: "ready" };
  self.postMessage(out);
}

// ─── Message handler ─────────────────────────────────────────────────────────

self.addEventListener("message", (e: MessageEvent<InMessage>) => {
  const msg = e.data;
  if (msg.type === "init") {
    ready = init(msg.url).catch((err) => log.error("init failed: %o", err));
    return;
  }
  if (msg.type === "search") {
    // A query posted before the index is loaded (e.g. one restored from the URL
    // on page load) is answered once it is, instead of with an empty result.
    void ready.then(() => {
      const hits = index?.search(msg.query).slice(0, MAX_RESULTS) ?? [];
      const results = hits.map(({ entry: { id, type, label, desc, path } }) => {
        return { id, type, label, desc, path } as SearchResult;
      });
      const out: OutMessage = { type: "results", query: msg.query, results };
      self.postMessage(out);
    });
  }
});
