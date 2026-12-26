import { afterEach, describe, expect, test } from "vitest";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { randomUUID } from "node:crypto";
import { om, action, intent } from "../../../../src/index.ts";
import { ExecutionTree } from "../../../../src/core/ExecutionTree.ts";
import { readable } from "../../../support/read-report.ts";
import type { RunView } from "../../../../src/output/writers/views.ts";
import { filesContaining, githubToken, withEnv } from "./helpers.ts";

let restore: (() => void) | undefined;
const temps: string[] = [];

afterEach(() => {
  restore?.();
  restore = undefined;
  ExecutionTree.reset();
  process.exitCode = 0;
  for (const dir of temps.splice(0)) {
    fs.rmSync(dir, { recursive: true, force: true, maxRetries: 3, retryDelay: 100 });
  }
});

const lastFolder = (): string => ExecutionTree.last!.folder.path();
const readResult = (): RunView =>
  JSON.parse(fs.readFileSync(path.join(lastFolder(), "result.json"), "utf8")) as RunView;

/** A project root holding `omkit.config.mjs` with `body` as its default export. */
function rootWithConfig(body: string): string {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "omkit-redact-root-"));
  temps.push(dir);
  fs.writeFileSync(path.join(dir, "omkit.config.mjs"), `export default ${body};\n`);
  return dir;
}

describe("the run record is redacted", () => {
  test("an env secret is masked in every file and every entry", async () => {
    const v = `env-secret-${randomUUID()}`;
    restore = withEnv({ OMKIT_TEST_REDACT_TOKEN: v });
    await om("redact-env").run(async ({ assert, snapshot, tag }) => {
      console.log(`token is ${v}`);
      const echo = action("echo").run(async (_ctx, t: string) => t);
      await echo(v).result;
      tag(`t-${v}`);
      assert(false, `saw ${v}`);
      await snapshot("s", { v });
      await intent(`login ${v}`, async () => 1);
      return { v };
    });

    expect(filesContaining(lastFolder(), v)).toEqual([]);
    for (const e of ExecutionTree.last!.store.entries()) {
      expect(JSON.stringify(e)).not.toContain(v);
    }
    const run = readResult();
    const placeholder = "‹secret:OMKIT_TEST_REDACT_TOKEN›";
    const echoNode = run.root.children.find((c) => c.name === "echo")!;
    expect(echoNode.args).toEqual([placeholder]);
    expect(echoNode.value).toBe(placeholder);
    expect(run.root.tags).toEqual([`t-${placeholder}`]);
    expect(run.value).toEqual({ v: placeholder });
    expect(run.failures.some((f) => f.error.includes(`saw ${placeholder}`))).toBe(true);
    expect(run.root.children.some((c) => c.name === `login ${placeholder}`)).toBe(true);
  });

  test("a snapshot gets the key-name layer", async () => {
    await om("redact-snapshot").run(async ({ snapshot }) => {
      await snapshot("creds", { user: "ada", password: "pw-123456" });
    });
    const dir = path.join(lastFolder(), "snapshots");
    const [file] = fs.readdirSync(dir);
    const saved = JSON.parse(fs.readFileSync(path.join(dir, file!), "utf8")) as object;
    expect(saved).toEqual({ user: "ada", password: "‹redacted:key›" });
  });

  test("a token format is masked and summarized, and the run stays ok", async () => {
    const tok = githubToken();
    await om("redact-pattern").run(async () => {
      console.log(`using ${tok}`);
    });
    expect(filesContaining(lastFolder(), tok)).toEqual([]);
    const run = readResult();
    expect(run.ok).toBe(true);
    expect(run.redactions.patterns).toBe(1);
    expect(run.redactions.patternHits[0]?.rule).toBe("github-token");
    expect(run.redactions.patternHits[0]?.node).toBe("main");
    expect(run.redactions.files).toEqual({ redacted: [], flagged: [], unscanned: [], outside: [] });
  });

  test("strict mode from the config file fails the run on a token format", async () => {
    restore = withEnv({ OMKIT_ROOT: rootWithConfig("{ redaction: { strict: true } }") });
    await om("redact-strict-config").run(async () => {
      console.log(`using ${githubToken()}`);
    });
    const run = readResult();
    expect(run.ok).toBe(false);
    const failure = run.failures.find((f) => f.action === "redaction");
    expect(failure?.error).toContain("strict: pattern rule github-token matched 1 time(s)");
    expect(process.exitCode).toBe(1);
  });

  test("strict mode from OMKIT_REDACT fails the run on a token format", async () => {
    restore = withEnv({ OMKIT_REDACT: "strict" });
    await om("redact-strict-env").run(async () => {
      console.log(`using ${githubToken()}`);
    });
    expect(readResult().ok).toBe(false);
  });

  test("a plugin from the config file runs, and a failing one fails the run", async () => {
    restore = withEnv({
      OMKIT_ROOT: rootWithConfig(
        `{ plugins: [
          { name: "acme-ids", redact: (t) => t.replace(/ACME-\\d{6}/g, "‹acme-id›") },
          { name: "boom", redact: (t) => { if (t.includes("explode")) throw new Error("no " + t); return t; } },
        ] }`
      ),
    });
    await om("redact-plugins").run(async () => {
      console.log("order ACME-123456");
      console.log("please explode-now");
    });
    const folder = lastFolder();
    expect(filesContaining(folder, "ACME-123456")).toEqual([]);
    expect(filesContaining(folder, "explode-now")).toEqual([]);
    const run = readResult();
    expect(run.redactions.plugins["acme-ids"]).toBe(1);
    expect(run.ok).toBe(false);
    expect(run.failures.some((f) => f.error.includes('redaction plugin "boom" threw'))).toBe(true);
  });

  test("the report masks source excerpts", async () => {
    restore = withEnv({ X_SRC_TOKEN: ["hardcoded-src", "-secret-4d1f"].join("") });
    await om("redact-source").run(async () => {
      const HARDCODED = "hardcoded-src-secret-4d1f";
      console.log(HARDCODED.length);
    });
    const report = readable(path.join(lastFolder(), "report.html")).toString("utf8");
    expect(report).toContain("‹secret:X_SRC_TOKEN›");
    expect(report).not.toContain(["hardcoded-src", "-secret-4d1f"].join(""));
  });

  test("short env values warn by label only", async () => {
    restore = withEnv({ SHORT_TOKEN: "abq" });
    await om("redact-short").run(async () => {});
    const warning = ExecutionTree.last!.store.entries().find((e) => e.source === "redaction");
    expect(warning?.message).toContain("SHORT_TOKEN");
    expect(warning?.message).not.toContain("abq");
  });

  test("a chatty run stays quick", async () => {
    const vars: Record<string, string> = {};
    for (let i = 0; i < 50; i++) vars[`OMKIT_PERF_${i}_TOKEN`] = `perf-secret-${i}-${randomUUID()}`;
    restore = withEnv(vars);
    const t0 = performance.now();
    await om("redact-chatty").run(async () => {
      for (let i = 0; i < 10_000; i++) console.log(`line ${i} · build step ok · item ${i % 97}`);
    });
    expect(performance.now() - t0).toBeLessThan(10_000);
  }, 30_000);
});
