import { afterAll, describe, expect, test } from "vitest";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { fork } from "node:child_process";
import { once } from "node:events";
import { randomUUID } from "node:crypto";
import { fileURLToPath } from "node:url";
import { runOm, tsxLoader } from "../../../../src/client/runner.ts";
import { readVerdictAt } from "../../../../src/mcp/verdict.ts";
import { readable } from "../../../support/read-report.ts";
import type { LogEntry } from "../../../../src/foundation/LogEntry.ts";
import type { RunView } from "../../../../src/output/writers/views.ts";

const here = path.dirname(fileURLToPath(import.meta.url));
const fixtures = path.join(here, "../../../fixtures/redaction");
const leaky = path.join(fixtures, "leaky.ts");
const temps: string[] = [];
afterAll(() => {
  for (const dir of temps)
    fs.rmSync(dir, { recursive: true, force: true, maxRetries: 3, retryDelay: 100 });
});

/** A project folder holding the fixture's config, and the secrets for one run. */
function setup() {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "omkit-canary-"));
  temps.push(dir);
  fs.copyFileSync(path.join(fixtures, "omkit.config.ts"), path.join(dir, "omkit.config.ts"));
  const id = randomUUID().slice(0, 8);
  const values = {
    token: `canary-token-${id}-a1`,
    late: `canary-late-${id}-b2`,
    har: `canary-har-${id}-c3`,
    pw: `canary-pw-${id}-d4`,
    apiKey: `canary-arg-${id}-e5`,
    answer: `canary-prompt-${id}-f6`,
  };
  const env: Record<string, string> = {
    CANARY_TOKEN: values.token,
    CANARY_LATE: values.late,
    CANARY_HAR: values.har,
    CANARY_PW: values.pw,
    CANARY_HARDCODED_TOKEN: "canary-hardcoded-0001",
    OMKIT_ARGS: JSON.stringify({ apiKey: values.apiKey }),
  };
  const plain = [...Object.values(values), "canary-hardcoded-0001", "ACME-123456"];
  // Each secret as text, base64 and URL-encoded, as the bytes that would be on disk.
  const forbidden = plain.flatMap((v) => [
    v,
    Buffer.from(v).toString("base64"),
    encodeURIComponent(v),
  ]);
  return { dir, values, env, forbidden: [...new Set(forbidden)] };
}

/** Every file under `dir` holding any of `needles`, with the first one found; reports unpacked. */
function leaks(dir: string, needles: readonly string[]): string[] {
  const found: string[] = [];
  const walk = (at: string): void => {
    for (const entry of fs.readdirSync(at, { withFileTypes: true })) {
      const abs = path.join(at, entry.name);
      if (entry.isDirectory()) walk(abs);
      else {
        const bytes = readable(abs);
        const hit = needles.find((n) => bytes.includes(Buffer.from(n, "utf8")));
        if (hit) found.push(`${path.relative(dir, abs)}: ${hit}`);
      }
    }
  };
  walk(dir);
  return found;
}

/** The run folder: the newest one under `logs/` holding a result.json. */
function newestRun(dir: string): string {
  const runs: string[] = [];
  const walk = (at: string): void => {
    for (const entry of fs.readdirSync(at, { withFileTypes: true })) {
      if (entry.isDirectory()) walk(path.join(at, entry.name));
      else if (entry.name === "result.json") runs.push(at);
    }
  };
  walk(path.join(dir, "logs"));
  return runs.sort((a, b) => fs.statSync(b).mtimeMs - fs.statSync(a).mtimeMs)[0]!;
}

async function checkRecord(folder: string, forbidden: readonly string[]): Promise<void> {
  expect(leaks(folder, forbidden)).toEqual([]);
  const result = JSON.parse(fs.readFileSync(path.join(folder, "result.json"), "utf8")) as RunView;
  expect(result.redactions.known).toBeGreaterThan(0);
  expect(result.redactions.keys).toBeGreaterThanOrEqual(2);
  expect(result.redactions.plugins["acme-ids"]).toBeGreaterThanOrEqual(1);
  const verdict = JSON.stringify(await readVerdictAt(folder));
  for (const secret of forbidden) expect(verdict).not.toContain(secret);
  // And the run really went down every path: each secret is in the record as its placeholder.
  expect(result.value).toEqual({
    env: "‹secret:CANARY_TOKEN›",
    late: "‹secret:late›",
    arg: "‹secret:apiKey›",
    answer: "‹secret:prompt›",
    code: "‹secret:CANARY_HARDCODED_TOKEN›",
  });
  const read = (name: string): string => readable(path.join(folder, name)).toString("utf8");
  expect(read("main.log")).toContain("id ‹acme-id›");
  expect(read("main.log")).toContain("late ‹secret:late›");
  expect(read("network.har")).toContain("‹redacted:key›");
  expect(read("notes.txt")).toBe("notes ‹secret:CANARY_TOKEN› ‹secret:late›\n");
  expect(result.failures.map((f) => f.error).join("\n")).toContain(
    "assert saw ‹secret:CANARY_TOKEN›"
  );
  expect(read("report.html")).toContain("‹secret:CANARY_HARDCODED_TOKEN›");
  // The run's own canary cleans up what it finds, so a clean folder alone could hide a leak.
  expect(result.failures.filter((f) => f.error.startsWith("redaction missed"))).toEqual([]);
}

describe("the canary: a secret leaked through every path stays out of the record", () => {
  test("bare", async () => {
    const { dir, values, env, forbidden } = setup();
    const childEnv: NodeJS.ProcessEnv = { ...process.env, ...env };
    delete childEnv.OMKIT_SUPERVISED;
    delete childEnv.OMKIT_ROOT;
    const child = fork(leaky, [], {
      execArgv: ["--import", tsxLoader],
      stdio: ["pipe", "pipe", "pipe", "ipc"],
      cwd: dir,
      env: childEnv,
    });
    child.stdout!.resume();
    child.stderr!.resume();
    child.stdin!.write(`${values.answer}\n`);
    await once(child, "exit");
    await checkRecord(newestRun(dir), forbidden);
  }, 60_000);

  test("supervised", async () => {
    const { dir, values, env, forbidden } = setup();
    const session = runOm(leaky, { cwd: dir, env: { ...env, OMKIT_ROOT: dir } });
    const seen = new Map<number, LogEntry>();
    session.on("log", (entry) => void seen.set(entry.sequence, entry));
    session.on("rewrite", (entries) => {
      for (const entry of entries) seen.set(entry.sequence, entry);
    });
    session.on("prompt", (request) => session.answer(request.id, values.answer));
    const verdict = await session.result;
    expect(verdict.folder).toBeTruthy();
    const buffer = JSON.stringify([...seen.values()]);
    for (const secret of forbidden) expect(buffer).not.toContain(secret);
    await checkRecord(verdict.folder!, forbidden);
  }, 60_000);
});
