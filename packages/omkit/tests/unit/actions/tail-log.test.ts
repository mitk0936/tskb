import { spawn, type ChildProcess } from "node:child_process";
import fs from "node:fs";
import { appendFile, mkdir, mkdtemp, rename, rm, truncate, writeFile } from "node:fs/promises";
import { syncBuiltinESMExports } from "node:module";
import os from "node:os";
import path from "node:path";
import { afterEach, beforeEach, describe, expect, test } from "vitest";
import { om } from "../../../src/index.ts";
import { tailLog, type TailLogOptions } from "../../../src/actions/tail-log.ts";
import { untilLog } from "../../../src/actions/until-log.ts";
import { ExecutionTree } from "../../../src/core/ExecutionTree.ts";
import type { LogEntry } from "../../../src/foundation/LogEntry.ts";

const heldWriter = path.resolve(import.meta.dirname, "../../fixtures/tail-log/held-writer.mjs");
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
const range = (prefix: string, n: number) => Array.from({ length: n }, (_, i) => `${prefix}-${i}`);

let dir: string;
let file: string;
const children: ChildProcess[] = [];

beforeEach(async () => {
  dir = await mkdtemp(path.join(os.tmpdir(), "omkit-taillog-test-"));
  file = path.join(dir, "app.log");
});

afterEach(async () => {
  for (const child of children.splice(0)) child.kill();
  ExecutionTree.reset();
  process.exitCode = 0;
  await rm(dir, { recursive: true, force: true, maxRetries: 5 });
});

/** The file lines tailLog put in its own log (drops its banner and any `[diag]` lines). */
const tailedLines = (tailId: string): string[] =>
  ExecutionTree.last!.store.entries()
    .filter((e) => e.nodeId === tailId && e.level === "info" && e.source === "console")
    .map((e) => e.message)
    .filter((m) => !m.startsWith("tailing ") && !m.startsWith("[diag]"));

/** Spawn the held-open external writer; resolves once it has written its last line. */
function externalWriter(prefix: string, count: number, intervalMs: number, burst = 1) {
  const child = spawn(
    process.execPath,
    [heldWriter, file, prefix, String(count), String(intervalMs), String(burst)],
    { stdio: ["ignore", "pipe", "inherit"] }
  );
  children.push(child);
  return new Promise<void>((resolve) => child.stdout!.on("data", () => resolve()));
}

/**
 * Run tailLog under an om, drive `write`, and wait (via untilLog) for `last` to reach the run
 * log. Returns what untilLog matched and what tailLog logged, so each is asserted separately.
 */
async function tailUntil(
  opts: TailLogOptions,
  last: string,
  write: () => Promise<void>
): Promise<{ matched?: LogEntry; untilError?: unknown; lines: string[] }> {
  let tailId = "";
  let matched: LogEntry | undefined;
  let untilError: unknown;
  await om("tail-log").run(async ({ cancel }) => {
    const tail = tailLog(file, opts);
    tailId = tail.id;
    await sleep(100); // watcher installed + any fromStart replay done
    const gate = untilLog((e) => e.nodeId === tailId && e.message === last, {
      replay: true,
      timeoutMs: 8_000,
    });
    await write();
    try {
      matched = await gate.result;
    } catch (err) {
      untilError = err;
    }
    await sleep(300); // a late duplicate would land here
    cancel();
  });
  return { matched, untilError, lines: tailedLines(tailId) };
}

describe.each([
  { label: "default debounce", debounce: {} },
  { label: "debounceMs: 0", debounce: { debounceMs: 0 } },
])("tailLog + untilLog ($label)", ({ debounce }) => {
  test("replays existing lines, then delivers lines appended after the initial read", async () => {
    await writeFile(file, "pre-0\npre-1\n");
    const out = await tailUntil({ ...debounce, fromStart: true }, "post-4", async () => {
      for (const line of range("post", 5)) {
        await appendFile(file, `${line}\n`);
        await sleep(30);
      }
    });
    expect(out.untilError).toBeUndefined();
    expect(out.matched?.message).toBe("post-4");
    expect(out.lines).toEqual(["pre-0", "pre-1", ...range("post", 5)]);
  });

  test("starts before the file exists, then follows its creation and appends", async () => {
    const out = await tailUntil(debounce, "late-3", async () => {
      await writeFile(file, "late-0\n");
      for (const line of range("late", 4).slice(1)) {
        await sleep(30);
        await appendFile(file, `${line}\n`);
      }
    });
    expect(out.untilError).toBeUndefined();
    expect(out.lines).toEqual(range("late", 4));
  });

  test("follows a separate process that holds the file open (sustained writes)", async () => {
    await writeFile(file, "pre-0\n");
    const out = await tailUntil({ ...debounce, fromStart: true }, "ext-39", () =>
      externalWriter("ext", 40, 30)
    );
    expect(out.untilError).toBeUndefined();
    expect(out.matched?.message).toBe("ext-39");
    expect(out.lines).toEqual(["pre-0", ...range("ext", 40)]);
  });

  test("follows a separate process writing in bursts", async () => {
    await writeFile(file, "");
    const out = await tailUntil({ ...debounce, fromStart: true }, "burst-99", () =>
      externalWriter("burst", 100, 200, 25)
    );
    expect(out.untilError).toBeUndefined();
    expect(out.lines).toEqual(range("burst", 100));
  });

  test("buffers a partial line until its newline", async () => {
    await writeFile(file, "");
    const out = await tailUntil({ ...debounce, fromStart: true }, "abcdef", async () => {
      await appendFile(file, "abc");
      await sleep(200); // long enough for the partial to be read on its own
      await appendFile(file, "def\nnext");
    });
    expect(out.untilError).toBeUndefined();
    // "next" has no newline: buffered, then flushed exactly once on teardown.
    expect(out.lines).toEqual(["abcdef", "next"]);
  });

  test("restarts from the top after truncation", async () => {
    await writeFile(file, "old-0\nold-1\nold-2\n");
    const out = await tailUntil({ ...debounce, fromStart: true }, "new-0", async () => {
      await sleep(100);
      await truncate(file, 0);
      await appendFile(file, "new-0\n");
    });
    expect(out.untilError).toBeUndefined();
    expect(out.lines).toEqual(["old-0", "old-1", "old-2", "new-0"]);
  });

  test("stops reading and polling once cancelled", async () => {
    await writeFile(file, "before-0\n");
    const out = await tailUntil(
      { ...debounce, fromStart: true, pollMs: 50, diagnostics: true },
      "before-0",
      async () => {}
    );
    expect(out.lines).toEqual(["before-0"]);
    const count = ExecutionTree.last!.store.entries().length;
    await appendFile(file, "after-0\n");
    await sleep(400); // several poll periods: a leaked interval/watcher would read and log
    expect(ExecutionTree.last!.store.entries().length).toBe(count);
  });

  test("follows a rename-and-recreate rotation", async () => {
    await writeFile(file, "gen1-0\ngen1-1\ngen1-2\n");
    const out = await tailUntil({ ...debounce, fromStart: true }, "gen2-1", async () => {
      await sleep(100);
      await rename(file, `${file}.1`);
      await writeFile(file, "gen2-0\n"); // shorter than the consumed offset
      await sleep(100);
      await appendFile(file, "gen2-1\n");
    });
    expect(out.untilError).toBeUndefined();
    expect(out.lines).toEqual(["gen1-0", "gen1-1", "gen1-2", "gen2-0", "gen2-1"]);
  });
});

describe("tailLog when the file is replaced by a longer one", () => {
  const longer = range("a-longer-line", 3);
  const content = longer.map((line) => `${line}\n`).join("");

  test("reads a file deleted and created again from the top", async () => {
    await writeFile(file, "old-0\n");
    const out = await tailUntil({ fromStart: true }, longer[2]!, async () => {
      await rm(file);
      await sleep(300); // long enough for the tail to see that it is gone
      await writeFile(file, content);
    });
    expect(out.untilError).toBeUndefined();
    expect(out.lines).toEqual(["old-0", ...longer]);
  });

  test("reads a file deleted and created again at once from the top", async () => {
    await writeFile(file, "old-0\n");
    const out = await tailUntil({ fromStart: true }, longer[2]!, async () => {
      await rm(file);
      await writeFile(file, content); // on Linux often with the id the old file had
    });
    expect(out.untilError).toBeUndefined();
    expect(out.lines).toEqual(["old-0", ...longer]);
  });

  test("reads a file swapped for another at once from the top", async () => {
    await writeFile(file, "old-0\n");
    const out = await tailUntil({ fromStart: true }, longer[2]!, async () => {
      await writeFile(`${file}.new`, content);
      await rename(`${file}.new`, file); // the path is never missing, nor does the file shrink
    });
    expect(out.untilError).toBeUndefined();
    expect(out.lines).toEqual(["old-0", ...longer]);
  });

  test("keeps the old file's unfinished last line apart from the new file's first", async () => {
    await writeFile(file, "old-0\nunfinished");
    const out = await tailUntil({ fromStart: true }, longer[2]!, async () => {
      await rm(file);
      await sleep(300);
      await writeFile(file, content);
    });
    expect(out.untilError).toBeUndefined();
    expect(out.lines).toEqual(["old-0", "unfinished", ...longer]);
  });
});

describe("tailLog when the folder goes away while it is followed", () => {
  // No polling: only watching the new folder can find these lines.
  const opts: TailLogOptions = { fromStart: true, pollMs: 0 };

  test.each([
    ["deleted", (folder: string) => rm(folder, { recursive: true, maxRetries: 5 })],
    ["renamed", (folder: string) => rename(folder, `${folder}.old`)],
  ])("%s: waits for it, then follows the file in the new one", async (_how, takeAway) => {
    const folder = path.join(dir, "logs");
    file = path.join(folder, "app.log");
    await mkdir(folder);
    await writeFile(file, "old-0\n");
    const out = await tailUntil(opts, "then-0", async () => {
      await takeAway(folder);
      await sleep(600);
      await mkdir(folder);
      await writeFile(file, "a-longer-line-0\n");
      await sleep(600);
      await appendFile(file, "then-0\n");
    });
    expect(out.untilError).toBeUndefined();
    expect(out.lines).toEqual([
      "old-0",
      `waiting for folder ${folder}`,
      "a-longer-line-0",
      "then-0",
    ]);
  });
});

test("tailLog is not flooded with events by a deleted folder", async () => {
  const folder = path.join(dir, "logs");
  file = path.join(folder, "app.log");
  await mkdir(folder);
  let events = 0;
  await om("tail-log").run(async ({ cancel }) => {
    const tail = tailLog(file, { diagnostics: true });
    await sleep(100);
    await rm(folder, { recursive: true, maxRetries: 5 });
    await sleep(300); // Windows repeats the same event for as long as the dead folder is watched
    const lines = ExecutionTree.last?.store ?? ExecutionTree.current!.store;
    events = lines
      .entries()
      .filter((e) => e.nodeId === tail.id && e.message.startsWith("[diag] watch ")).length;
    cancel();
  });
  expect(events).toBeLessThan(20);
});

describe("tailLog when the folder can't be watched", () => {
  test("waits for a missing folder, then reads what was written before it was watched", async () => {
    file = path.join(dir, "not", "yet", "app.log");
    // No polling: only a read of its own, once the folder is there, can find these lines.
    const out = await tailUntil({ pollMs: 0 }, "early-1", async () => {
      await mkdir(path.dirname(file), { recursive: true });
      await writeFile(file, "early-0\nearly-1\n");
    });
    expect(out.untilError).toBeUndefined();
    expect(out.lines).toEqual([`waiting for folder ${path.dirname(file)}`, "early-0", "early-1"]);
  });

  test("goes on following the file once its folder appeared", async () => {
    file = path.join(dir, "later", "app.log");
    const out = await tailUntil({}, "late-3", async () => {
      await mkdir(path.dirname(file));
      await sleep(400);
      for (const line of range("late", 4)) {
        await appendFile(file, `${line}\n`);
        await sleep(30);
      }
    });
    expect(out.untilError).toBeUndefined();
    expect(out.lines.slice(1)).toEqual(range("late", 4));
  });

  test("reads nothing with fromStart: the tail has already failed", async () => {
    await writeFile(file, "pre-0\n");
    const watch = fs.watch;
    fs.watch = (() => {
      throw new Error("no watchers left");
    }) as unknown as typeof fs.watch;
    syncBuiltinESMExports();
    let tailId = "";
    let failure: unknown;
    try {
      await om("tail-log").run(async () => {
        const tail = tailLog(file, { fromStart: true, pollMs: 0 });
        tailId = tail.id;
        failure = await tail.result.catch((err: unknown) => err);
        await sleep(100); // a read already under way would land here
      });
    } finally {
      fs.watch = watch;
      syncBuiltinESMExports();
    }
    expect(String(failure)).toContain("no watchers left");
    expect(tailedLines(tailId)).toEqual([]);
  });
});
