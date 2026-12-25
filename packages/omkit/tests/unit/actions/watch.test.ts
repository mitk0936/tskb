import { appendFile, mkdir, mkdtemp, rename, rm, writeFile } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";
import { om } from "../../../src/index.ts";
import { watch, type FileEvent, type WatchOptions } from "../../../src/actions/watch.ts";
import { ExecutionTree } from "../../../src/core/ExecutionTree.ts";

let dir: string;
let seen: string[];

beforeEach(async () => {
  dir = await mkdtemp(path.join(os.tmpdir(), "omkit-watch-test-"));
  seen = [];
});

afterEach(async () => {
  ExecutionTree.reset();
  process.exitCode = 0;
  await rm(dir, { recursive: true, force: true, maxRetries: 5 });
});

/** Every callback, noted as `create`, or `create (initial)` for the state at startup. */
const noting = (): WatchOptions => {
  const note = (what: string) => (event: FileEvent) =>
    void seen.push(event.isInitial ? `${what} (initial)` : what);
  return {
    onMissing: note("missing"),
    onCreate: note("create"),
    onUpdate: note("update"),
    onDelete: note("delete"),
  };
};

const until = (last: string) => vi.waitFor(() => expect(seen.at(-1)).toBe(last), 5_000);

describe("watch", () => {
  test("reports a file already there, then its update and its removal", async () => {
    const file = path.join(dir, "a.json");
    await writeFile(file, "1");
    await om("watch").run(async ({ cancel }) => {
      watch(file, noting());
      await until("create (initial)");
      await appendFile(file, "2");
      await until("update");
      await rm(file);
      await until("delete");
      cancel();
    });
    expect(process.exitCode).not.toBe(1);
  });

  test("waits for a missing folder, and reports the file that came with it", async () => {
    const folder = path.join(dir, "not", "yet");
    const file = path.join(folder, "a.json");
    await om("watch").run(async ({ cancel }) => {
      const watching = watch(file, noting());
      watching.result.catch(() => {});
      await until("missing (initial)");
      await mkdir(folder, { recursive: true });
      await writeFile(file, "1"); // before the folder is watched: no event will tell of it
      await until("create");
      await appendFile(file, "2");
      await until("update");
      cancel();
    });
    expect(seen.filter((s) => s !== "update")).toEqual(["missing (initial)", "create"]);
    const lines = ExecutionTree.last!.store.entries().map((e) => e.message);
    expect(lines).toContain(`waiting for folder ${folder}`);
  });

  test.each([
    ["deleted", (folder: string) => rm(folder, { recursive: true, maxRetries: 5 })],
    ["renamed", (folder: string) => rename(folder, `${folder}.old`)],
  ])("a folder %s and created again: goes on reporting", async (_how, takeAway) => {
    const folder = path.join(dir, "config");
    const file = path.join(folder, "a.json");
    await mkdir(folder);
    await writeFile(file, "1");
    await om("watch").run(async ({ cancel }) => {
      watch(file, noting());
      await until("create (initial)");
      await takeAway(folder);
      await until("delete");
      await mkdir(folder);
      await writeFile(file, "2");
      await until("create");
      await appendFile(file, "3");
      await until("update");
      cancel();
    });
    expect(seen.filter((s) => s !== "update")).toEqual(["create (initial)", "delete", "create"]);
  });
});
