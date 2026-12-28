import { describe, expect, test } from "vitest";
import { RunRegistry } from "../../../src/mcp/runs.ts";
import { fakeSession } from "../../support/fake-session.ts";
import type { LogEntry } from "../../../src/foundation/LogEntry.ts";

const line = (sequence: number, message: string): LogEntry =>
  ({
    sequence,
    ts: 0,
    nodeId: "main",
    path: "main",
    level: "info",
    source: "console",
    message,
  }) as LogEntry;

describe("RunRegistry", () => {
  test("replaces buffered entries a rewrite names, by sequence", () => {
    const { session, fire } = fakeSession();
    const run = new RunRegistry().start("dev", "dev-1", session);
    fire("log", line(1, "a"));
    fire("log", line(2, "got hunter2-xyz"));
    fire("log", line(3, "c"));
    fire("rewrite", [line(2, "got ‹secret:t›"), line(99, "never buffered")]);
    expect(run.entries.map((e) => e.message)).toEqual(["a", "got ‹secret:t›", "c"]);
  });

  test("knows a run's folder as soon as the run reports it, before it is up", () => {
    const { session, fire } = fakeSession();
    const run = new RunRegistry().start("dev", "dev-1", session);
    expect(run.folder).toBeUndefined();
    fire("started", { folder: "/runs/dev-1/2026-01-01/10-00-00" });
    expect(run.folder).toBe("/runs/dev-1/2026-01-01/10-00-00");
    expect(run.up).toBeUndefined();
  });

  test("whenSettled resolves once the run already reads as settled, with its verdict", async () => {
    const { session, settle } = fakeSession();
    const run = new RunRegistry().start("dev", "dev-1", session);
    const verdict = { ok: true, folder: "/runs/dev-1", summary: [] };
    const seen = run.whenSettled.then(() => ({ status: run.status, verdict: run.verdict }));
    settle(verdict);
    expect(await seen).toEqual({ status: "settled", verdict });
  });
});
