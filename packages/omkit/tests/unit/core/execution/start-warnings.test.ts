import fs from "node:fs";
import path from "node:path";
import { AsyncLocalStorage } from "node:async_hooks";
import { afterEach, describe, expect, test } from "vitest";
import { action, om } from "../../../../src/index.ts";
import { ExecutionTree } from "../../../../src/core/ExecutionTree.ts";
import type { RunView } from "../../../../src/output/writers/views.ts";

afterEach(() => {
  ExecutionTree.reset();
  process.exitCode = 0;
});

const tick = (ms = 10) => new Promise<void>((r) => setTimeout(r, ms));

/** Runs `fn` as something made before the run would, such as a shared queue: with no caller. */
const fromBeforeTheRun = AsyncLocalStorage.snapshot();

const lastFile = (name: string): string =>
  fs.readFileSync(path.join(ExecutionTree.last!.folder.path(), name), "utf8");
const readResult = (): RunView => JSON.parse(lastFile("result.json")) as RunView;
/** The lines the report's Errors tab lists under Warnings. */
const reportWarnings = (): string[] => {
  const page = lastFile("report.html");
  const data = /<script id="omkit-data" type="application\/json">([\s\S]*?)<\/script>/.exec(page)!;
  return (JSON.parse(data[1]!) as { warnings: string[] }).warnings;
};

const build = action("build").run(async () => {});
// Emits `change` once, after whoever launched it had time to return.
const watcher = action("watcher")
  .emits<{ change: void }>()
  .run(async (ctx) => {
    await tick(20);
    ctx.emit("change");
    await tick(20);
  });
// Starts `build` without waiting for the work that starts it: the missing `await`.
const deploy = action("deploy").run(async () => {
  void tick().then(() => build());
});

describe("an action started after its caller finished", () => {
  test("is warned of in result.json, with the line that started it, and does not fail the run", async () => {
    await om("start-warnings").run(async () => {
      await deploy().result;
      await tick(30);
    });
    const { ok, warnings } = readResult();
    expect(ok).toBe(true);
    expect(process.exitCode).not.toBe(1);
    expect(warnings).toEqual([
      {
        action: expect.stringMatching(/^main\/deploy_\w+\/build_\w+$/),
        warning: expect.stringMatching(/"build" was started after .*"deploy", had finished/),
        site: expect.stringMatching(/start-warnings\.test\.ts:\d+$/),
      },
    ]);
  });

  test("is listed in the report's warnings with its place in the project", async () => {
    await om("start-warnings").run(async () => {
      await deploy().result;
      await tick(30);
    });
    expect(reportWarnings()).toEqual([
      expect.stringMatching(
        /^"build" was started after .*\(\S*[\w-]+\/start-warnings\.test\.ts:\d+\)$/
      ),
    ]);
  });

  test("is one warning with a count when the same line does it again, logged once", async () => {
    await om("start-warnings").run(async () => {
      await deploy().result;
      await deploy().result;
      await deploy().result;
      await tick(30);
    });
    const { warnings } = readResult();
    expect(warnings).toHaveLength(1);
    expect(warnings![0]!.count).toBe(3);
    expect(reportWarnings()[0]).toMatch(/, 3 times\)$/);
    const logged = ExecutionTree.last!.store.entries().filter((e) => e.source === "warning");
    expect(logged.map((e) => e.path)).toEqual([expect.stringMatching(/^main\/deploy_\w+$/)]);
  });

  test("is warned of when its caller was itself started by an on(...) handler", async () => {
    await om("start-warnings").run(async () => {
      const w = watcher();
      w.on("change", () => void deploy());
      await w.result;
      await tick(30);
    });
    expect(readResult().warnings).toHaveLength(1);
  });
});

describe("an action started with no caller", () => {
  test("is warned of, and listed under main", async () => {
    await om("start-warnings").run(async () => {
      await action("deploy").run(async () => {
        await fromBeforeTheRun(() => build()).result;
      })().result;
    });
    expect(readResult().ok).toBe(true);
    expect(readResult().warnings).toEqual([
      {
        action: expect.stringMatching(/^main\/build_\w+$/),
        warning: expect.stringMatching(/can't tell which step started "build"/),
        site: expect.stringMatching(/start-warnings\.test\.ts:\d+$/),
      },
    ]);
  });
});

describe("starts that are not warned of", () => {
  test("from an om body that returned while its watcher keeps the run alive", async () => {
    await om("start-warnings").run(() => {
      watcher().on("change", () => void build());
      void tick().then(() => build());
    });
    const result = readResult();
    expect(result.root.children.map((c) => c.name)).toEqual(["watcher", "build", "build"]);
    expect(result).not.toHaveProperty("warnings");
    expect(reportWarnings()).toEqual([]);
  });

  test("from the on(...) handler of an action that finished: it was meant to run later", async () => {
    const serve = action("serve").run(async () => {
      watcher().on("change", async () => {
        await tick(5);
        build();
      });
    });
    await om("start-warnings").run(async () => {
      await serve().result;
      await tick(60);
    });
    const [served] = readResult().root.children;
    expect(served!.children.map((c) => c.name)).toEqual(["watcher", "build"]);
    expect(readResult()).not.toHaveProperty("warnings");
  });

  test("from what is left of an action that failed: its steps were cut short, not forgotten", async () => {
    const both = action("both").run(async () => {
      await Promise.all([
        Promise.reject(new Error("boom")),
        tick().then(() => void build().result.catch(() => {})),
      ]);
    });
    await om("start-warnings").run(async () => {
      await both().result.catch(() => {});
      await tick(30);
    });
    const [failed] = readResult().root.children;
    expect(failed!.children.map((c) => c.name)).toEqual(["build"]);
    expect(readResult()).not.toHaveProperty("warnings");
  });
});
