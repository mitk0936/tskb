import { afterEach, describe, expect, test, vi } from "vitest";
import {
  createSupervisor,
  installSupervisor,
  activeSupervisor,
  type ChildMessage,
  type SupervisorMessage,
} from "../../../../src/core/interaction.ts";

/** A two-way in-memory channel standing in for Node's fork IPC. */
function fakeChannel() {
  const sent: ChildMessage[] = [];
  let deliver: ((m: SupervisorMessage) => void) | undefined;
  return {
    sent,
    send: (m: ChildMessage) => void sent.push(m),
    onMessage: (cb: (m: SupervisorMessage) => void) => void (deliver = cb),
    // Simulate the supervisor sending a message down to the child.
    push: (m: SupervisorMessage) => deliver?.(m),
  };
}

const logEntry = {
  sequence: 0,
  ts: 0,
  nodeId: "main",
  path: "main",
  level: "info",
  source: "console",
  message: "line",
};

afterEach(() => installSupervisor(null));

describe("interaction channel — child side", () => {
  test("request sends a prompt and resolves on the matching answer", async () => {
    const ch = fakeChannel();
    const sup = createSupervisor(ch.send, ch.onMessage);
    const ac = new AbortController();

    const pending = sup.request({ kind: "input", message: "Name?", default: "" }, ac.signal);

    expect(ch.sent).toHaveLength(1);
    const req = ch.sent[0];
    expect(req.kind).toBe("prompt");
    const id = req.kind === "prompt" ? req.id : "";
    expect(id).not.toBe("");

    ch.push({ kind: "answer", id, value: "Ada", via: "input" });
    await expect(pending).resolves.toEqual({ kind: "answer", id, value: "Ada", via: "input" });
  });

  test("an answer for an unknown id is ignored", async () => {
    const ch = fakeChannel();
    const sup = createSupervisor(ch.send, ch.onMessage);
    const ac = new AbortController();
    const pending = sup.request({ kind: "input", message: "?", default: "d" }, ac.signal);
    ch.push({ kind: "answer", id: "does-not-exist", value: "x", via: "input" });
    // Still pending: resolve the real one.
    const id = ch.sent[0].kind === "prompt" ? ch.sent[0].id : "";
    ch.push({ kind: "answer", id, value: "ok", via: "input" });
    await expect(pending).resolves.toMatchObject({ value: "ok" });
  });

  test("request rejects and forgets the pending id when the signal aborts", async () => {
    const ch = fakeChannel();
    const sup = createSupervisor(ch.send, ch.onMessage);
    const ac = new AbortController();
    const pending = sup.request({ kind: "input", message: "?", default: "d" }, ac.signal);
    ac.abort();
    await expect(pending).rejects.toThrow();
    // A late answer for the aborted id must not throw or resolve anything.
    const id = ch.sent[0].kind === "prompt" ? ch.sent[0].id : "";
    expect(() => ch.push({ kind: "answer", id, value: "late", via: "input" })).not.toThrow();
  });

  test("aborting a request tells the supervisor the prompt is done (so the UI can clear it)", async () => {
    // On a timeout (or teardown) the child gives up on the prompt and moves on. Without a
    // withdraw message up the channel the supervisor's prompt box would linger on screen forever.
    const ch = fakeChannel();
    const sup = createSupervisor(ch.send, ch.onMessage);
    const ac = new AbortController();
    const pending = sup.request({ kind: "input", message: "?", default: "d" }, ac.signal);
    const id = ch.sent[0].kind === "prompt" ? ch.sent[0].id : "";

    ac.abort();
    await expect(pending).rejects.toThrow();

    expect(ch.sent).toContainEqual({ kind: "prompt-done", id });
  });

  test("log and settled emit the right child messages", () => {
    const ch = fakeChannel();
    const sup = createSupervisor(ch.send, ch.onMessage);
    const entry = {
      sequence: 1,
      ts: 0,
      nodeId: "main",
      path: "main",
      level: "event",
      source: "lifecycle",
      message: "done · ok",
    };
    sup.log(entry);
    sup.settled(true, "/runs/dev-abc", ["om → /runs/dev-abc"]);
    expect(ch.sent).toEqual([
      { kind: "logs", entries: [entry] },
      { kind: "settled", ok: true, folder: "/runs/dev-abc", summary: ["om → /runs/dev-abc"] },
    ]);
  });

  test("started names the run's folder", () => {
    const ch = fakeChannel();
    createSupervisor(ch.send, ch.onMessage).started("/runs/dev-abc");
    expect(ch.sent).toEqual([{ kind: "started", folder: "/runs/dev-abc" }]);
  });

  // Every IPC message is a separate read on the supervisor's side, and on Windows Node delivers
  // at most one per event-loop turn — so a message per entry makes the frontend pay a turn (and,
  // when its frames are slow, a frame) per entry. A burst must travel as one message.
  test("a burst of log entries travels as one batched message", async () => {
    const ch = fakeChannel();
    const sup = createSupervisor(ch.send, ch.onMessage);
    const entries = Array.from({ length: 1000 }, (_, i) => ({ ...logEntry, sequence: i }));
    for (const e of entries) sup.log(e);
    expect(ch.sent).toEqual([]); // held, not sent one by one

    await new Promise((r) => setTimeout(r, 100));
    expect(ch.sent).toEqual([{ kind: "logs", entries }]);
  });

  // Batching must not reorder: the milestones that led to a prompt are the context it's read in,
  // and the closing entries of a run must land before its verdict.
  test("any other message flushes the pending log entries ahead of itself", async () => {
    const ch = fakeChannel();
    const sup = createSupervisor(ch.send, ch.onMessage);
    const first = { ...logEntry, sequence: 1 };
    const second = { ...logEntry, sequence: 2 };

    sup.log(first);
    void sup.request(
      { kind: "input", message: "Name?", default: "" },
      new AbortController().signal
    );
    sup.log(second);
    sup.up(true, "/runs/x");

    expect(ch.sent.map((m) => m.kind)).toEqual(["logs", "prompt", "logs", "up"]);
    expect(ch.sent[0]).toEqual({ kind: "logs", entries: [first] });
    expect(ch.sent[2]).toEqual({ kind: "logs", entries: [second] });

    await new Promise((r) => setTimeout(r, 100));
    expect(ch.sent).toHaveLength(4); // nothing left behind to flush late
  });

  test("onCancel fires when a cancel message arrives", () => {
    const ch = fakeChannel();
    const sup = createSupervisor(ch.send, ch.onMessage);
    const onCancel = vi.fn();
    sup.onCancel(onCancel);
    ch.push({ kind: "cancel" });
    expect(onCancel).toHaveBeenCalledOnce();
  });

  test("installSupervisor overrides the active supervisor (test seam)", () => {
    const ch = fakeChannel();
    const sup = createSupervisor(ch.send, ch.onMessage);
    expect(activeSupervisor()).toBeNull(); // unsupervised under vitest
    installSupervisor(sup);
    expect(activeSupervisor()).toBe(sup);
  });
});

describe("interaction channel — rewrite after a late secret", () => {
  const at = (sequence: number, message: string) => ({ ...logEntry, sequence, message });

  test("an entry still in the batch is swapped in place, so it never goes up as it was", async () => {
    const ch = fakeChannel();
    const sup = createSupervisor(ch.send, ch.onMessage);
    sup.log(at(1, "token hunter2-xyz"));
    sup.rewrite([at(1, "token ‹secret:t›")]);
    await new Promise((r) => setTimeout(r, 60));
    expect(ch.sent).toEqual([{ kind: "logs", entries: [at(1, "token ‹secret:t›")] }]);
  });

  test("entries already sent go up again as one rewrite, after the batch", () => {
    const ch = fakeChannel();
    const sup = createSupervisor(ch.send, ch.onMessage);
    sup.log(at(1, "a hunter2-xyz"));
    sup.log(at(2, "b hunter2-xyz"));
    sup.up(true, "/runs/x"); // flushes 1 and 2
    sup.log(at(3, "c hunter2-xyz"));
    sup.rewrite([at(1, "a ‹secret:t›"), at(2, "b ‹secret:t›"), at(3, "c ‹secret:t›")]);
    expect(ch.sent.map((m) => m.kind)).toEqual(["logs", "up", "logs", "rewrite"]);
    expect(ch.sent[2]).toEqual({ kind: "logs", entries: [at(3, "c ‹secret:t›")] });
    expect(ch.sent[3]).toEqual({
      kind: "rewrite",
      entries: [at(1, "a ‹secret:t›"), at(2, "b ‹secret:t›")],
    });
  });

  test("nothing to resend sends nothing", () => {
    const ch = fakeChannel();
    const sup = createSupervisor(ch.send, ch.onMessage);
    sup.rewrite([at(5, "never sent ‹secret:t›")]);
    expect(ch.sent).toEqual([]);
  });
});
