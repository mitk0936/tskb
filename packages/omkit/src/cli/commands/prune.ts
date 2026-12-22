import path from "node:path";
import {
  describePrune,
  formatBytes,
  parseAge,
  pruneRuns,
  type PruneResult,
} from "../../output/folder/prune.ts";

export interface PruneFlags {
  readonly olderThan?: string;
  readonly all: boolean;
  readonly keepLatest: boolean;
  readonly dryRun: boolean;
  readonly json: boolean;
}

/**
 * The `prune` command: delete old run folders from `<root>/logs`. With no flags it removes
 * runs older than a week. Returns the exit code: 1 only for a flag it cannot read.
 */
export function pruneCommand(root: string, flags: PruneFlags): number {
  let olderThanMs: number | undefined;
  if (flags.olderThan !== undefined) {
    olderThanMs = parseAge(flags.olderThan);
    if (olderThanMs === undefined) {
      console.error(`--older-than takes an age like 7d, 12h, 2w or 30m, not "${flags.olderThan}"`);
      return 1;
    }
  }
  const result = pruneRuns(root, {
    ...(olderThanMs === undefined ? {} : { olderThanMs }),
    all: flags.all,
    keepLatest: flags.keepLatest,
    dryRun: flags.dryRun,
  });
  console.log(flags.json ? JSON.stringify(result, null, 2) : formatPrune(result));
  return 0;
}

/** The plain-text report: each removed run, anything skipped and why, then the one-line sum. */
export function formatPrune(r: PruneResult): string {
  const rel = (dir: string): string => path.relative(r.logs, dir).split(path.sep).join("/");
  const lines = r.removed.map(
    (x) => `  ${r.dryRun ? "-" : "✓"} ${rel(x.dir)}  ${formatBytes(x.bytes)}`
  );
  for (const s of r.skipped) lines.push(`  ⊘ ${rel(s.dir)}  ${s.reason}`);
  lines.push(`${describePrune(r)}  (${r.logs})`);
  return lines.join("\n");
}
