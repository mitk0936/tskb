import { describe, expect, test } from "vitest";
import { RunRegistry } from "../../../src/mcp/runs.ts";
import type { RunEvents, RunSession } from "../../../src/client/types.ts";
import type { LogEntry } from "../../../src/foundation/LogEntry.ts";

function fakeSession() {
  const handlers: { [K in keyof RunEvents]?: RunEvents[K][] } = {};
  const session: RunSession = {
    on: (event, handler) => void (handlers[event] ??= [] as never[]).push(handler as never),
    answer: () => {},
    cancel: () => {},
    result: new Promise(() => {}),
  };
  const fire = <K extends keyof RunEvents>(event: K, ...args: Parameters<RunEvents[K]>): void => {
    for (const h of handlers[event] ?? []) (h as (...a: unknown[]) => void)(...args);
  };
  return { session, fire };
}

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
});
