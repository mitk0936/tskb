import fs from "node:fs";
import { appendFile, mkdir, mkdtemp, rename, rm, writeFile } from "node:fs/promises";
import { syncBuiltinESMExports } from "node:module";
import os from "node:os";
import path from "node:path";
import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";
import { om } from "../../../src/index.ts";
import { watchDir } from "../../../src/actions/watch-dir.ts";
import { ExecutionTree } from "../../../src/core/ExecutionTree.ts";

const realWatch = fs.watch;
const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));
const wipe = (folder: string) => rm(folder, { recursive: true, maxRetries: 5 });

let dir: string;
/** The folder watched, `<dir>/pkg/dist`, so that the one above it can go away too. */
let dist: string;
let seen: string[];

beforeEach(async () => {
  dir = await mkdtemp(path.join(os.tmpdir(), "omkit-watch-dir-test-"));
  dist = path.join(dir, "pkg", "dist");
  seen = [];
});

afterEach(async () => {
  fs.watch = realWatch;
  syncBuiltinESMExports();
  ExecutionTree.reset();
  process.exitCode = 0;
  await rm(dir, { recursive: true, force: true, maxRetries: 5 });
});

/** Create `dist` with one file in it. */
async function build(name: string): Promise<void> {
  await mkdir(dist, { recursive: true });
  await writeFile(path.join(dist, name), "1");
}

/**
 * Run watchDir over a `dist` holding `old.js`, and `during` while it watches. Every event is noted
 * in `seen` as `create new.js`; what only comes once the watch is stopped is not. Throws what
 * `during` threw, which the run would only record.
 */
async function watching(during: () => Promise<void>): Promise<void> {
  let failure: unknown;
  await build("old.js");
  await om("watch-dir").run(async ({ cancel }) => {
    const watch = watchDir(dist);
    let live = true;
    for (const event of ["create", "update", "delete", "ready", "removed"] as const) {
      watch.on(event, (entry) => {
        if (live) seen.push(`${event} ${path.basename(entry)}`);
      });
    }
    try {
      await until("ready dist");
      await sleep(100); // its first look at the files is done
      await during();
    } catch (error) {
      failure = error;
    }
    live = false;
    cancel();
  });
  if (failure) throw failure;
}

const until = (what: string) => vi.waitFor(() => expect(seen).toContain(what), 5_000);

describe("watchDir", () => {
  test("reports each file made, changed and deleted, but not those already there", async () => {
    await watching(async () => {
      await writeFile(path.join(dist, "new.js"), "1");
      await until("create new.js");
      await sleep(50); // so that the change gets a time of its own
      await appendFile(path.join(dist, "new.js"), "2");
      await until("update new.js");
      await rm(path.join(dist, "new.js"));
      await until("delete new.js");
    });
    expect(seen.filter((s) => !s.startsWith("update"))).toEqual([
      "ready dist",
      "create new.js",
      "delete new.js",
    ]);
  });

  test("a folder that went away is reported while it is still away", async () => {
    await watching(async () => {
      await wipe(dist);
      await until("removed dist");
      await until("delete old.js");
      expect(seen.filter((s) => s === "ready dist")).toHaveLength(1);
      await build("new.js");
      await until("create new.js");
    });
    expect(seen.filter((s) => s === "ready dist")).toHaveLength(2);
  });

  const goneAndBack: [string, () => Promise<void>][] = [
    ["wiped", () => wipe(dist)],
    ["renamed", () => rename(dist, `${dist}.old`)],
    ["wiped with the folder above it", () => wipe(path.dirname(dist))],
  ];
  // Windows refuses to rename a folder while one inside it is watched.
  if (process.platform !== "win32") {
    const above = (): string => path.dirname(dist);
    goneAndBack.push(["renamed with the folder above it", () => rename(above(), `${above()}.old`)]);
  }
  test.each(goneAndBack)(
    "a folder %s and made again at once is followed",
    async (_how, takeAway) => {
      await watching(async () => {
        await takeAway();
        await build("new.js");
        await until("create new.js");
        expect(seen).toContain("delete old.js");
        expect(seen.slice(1)).toContain("removed dist");
        expect(seen.slice(1)).toContain("ready dist");
        await sleep(200);
        await writeFile(path.join(dist, "later.js"), "1"); // seen only by watching the new folder
        await until("create later.js");
      });
    }
  );

  test("an entry named like the folder is not taken for the folder going away", async () => {
    await watching(async () => {
      await mkdir(path.join(dist, "dist"));
      await sleep(200);
      await rm(path.join(dist, "dist"), { recursive: true });
      await writeFile(path.join(dist, "new.js"), "1");
      await until("create new.js");
    });
    expect(seen).toEqual(["ready dist", "create new.js"]);
  });

  test("is not flooded with events by a deleted folder", async () => {
    let events = 0;
    fs.watch = ((folder: string, options: object, listener: (...args: unknown[]) => void) =>
      realWatch(folder, options, (...args) => {
        if (folder.startsWith(dir)) events++; // not what others do in the folders above
        listener(...args);
      })) as unknown as typeof fs.watch;
    syncBuiltinESMExports();
    await watching(async () => {
      await wipe(path.dirname(dist));
      await sleep(300); // Windows repeats the same event for as long as a dead folder is watched
    });
    expect(events).toBeLessThan(50);
  });
});
