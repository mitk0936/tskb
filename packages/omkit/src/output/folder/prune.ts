import fs from "node:fs";
import path from "node:path";

/** A week, the age past which the interactive app offers to prune. */
export const WEEK_MS = 7 * 24 * 60 * 60 * 1000;

/**
 * How recently a run without a `result.json` must have been written to for it to count as
 * still going. A settled run always has one; a live one gets it at the end, so a fresh folder
 * without it is most likely a run in flight — a dev stack can sit quiet for a long time, hence
 * the generous window. Older than this and it is a run that died without writing one.
 */
const LIVE_WINDOW_MS = 6 * 60 * 60 * 1000;

/** `<YYYY-MM-DD>/<HH-MM-SS>` with an optional collision suffix — the only folders prune touches. */
const DATE_DIR = /^(\d{4})-(\d{2})-(\d{2})$/;
const TIME_DIR = /^(\d{2})-(\d{2})-(\d{2})(?:-[0-9a-z]+)?$/i;

/** One run folder under `logs/`. */
export interface StoredRun {
  /** `<name>-<hash8>`: which om (or action) it belongs to. */
  readonly om: string;
  /** Absolute path of the run folder. */
  readonly dir: string;
  /** When it started, read from its folder names (local time, as they were written). */
  readonly startedAt: number;
  /** Has no `result.json` yet and was written to recently: probably still running. */
  readonly live: boolean;
}

export interface PruneOptions {
  /** Remove runs that started longer ago than this. The default when nothing else is chosen: a week. */
  readonly olderThanMs?: number;
  /** Remove every run. */
  readonly all?: boolean;
  /**
   * Never remove an om's newest run. On its own it means "everything but the newest of each";
   * with `olderThanMs` or `all` it guards the newest run from them.
   */
  readonly keepLatest?: boolean;
  /** List what would go without removing anything. */
  readonly dryRun?: boolean;
  /** Run folders to leave alone whatever else says — runs a caller knows are live. */
  readonly protect?: readonly string[];
  /** The clock, for tests. */
  readonly now?: number;
}

export interface PruneResult {
  readonly logs: string;
  readonly removed: readonly {
    readonly om: string;
    readonly dir: string;
    readonly bytes: number;
  }[];
  /** Runs that matched but were left: still running, protected, or could not be deleted. */
  readonly skipped: readonly { readonly dir: string; readonly reason: string }[];
  readonly kept: number;
  readonly bytes: number;
  readonly dryRun: boolean;
}

const childDirs = (dir: string): string[] => {
  try {
    return fs
      .readdirSync(dir, { withFileTypes: true })
      .filter((e) => e.isDirectory())
      .map((e) => e.name);
  } catch {
    return [];
  }
};

/** The newest mtime of a folder's own files — how recently a run wrote anything. */
function lastWrite(dir: string): number {
  let newest = 0;
  for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
    try {
      newest = Math.max(newest, fs.statSync(path.join(dir, e.name)).mtimeMs);
    } catch {
      // gone between listing and stat: nothing to count
    }
  }
  return newest;
}

/**
 * Every run folder under `logs/`, oldest first. Folders that do not look like
 * `<om>/<date>/<time>` are not runs and are never listed, so prune cannot reach them.
 */
export function listRuns(logs: string, now = Date.now()): StoredRun[] {
  const runs: StoredRun[] = [];
  for (const om of childDirs(logs)) {
    for (const date of childDirs(path.join(logs, om))) {
      const d = DATE_DIR.exec(date);
      if (!d) continue;
      for (const time of childDirs(path.join(logs, om, date))) {
        const t = TIME_DIR.exec(time);
        if (!t) continue;
        const dir = path.join(logs, om, date, time);
        const startedAt = new Date(+d[1]!, +d[2]! - 1, +d[3]!, +t[1]!, +t[2]!, +t[3]!).getTime();
        let live = false;
        if (!fs.existsSync(path.join(dir, "result.json"))) {
          try {
            live = now - lastWrite(dir) < LIVE_WINDOW_MS;
          } catch {
            live = false;
          }
        }
        runs.push({ om, dir, startedAt, live });
      }
    }
  }
  // folder names sort chronologically within a day; across oms, the parsed time decides
  return runs.sort((a, b) => a.startedAt - b.startedAt || a.dir.localeCompare(b.dir));
}

/** Which runs the options select, before any are spared for being live or protected. */
export function selectRuns(runs: readonly StoredRun[], opts: PruneOptions): StoredRun[] {
  const now = opts.now ?? Date.now();
  const byAge = !opts.all && (opts.olderThanMs !== undefined || !opts.keepLatest);
  const cutoff = now - (opts.olderThanMs ?? WEEK_MS);
  let chosen = byAge ? runs.filter((r) => r.startedAt < cutoff) : [...runs];
  if (opts.keepLatest) {
    const newest = new Map<string, StoredRun>();
    for (const r of runs) {
      const seen = newest.get(r.om);
      if (
        !seen ||
        r.startedAt > seen.startedAt ||
        (r.startedAt === seen.startedAt && r.dir > seen.dir)
      )
        newest.set(r.om, r);
    }
    const spared = new Set(newest.values());
    chosen = chosen.filter((r) => !spared.has(r));
  }
  return chosen;
}

/** Bytes a folder holds, all the way down. */
export function folderBytes(dir: string): number {
  let total = 0;
  for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
    const p = path.join(dir, e.name);
    try {
      total += e.isDirectory() ? folderBytes(p) : fs.statSync(p).size;
    } catch {
      // vanished mid-walk
    }
  }
  return total;
}

/** Remove a folder if nothing is left in it. */
function dropIfEmpty(dir: string): void {
  try {
    if (fs.readdirSync(dir).length === 0) fs.rmdirSync(dir);
  } catch {
    // not empty after all, or already gone
  }
}

/**
 * Delete old run folders under `<root>/logs`, then the date and om folders that leaves empty.
 *
 * A run that looks live (no `result.json`, written to recently) is never removed, nor is one the
 * caller protects: deleting a folder a run is still writing to would leave it writing into
 * nothing, and on Windows the delete fails half way through anyway.
 */
export function pruneRuns(root: string, opts: PruneOptions = {}): PruneResult {
  const logs = path.resolve(root, "logs");
  const now = opts.now ?? Date.now();
  const all = listRuns(logs, now);
  const protect = new Set((opts.protect ?? []).map((p) => path.resolve(p)));
  const removed: { om: string; dir: string; bytes: number }[] = [];
  const skipped: { dir: string; reason: string }[] = [];
  for (const run of selectRuns(all, { ...opts, now })) {
    if (protect.has(run.dir)) {
      skipped.push({ dir: run.dir, reason: "running" });
      continue;
    }
    if (run.live) {
      skipped.push({ dir: run.dir, reason: "may still be running (no result.json yet)" });
      continue;
    }
    const bytes = folderBytes(run.dir);
    if (!opts.dryRun) {
      try {
        fs.rmSync(run.dir, { recursive: true, force: true, maxRetries: 2 });
      } catch (e) {
        skipped.push({ dir: run.dir, reason: e instanceof Error ? e.message : String(e) });
        continue;
      }
      dropIfEmpty(path.dirname(run.dir));
      dropIfEmpty(path.dirname(path.dirname(run.dir)));
    }
    removed.push({ om: run.om, dir: run.dir, bytes });
  }
  return {
    logs,
    removed,
    skipped,
    kept: all.length - removed.length,
    bytes: removed.reduce((n, r) => n + r.bytes, 0),
    dryRun: Boolean(opts.dryRun),
  };
}

/**
 * Read an age like `7d`, `12h`, `2w` or `30m` (a bare number is days). Undefined when it is not one.
 */
export function parseAge(text: string): number | undefined {
  const m = /^\s*(\d+(?:\.\d+)?)\s*(m|min|h|d|w)?\s*$/i.exec(text);
  if (!m) return undefined;
  const unit = (m[2] ?? "d").toLowerCase();
  const ms = { m: 60e3, min: 60e3, h: 3600e3, d: 86400e3, w: 7 * 86400e3 }[unit]!;
  return Number(m[1]) * ms;
}

/** `1.2 MB`, `340 KB`, `12 B`. */
export function formatBytes(n: number): string {
  if (n < 1024) return `${n} B`;
  const units = ["KB", "MB", "GB", "TB"];
  let v = n / 1024;
  let i = 0;
  while (v >= 1024 && i < units.length - 1) {
    v /= 1024;
    i += 1;
  }
  return `${v < 10 ? v.toFixed(1) : Math.round(v)} ${units[i]}`;
}

/** One line on what a prune did, or would do. */
export function describePrune(r: PruneResult): string {
  const n = r.removed.length;
  const runs = `${n} run${n === 1 ? "" : "s"}`;
  const head =
    n === 0
      ? "nothing to prune"
      : `${r.dryRun ? "would remove" : "removed"} ${runs} (${formatBytes(r.bytes)})`;
  const tail = [`${r.kept} kept`, r.skipped.length ? `${r.skipped.length} skipped` : ""]
    .filter(Boolean)
    .join(", ");
  return `${head} · ${tail}`;
}
