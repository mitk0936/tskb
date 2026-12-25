import fs, { type FSWatcher } from "node:fs";
import { mkdir, mkdtemp, rm, writeFile } from "node:fs/promises";
import { syncBuiltinESMExports } from "node:module";
import os from "node:os";
import path from "node:path";
import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";
import { watchFolder } from "../../../../src/system/fs/watchFolder.ts";

const realWatch = fs.watch;
let dir: string;
let folder: string;
let seen: string[];
let opened: FSWatcher[];
let stop: AbortController;

beforeEach(async () => {
  dir = await mkdtemp(path.join(os.tmpdir(), "omkit-watch-folder-"));
  folder = path.join(dir, "folder");
  seen = [];
  opened = [];
  stop = new AbortController();
  // Real watchers, kept so a test can make one fail as the system would.
  fs.watch = ((...args: Parameters<typeof fs.watch>) => {
    const watcher = realWatch(...args);
    opened.push(watcher);
    return watcher;
  }) as typeof fs.watch;
  syncBuiltinESMExports();
});

afterEach(async () => {
  stop.abort();
  fs.watch = realWatch;
  syncBuiltinESMExports();
  await rm(dir, { recursive: true, force: true, maxRetries: 5 });
});

const start = (): Promise<void> =>
  watchFolder(folder, (_event, filename) => void seen.push(String(filename)), {
    signal: stop.signal,
    onMissing: () => void seen.push("(missing)"),
    onWatching: () => void seen.push("(watching)"),
  });

const until = (what: string) => vi.waitFor(() => expect(seen).toContain(what), 5_000);

describe("watchFolder", () => {
  test("says when it watches, and ends when the signal aborts", async () => {
    await mkdir(folder);
    const watching = start();
    expect(seen).toEqual(["(watching)"]); // at once: nothing that follows the call is missed
    await writeFile(path.join(folder, "a"), "x");
    await until("a");
    stop.abort();
    await expect(watching).resolves.toBeUndefined();
  });

  test("ends when the signal aborts while the folder is still missing", async () => {
    const watching = start();
    await until("(missing)");
    stop.abort();
    await expect(watching).resolves.toBeUndefined();
    expect(seen).toEqual(["(missing)"]);
  });

  test("a watcher that fails over a deleted folder is no failure: the folder is waited for", async () => {
    await mkdir(folder);
    const watching = start();
    await rm(folder, { recursive: true, maxRetries: 5 });
    opened[0]!.emit("error", new Error("EPERM")); // what older Node versions do on Windows
    await until("(missing)");
    await mkdir(folder);
    await vi.waitFor(() => expect(seen.at(-1)).toBe("(watching)"), 5_000);
    stop.abort();
    await expect(watching).resolves.toBeUndefined();
  });

  test("nor is one that fails over a folder deleted and already created again", async () => {
    await mkdir(folder);
    const watching = start();
    await new Promise((resolve) => setTimeout(resolve, 100)); // it knows the folder by now
    await rm(folder, { recursive: true, maxRetries: 5 });
    await mkdir(folder);
    opened[0]!.emit("error", new Error("EPERM"));
    await vi.waitFor(() => expect(opened).toHaveLength(2), 5_000);
    stop.abort();
    await expect(watching).resolves.toBeUndefined();
  });

  test("a watcher that fails while the folder is there fails the watch", async () => {
    await mkdir(folder);
    const watching = start();
    opened[0]!.emit("error", new Error("the disk is gone"));
    await expect(watching).rejects.toThrow("the disk is gone");
  });
});
