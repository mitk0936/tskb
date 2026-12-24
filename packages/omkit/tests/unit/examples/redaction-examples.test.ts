import { afterAll, describe, expect, test } from "vitest";
import fs from "node:fs";
import path from "node:path";
import { fork } from "node:child_process";
import { once } from "node:events";
import { fileURLToPath } from "node:url";
import ts from "typescript";
import { tsxLoader } from "../../../src/client/runner.ts";
import type { RunView } from "../../../src/output/writers/views.ts";

const here = path.dirname(fileURLToPath(import.meta.url));
const example = path.join(here, "../../../examples/redaction");

afterAll(() => {
  fs.rmSync(path.join(example, "logs"), { recursive: true, force: true, maxRetries: 3 });
});

/**
 * Run one example om bare, the way `omkit run` would from the example folder, and read back its
 * result. stdin gets one empty line: a prompt takes it as Enter, and uses its default. (A bare
 * single-line prompt does not treat the end of input as an answer; it would wait out its
 * timeout.)
 */
async function runExample(name: string, env: Record<string, string> = {}): Promise<RunView> {
  const childEnv: NodeJS.ProcessEnv = { ...process.env, OMKIT_ROOT: example, ...env };
  delete childEnv.OMKIT_SUPERVISED;
  if (!("OMKIT_REDACT" in env)) delete childEnv.OMKIT_REDACT;
  const child = fork(path.join(example, "oms", `${name}.ts`), [], {
    execArgv: ["--import", tsxLoader],
    cwd: example,
    env: childEnv,
    stdio: ["pipe", "pipe", "pipe", "ipc"],
  });
  child.stdin!.end("\n");
  child.stdout!.resume();
  child.stderr!.resume();
  await once(child, "exit");
  return JSON.parse(fs.readFileSync(path.join(newestRun(name), "result.json"), "utf8")) as RunView;
}

/** The newest run folder of the om named `name`. */
function newestRun(name: string): string {
  const runs: string[] = [];
  const logs = path.join(example, "logs");
  for (const omDir of fs.readdirSync(logs).filter((d) => d.startsWith(`${name}-`))) {
    const walk = (at: string): void => {
      for (const entry of fs.readdirSync(at, { withFileTypes: true })) {
        if (entry.isDirectory()) walk(path.join(at, entry.name));
        else if (entry.name === "result.json") runs.push(at);
      }
    };
    walk(path.join(logs, omDir));
  }
  return runs.sort((a, b) => fs.statSync(b).mtimeMs - fs.statSync(a).mtimeMs)[0]!;
}

describe("the redaction examples", () => {
  test.each([
    ["env-vars", { DEMO_API_TOKEN: "demo-token-value-0001" }, "‹secret:DEMO_API_TOKEN›"],
    [
      "secret-args",
      { OMKIT_ARGS: JSON.stringify({ deployKey: "demo-deploy-key-0002" }) },
      "‹secret:deployKey›",
    ],
    ["secret-prompt", {}, "‹secret:prompt›"],
    ["late-secret", {}, "‹secret:session›"],
    ["key-names", {}, "‹redacted:key›"],
    ["patterns-strict", {}, "‹redacted:pattern:github-token›"],
  ] as const)(
    "%s runs and masks its secret",
    async (name, env, placeholder) => {
      const result = await runExample(name, env);
      expect(result.ok).toBe(true);
      expect(JSON.stringify(result)).toContain(placeholder);
    },
    30_000
  );

  test("the key-names example's plugin masks the customer id", async () => {
    const result = await runExample("key-names");
    expect(JSON.stringify(result)).toContain("‹acme-id›");
  }, 30_000);

  test("patterns-strict fails under OMKIT_REDACT=strict", async () => {
    const result = await runExample("patterns-strict", { OMKIT_REDACT: "strict" });
    expect(result.ok).toBe(false);
  }, 30_000);

  test("type-checks", () => {
    const parsed = ts.getParsedCommandLineOfConfigFile(
      path.join(example, "tsconfig.omkit.json"),
      {},
      {
        ...ts.sys,
        onUnRecoverableConfigFileDiagnostic: (d) => {
          throw new Error(String(d.messageText));
        },
      }
    );
    expect(parsed).toBeDefined();
    const program = ts.createProgram(parsed!.fileNames, parsed!.options);
    const errors = ts
      .getPreEmitDiagnostics(program)
      .map((d) => ts.flattenDiagnosticMessageText(d.messageText, "\n"));
    expect(errors).toEqual([]);
    expect(parsed!.fileNames.length).toBe(7); // six oms and the config
  });
});
