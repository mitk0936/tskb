import { afterEach, describe, expect, test, vi } from "vitest";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { om } from "../../../../src/index.ts";
import { ExecutionTree } from "../../../../src/core/ExecutionTree.ts";
import { withEnv } from "./helpers.ts";

let restore: (() => void) | undefined;
const temps: string[] = [];

afterEach(() => {
  restore?.();
  restore = undefined;
  vi.restoreAllMocks();
  ExecutionTree.reset();
  process.exitCode = 0;
  for (const dir of temps.splice(0))
    fs.rmSync(dir, { recursive: true, force: true, maxRetries: 3 });
});

function root(config?: string): string {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "omkit-config-fail-"));
  temps.push(dir);
  if (config !== undefined) fs.writeFileSync(path.join(dir, "omkit.config.mjs"), config);
  return dir;
}

describe("a config file that fails", () => {
  test("stops the run before its body, with a message and no run folder", async () => {
    const dir = root("export default { nope: 1 };\n");
    restore = withEnv({ OMKIT_ROOT: dir });
    const written: string[] = [];
    vi.spyOn(process.stderr, "write").mockImplementation((chunk: unknown) => {
      written.push(String(chunk));
      return true;
    });
    let ran = false;
    await om("config-fails").run(async () => {
      ran = true;
    });
    expect(ran).toBe(false);
    expect(process.exitCode).toBe(1);
    expect(written.some((w) => w.startsWith("omkit: omkit.config: "))).toBe(true);
    expect(written.join("")).toContain('unknown key "nope"');
    expect(fs.existsSync(path.join(dir, "logs"))).toBe(false);
  });

  test("a second run started while the first loads its config is refused", async () => {
    restore = withEnv({ OMKIT_ROOT: root() });
    const first = om("first").run(async () => {});
    expect(() => om("second").run(async () => {})).toThrow(
      "an om() run is already active in this process"
    );
    await first;
  });
});

describe("OMKIT_REDACT", () => {
  test("a value that isn't a setting stops the run before its body, naming the value", async () => {
    const dir = root();
    restore = withEnv({ OMKIT_ROOT: dir, OMKIT_REDACT: "on" });
    const written: string[] = [];
    vi.spyOn(process.stderr, "write").mockImplementation((chunk: unknown) => {
      written.push(String(chunk));
      return true;
    });
    let ran = false;
    await om("redact-env-typo").run(async () => {
      ran = true;
    });
    expect(ran).toBe(false);
    expect(process.exitCode).toBe(1);
    expect(written.join("")).toContain('OMKIT_REDACT: "on" is not a setting');
    expect(fs.existsSync(path.join(dir, "logs"))).toBe(false);
  });

  test("STRICT in capitals turns strict mode on", async () => {
    const dir = root();
    restore = withEnv({ OMKIT_ROOT: dir, OMKIT_REDACT: "STRICT" });
    await om("redact-env-caps").run(async () => {
      console.log(["gh", "p_", "c4".repeat(18)].join("")); // a GitHub token's shape, built here
    });
    const result = JSON.parse(
      fs.readFileSync(path.join(ExecutionTree.last!.folder.path(), "result.json"), "utf8")
    ) as { ok: boolean };
    expect(result.ok).toBe(false);
  });
});
