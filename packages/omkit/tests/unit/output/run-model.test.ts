import { describe, expect, test } from "vitest";
import { RunModel, MILESTONE_CAP, RECENT_LINES } from "../../../src/output/RunModel.ts";
import type { LogEntry } from "../../../src/foundation/LogEntry.ts";

const entry = (level: string, source: string, message: string, path = "main"): LogEntry =>
  ({ nodeId: path, path, level, source, message }) as unknown as LogEntry;

describe("RunModel — milestone lines", () => {
  test("renders the same milestone text as the formatter, tags included", () => {
    const m = new RunModel();
    m.apply(entry("tag", "tag", "explorer:ready", "main/hc"));
    const r = m.apply(entry("event", "e", "ping", "main/hc"));
    expect(r?.text).toBe("⚡ main/hc [explorer:ready] · ping");
    expect(m.milestones()).toEqual(["⚡ main/hc [explorer:ready] · ping"]);
  });

  test("a tag entry produces no line", () => {
    const m = new RunModel();
    expect(m.apply(entry("tag", "tag", "ready", "main/hc"))).toBeNull();
    expect(m.milestones()).toEqual([]);
  });

  test("the milestone tail is capped — oldest lines fall off", () => {
    const m = new RunModel();
    for (let i = 0; i < MILESTONE_CAP + 50; i++) m.apply(entry("event", "e", `ping-${i}`));
    const tail = m.milestones();
    expect(tail).toHaveLength(MILESTONE_CAP);
    expect(tail[0]).toContain("ping-50"); // the first 50 were dropped
    expect(tail[tail.length - 1]).toContain(`ping-${MILESTONE_CAP + 49}`);
  });
});

describe("RunModel — node model", () => {
  test("tracks per-node status from lifecycle and cancel entries", () => {
    const m = new RunModel();
    m.apply(entry("event", "lifecycle", "launched", "main/dev"));
    m.apply(entry("event", "lifecycle", "done · ok", "main/build"));
    m.apply(entry("event", "lifecycle", "done · failed", "main/probe"));
    m.apply(entry("event", "cancel", "cancelled", "main/daemon"));

    const byPath = Object.fromEntries(m.nodes().map((n) => [n.path, n.status]));
    expect(byPath).toEqual({
      "main/dev": "running",
      "main/build": "ok",
      "main/probe": "failed",
      "main/daemon": "cancelled",
    });
  });

  test("summary rolls up counts and lists running nodes, most-recent first", () => {
    const m = new RunModel();
    m.apply(entry("event", "lifecycle", "launched", "main"));
    m.apply(entry("event", "lifecycle", "done · ok", "main/build"));
    m.apply(entry("event", "lifecycle", "launched", "main/dev"));

    const s = m.summary();
    expect(s.ok).toBe(1);
    expect(s.failed).toBe(0);
    expect(s.running).toEqual(["main/dev", "main"]); // dev touched most recently
  });

  test("attaches tags to their node", () => {
    const m = new RunModel();
    m.apply(entry("tag", "tag", "ready", "main/dev"));
    m.apply(entry("tag", "tag", "gate", "main/dev"));
    expect(m.nodes().find((n) => n.path === "main/dev")?.tags).toEqual(["ready", "gate"]);
  });
});

describe("RunModel — how a run ended", () => {
  test("recent is the last lines any node said, not its lifecycle", () => {
    const m = new RunModel();
    expect(m.recent()).toEqual([]);
    m.apply(entry("info", "console", "first", "main/a"));
    m.apply(entry("info", "console", "second\nmore", "main/b"));
    m.apply(entry("event", "lifecycle", "done · ok", "main/b"));
    expect(m.recent().map((l) => l.text)).toEqual(["first", "second"]);
    expect(m.recent()[1]?.node.path).toBe("main/b");
    expect(m.recent()[1]?.node.status).toBe("ok"); // the node as it stands, not as it was then
  });

  test("recent keeps only the newest lines", () => {
    const m = new RunModel();
    for (let i = 0; i < RECENT_LINES + 3; i++) m.apply(entry("info", "console", `line-${i}`));
    const lines = m.recent().map((l) => l.text);
    expect(lines).toHaveLength(RECENT_LINES);
    expect(lines[0]).toBe("line-3");
    expect(lines[lines.length - 1]).toBe(`line-${RECENT_LINES + 2}`);
  });

  test("firstError keeps the first error, whatever follows it", () => {
    const m = new RunModel();
    m.apply(entry("info", "console", "fine", "main/a"));
    expect(m.firstError()).toBeUndefined();
    m.apply(entry("error", "error", "boom\n  at x", "main/a"));
    m.apply(entry("error", "error", "fallout", "main/b"));
    expect(m.firstError()?.text).toBe("boom");
    expect(m.firstError()?.node.path).toBe("main/a");
  });

  test("error-level console output is not a run error", () => {
    const m = new RunModel();
    m.apply(entry("error", "console", "npm WARN something", "main/a"));
    expect(m.firstError()).toBeUndefined();
  });
});
