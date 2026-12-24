import { afterAll, describe, expect, test } from "vitest";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { randomUUID } from "node:crypto";
import { fileURLToPath } from "node:url";
import { spawnBare } from "../../../../src/client/runner.ts";
import { filesContaining, filesUnder } from "./helpers.ts";

const here = path.dirname(fileURLToPath(import.meta.url));
const killedOm = path.join(here, "../../../fixtures/redaction/killed.ts");
const workdir = fs.mkdtempSync(path.join(os.tmpdir(), "omkit-killed-"));

afterAll(() => {
  fs.rmSync(workdir, { recursive: true, force: true, maxRetries: 3, retryDelay: 100 });
});

describe("a run killed right after ctx.secret", () => {
  test("leaves no plaintext on disk", async () => {
    const v = `killed-${randomUUID()}`;
    await spawnBare(killedOm, { cwd: workdir, env: { OMKIT_ROOT: workdir, KILL_TEST_VALUE: v } });
    const logs = path.join(workdir, "logs");
    const raw = filesUnder(logs).find(([rel]) => rel.endsWith("raw.jsonl"));
    expect(raw).toBeDefined();
    expect(fs.readFileSync(path.join(logs, raw![0]), "utf8")).toContain("got ‹secret:late›");
    expect(filesContaining(logs, v)).toEqual([]);
  }, 30_000);
});
