import { afterEach, describe, expect, test } from "vitest";
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { action, om } from "../../../../src/index.ts";
import { commandName } from "../../../../src/actions/command.ts";
import { ExecutionTree } from "../../../../src/core/ExecutionTree.ts";

afterEach(() => {
  ExecutionTree.reset();
  process.exitCode = 0;
});

/** The first action of the last run, as `result.json` has it. */
const recorded = (): { cached?: boolean } =>
  JSON.parse(readFileSync(path.join(ExecutionTree.last!.folder.path(), "result.json"), "utf8")).root
    .children[0];

describe("call-to-run model", () => {
  test("calling an action launches it and returns the live activity", async () => {
    let got: number | undefined;
    await om("call-to-run").run(async () => {
      got = await action("add").run(async (_c, a: number, b: number) => a + b)(2, 3).result;
    });
    expect(got).toBe(5);
  });

  test("a tag chained on the returned handle (before the first await) is applied", async () => {
    await om("call-to-run").run(async () => {
      const h = action("probe").run(async () => 1)();
      h.tag("chained"); // cross-statement, still before the commit microtask
      await h.result;
    });
    const node = ExecutionTree.last!.root.children.find((c) => c.name === "probe");
    expect(node?.tags).toContain("chained");
  });

  test("withCache after the first await throws (the config window has closed)", async () => {
    await om("call-to-run").run(async () => {
      const h = action("x").run(async () => 1)();
      await Promise.resolve(); // the commit microtask runs here — the body has started
      expect(() => h.withCache(process.cwd())).toThrow(/already launched/);
      await h.result;
    });
    expect(process.exitCode).toBe(0);
  });

  test("withCache with no paths throws (it would skip forever)", async () => {
    await om("call-to-run").run(async () => {
      const h = action("x").run(async () => 1)();
      expect(() => h.withCache()).toThrow(/at least one input path/);
      await h.result;
    });
  });
});

describe("withCache on the handle", () => {
  test("an unchanged input skips the body on the next run (resolves undefined)", async () => {
    const dir = mkdtempSync(path.join(tmpdir(), "omkit-cache-"));
    writeFileSync(path.join(dir, "in.txt"), "hello");
    let runs = 0;
    const build = action("build").run(async () => {
      runs++;
      return "built";
    });

    // First run: cache miss → body runs and records the fingerprint.
    let r1: unknown;
    await om("call-to-run").run(async () => {
      r1 = await build().withCache(dir).result;
    });
    expect(runs).toBe(1);
    expect(r1).toBe("built");
    expect(recorded().cached).toBeUndefined();

    // Second run: inputs unchanged → cache hit → body skipped, resolves undefined.
    let r2: unknown;
    await om("call-to-run").run(async () => {
      r2 = await build().withCache(dir).result;
    });
    expect(runs).toBe(1); // not re-run
    expect(r2).toBeUndefined(); // cache hit → resolves undefined
    // the record says the body was skipped, so the report doesn't tell it as work done
    expect(recorded().cached).toBe(true);

    rmSync(dir, { recursive: true, force: true });
  });

  test("withCache applied cross-statement (still pre-body) gates the run", async () => {
    const dir = mkdtempSync(path.join(tmpdir(), "omkit-cache-"));
    writeFileSync(path.join(dir, "in.txt"), "hi");
    let runs = 0;
    const build = action("build").run(async () => {
      runs++;
    });
    // Prime the cache.
    await om("call-to-run").run(async () => {
      await build().withCache(dir).result;
    });
    expect(runs).toBe(1);
    // Cross-statement config, before the first await: the gate still applies.
    await om("call-to-run").run(async () => {
      const h = build();
      h.withCache(dir);
      await h.result;
    });
    expect(runs).toBe(1); // still cached → skipped

    rmSync(dir, { recursive: true, force: true });
  });
});

describe("commandName", () => {
  test("derives the action name from the command string (shell form)", () => {
    expect(commandName("npm run dev")).toBe("npm run dev");
  });

  test("derives the action name from file + args (direct-exec form)", () => {
    expect(commandName("node", { args: ["script.js", "--flag"] })).toBe("node script.js --flag");
  });
});
