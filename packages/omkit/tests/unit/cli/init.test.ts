import { afterEach, describe, expect, test, vi } from "vitest";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { scaffold } from "../../../src/cli/commands/init.ts";
import { runCheck } from "../../../src/client/check.ts";

const src = path.join(path.dirname(fileURLToPath(import.meta.url)), "../../../src");

let dir: string;
afterEach(() => {
  vi.unstubAllEnvs();
  if (dir) fs.rmSync(dir, { recursive: true, force: true, maxRetries: 3 });
});

describe("scaffold", () => {
  test("creates the config, oms, and actions with runnable samples", () => {
    dir = fs.mkdtempSync(path.join(os.tmpdir(), "omkit-init-"));
    const { created } = scaffold(dir);

    expect(fs.existsSync(path.join(dir, "tsconfig.omkit.json"))).toBe(true);
    expect(fs.existsSync(path.join(dir, "oms/dev.ts"))).toBe(true);
    expect(fs.existsSync(path.join(dir, "actions/hello.ts"))).toBe(true);
    expect(created.length).toBe(3);

    const dev = fs.readFileSync(path.join(dir, "oms/dev.ts"), "utf8");
    expect(dev).toContain('from "omkit"');
    expect(dev).toContain("om(");
  });

  test("roots type imports at the repo root and includes the map and trajectories", () => {
    dir = fs.mkdtempSync(path.join(os.tmpdir(), "omkit-init-"));
    scaffold(dir);
    const config = JSON.parse(fs.readFileSync(path.join(dir, "tsconfig.omkit.json"), "utf8")) as {
      compilerOptions: { paths?: Record<string, string[]> };
      include: string[];
    };
    // `paths`, not `baseUrl`: TypeScript 6 deprecates `baseUrl`; a bare import that is not a
    // repo path still falls back to node_modules
    expect(config.compilerOptions.paths).toEqual({ "*": ["../*"] });
    expect(config.include).toEqual(expect.arrayContaining(["map.ts", "**/*.trajectory.ts"]));
  });

  test("the samples type-check, so a new project's first `omkit check` passes", () => {
    dir = fs.mkdtempSync(path.join(os.tmpdir(), "omkit-init-"));
    vi.stubEnv("OMKIT_CACHE_DIR", path.join(dir, "cache"));
    const project = path.join(dir, "om");
    fs.mkdirSync(project);
    scaffold(project);
    // The scaffolded config, with "omkit" pointed at this package's source: nothing is installed.
    const config = path.join(project, "tsconfig.check.json");
    fs.writeFileSync(
      config,
      JSON.stringify({
        extends: "./tsconfig.omkit.json",
        compilerOptions: {
          paths: {
            omkit: [path.join(src, "index.ts")],
            "omkit/actions": [path.join(src, "actions/index.ts")],
          },
        },
      })
    );
    const found = runCheck(config).map((d) => `${path.basename(d.file)}:${d.line} ${d.message}`);
    expect(found).toEqual([]);
  }, 60_000);

  test("the sample om starts the api folder next to om/", () => {
    dir = fs.mkdtempSync(path.join(os.tmpdir(), "omkit-init-"));
    const project = path.join(dir, "om");
    fs.mkdirSync(project);
    scaffold(project);
    const dev = path.join(project, "oms/dev.ts");
    const cwd = /cwd: "([^"]+)"/.exec(fs.readFileSync(dev, "utf8"))![1]!;
    // omkit starts an om in its own file's folder
    expect(path.resolve(path.dirname(dev), cwd)).toBe(path.join(dir, "api"));
  });

  test("is idempotent — a second run skips existing files", () => {
    dir = fs.mkdtempSync(path.join(os.tmpdir(), "omkit-init-"));
    scaffold(dir);
    const { created, skipped } = scaffold(dir);
    expect(created).toEqual([]);
    expect(skipped.length).toBe(3);
  });
});
