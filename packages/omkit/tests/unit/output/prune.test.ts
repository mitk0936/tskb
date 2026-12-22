import { afterEach, beforeEach, describe, expect, test } from "vitest";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import {
  describePrune,
  formatBytes,
  listRuns,
  parseAge,
  pruneRuns,
  selectRuns,
  WEEK_MS,
} from "../../../src/output/folder/prune.ts";
import { parseCli } from "../../../src/cli/index.ts";
import { formatPrune, pruneCommand } from "../../../src/cli/commands/prune.ts";

const DAY = 24 * 60 * 60 * 1000;
/** The clock every test reads: noon on a fixed day, local time like the folder names. */
const NOW = new Date(2026, 11, 22, 12, 0, 0).getTime();

let root: string;
let logs: string;

beforeEach(() => {
  root = fs.mkdtempSync(path.join(os.tmpdir(), "omkit-prune-"));
  logs = path.join(root, "logs");
});
afterEach(() => fs.rmSync(root, { recursive: true, force: true }));

const pad = (n: number): string => String(n).padStart(2, "0");

/** A run folder `daysAgo` days before NOW, settled unless told otherwise. */
function run(
  om: string,
  daysAgo: number,
  opts: { settled?: boolean; suffix?: string } = {}
): string {
  const at = new Date(NOW - daysAgo * DAY);
  const date = `${at.getFullYear()}-${pad(at.getMonth() + 1)}-${pad(at.getDate())}`;
  const time = `${pad(at.getHours())}-${pad(at.getMinutes())}-${pad(at.getSeconds())}${opts.suffix ?? ""}`;
  const dir = path.join(logs, om, date, time);
  fs.mkdirSync(dir, { recursive: true });
  fs.writeFileSync(path.join(dir, "main.log"), "x".repeat(100));
  if (opts.settled !== false) fs.writeFileSync(path.join(dir, "result.json"), "{}");
  // last written when it started, on the test's clock rather than the real one
  for (const f of fs.readdirSync(dir)) fs.utimesSync(path.join(dir, f), at, at);
  return dir;
}

describe("listRuns", () => {
  test("finds only <om>/<date>/<time> folders, oldest first", () => {
    run("a-1", 3);
    run("b-2", 10);
    run("a-1", 3, { suffix: "-02" }); // a same-second collision is still a run
    fs.mkdirSync(path.join(logs, "a-1", "notes"), { recursive: true });
    fs.mkdirSync(path.join(logs, "a-1", "2026-12-01", "scratch"), { recursive: true });
    const runs = listRuns(logs, NOW);
    expect(runs.map((r) => r.om)).toEqual(["b-2", "a-1", "a-1"]);
    expect(runs[0]!.startedAt).toBe(NOW - 10 * DAY);
  });

  test("an unsettled run counts as live only while it is being written to", () => {
    const fresh = run("a-1", 0, { settled: false });
    const dead = run("a-1", 9, { settled: false });
    const byDir = new Map(listRuns(logs, NOW).map((r) => [r.dir, r.live]));
    expect(byDir.get(fresh)).toBe(true);
    expect(byDir.get(dead)).toBe(false);
  });

  test("no logs folder is no runs", () => {
    expect(listRuns(logs, NOW)).toEqual([]);
  });
});

describe("selectRuns", () => {
  beforeEach(() => {
    run("a-1", 30);
    run("a-1", 10);
    run("a-1", 1);
    run("b-2", 20);
  });
  const pick = (opts: Parameters<typeof selectRuns>[1]) =>
    selectRuns(listRuns(logs, NOW), { now: NOW, ...opts });

  test("with no options: older than a week", () => {
    expect(pick({}).map((r) => (NOW - r.startedAt) / DAY)).toEqual([30, 20, 10]);
  });

  test("olderThan sets the age", () => {
    expect(pick({ olderThanMs: 15 * DAY }).map((r) => (NOW - r.startedAt) / DAY)).toEqual([30, 20]);
  });

  test("all takes everything", () => {
    expect(pick({ all: true })).toHaveLength(4);
  });

  test("keepLatest alone keeps just each om's newest", () => {
    expect(pick({ keepLatest: true }).map((r) => (NOW - r.startedAt) / DAY)).toEqual([30, 10]);
  });

  test("keepLatest guards an old om's only run from an age cut", () => {
    // b-2's one run is 20 days old: past the cut, but its newest
    expect(pick({ olderThanMs: WEEK_MS, keepLatest: true }).map((r) => r.om)).toEqual([
      "a-1",
      "a-1",
    ]);
  });

  test("all with keepLatest is the same as keepLatest", () => {
    expect(pick({ all: true, keepLatest: true })).toEqual(pick({ keepLatest: true }));
  });
});

describe("pruneRuns", () => {
  test("removes the chosen runs and the folders they leave empty", () => {
    const oldRun = run("a-1", 30);
    run("a-1", 1);
    const gone = run("b-2", 20);
    const r = pruneRuns(root, { now: NOW });
    expect(r.removed.map((x) => x.dir).sort()).toEqual([oldRun, gone].sort());
    expect(r.bytes).toBe(2 * 102);
    expect(r.kept).toBe(1);
    expect(fs.existsSync(oldRun)).toBe(false);
    expect(fs.existsSync(path.dirname(oldRun))).toBe(false); // its date folder emptied
    expect(fs.existsSync(path.join(logs, "a-1"))).toBe(true); // a-1 still has a run
    expect(fs.existsSync(path.join(logs, "b-2"))).toBe(false); // b-2 has none left
  });

  test("a dry run deletes nothing", () => {
    const dir = run("a-1", 30);
    const r = pruneRuns(root, { now: NOW, dryRun: true });
    expect(r.removed).toHaveLength(1);
    expect(r.dryRun).toBe(true);
    expect(fs.existsSync(dir)).toBe(true);
  });

  test("never removes a live or protected run, even with all", () => {
    const live = run("a-1", 0, { settled: false });
    const mine = run("b-2", 0);
    const other = run("c-3", 0);
    const r = pruneRuns(root, { now: NOW, all: true, protect: [mine] });
    expect(r.removed.map((x) => x.dir)).toEqual([other]);
    expect(r.skipped.map((s) => s.dir).sort()).toEqual([live, mine].sort());
    expect(fs.existsSync(live) && fs.existsSync(mine)).toBe(true);
  });

  test("leaves anything under logs/ that is not a run", () => {
    run("a-1", 30);
    const stray = path.join(logs, "a-1", "keep-me.txt");
    fs.writeFileSync(stray, "mine");
    pruneRuns(root, { now: NOW, all: true });
    expect(fs.existsSync(stray)).toBe(true);
  });
});

describe("helpers", () => {
  test("parseAge reads m, h, d, w and bare days", () => {
    expect(parseAge("30m")).toBe(30 * 60e3);
    expect(parseAge("12h")).toBe(12 * 3600e3);
    expect(parseAge("7d")).toBe(WEEK_MS);
    expect(parseAge("2w")).toBe(2 * WEEK_MS);
    expect(parseAge("3")).toBe(3 * DAY);
    expect(parseAge("soon")).toBeUndefined();
    expect(parseAge("-1d")).toBeUndefined();
  });

  test("formatBytes", () => {
    expect(formatBytes(12)).toBe("12 B");
    expect(formatBytes(1536)).toBe("1.5 KB");
    expect(formatBytes(61 * 1024 * 1024)).toBe("61 MB");
  });

  test("describePrune says what happened in one line", () => {
    const r = { logs, removed: [], skipped: [], kept: 3, bytes: 0, dryRun: false };
    expect(describePrune(r)).toBe("nothing to prune · 3 kept");
    expect(
      describePrune({
        ...r,
        removed: [{ om: "a", dir: "x", bytes: 2048 }],
        bytes: 2048,
        dryRun: true,
      })
    ).toBe("would remove 1 run (2.0 KB) · 3 kept");
  });
});

describe("omkit prune", () => {
  test("parses its flags", () => {
    const p = parseCli(["prune", "--older-than", "2w", "--keep-latest", "--dry-run"]);
    expect(p.command).toBe("prune");
    expect(p).toMatchObject({ olderThan: "2w", keepLatest: true, dryRun: true, all: false });
    expect(parseCli(["prune", "--all"]).all).toBe(true);
  });

  test("refuses an age it cannot read", () => {
    const flags = { olderThan: "later", all: false, keepLatest: false, dryRun: true, json: false };
    const errors: string[] = [];
    const orig = console.error;
    console.error = (m: string) => void errors.push(m);
    try {
      expect(pruneCommand(root, flags)).toBe(1);
    } finally {
      console.error = orig;
    }
    expect(errors[0]).toMatch(/--older-than/);
  });

  test("lists each run it removes, relative to logs/", () => {
    const dir = run("a-1", 30);
    const out = formatPrune(pruneRuns(root, { now: NOW, dryRun: true }));
    expect(out).toContain(`- ${path.relative(logs, dir).split(path.sep).join("/")}`);
    expect(out).toContain("would remove 1 run");
  });
});
