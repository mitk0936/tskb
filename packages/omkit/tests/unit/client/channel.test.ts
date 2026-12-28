import { describe, expect, test } from "vitest";
import { createChannel, type Transport } from "../../../src/client/channel.ts";
import type { ChildMessage, SupervisorMessage } from "../../../src/core/interaction.ts";

/** A fake child transport the test drives directly. */
function fakeTransport() {
  const sent: SupervisorMessage[] = [];
  let onMsg: ((m: ChildMessage) => void) | undefined;
  let onClose: ((code: number | null) => void) | undefined;
  return {
    sent,
    transport: {
      send: (m: SupervisorMessage) => void sent.push(m),
      onMessage: (cb: (m: ChildMessage) => void) => void (onMsg = cb),
      onClose: (cb: (code: number | null) => void) => void (onClose = cb),
    } satisfies Transport,
    emit: (m: ChildMessage) => onMsg?.(m),
    close: (code: number | null) => onClose?.(code),
  };
}

const entry = {
  sequence: 1,
  ts: 0,
  nodeId: "main",
  path: "main",
  level: "event",
  source: "lifecycle",
  message: "done · ok",
};

describe("createChannel", () => {
  test("routes log/prompt and resolves result on settled", async () => {
    const f = fakeTransport();
    const session = createChannel(f.transport);

    const logs: unknown[] = [];
    const prompts: string[] = [];
    session.on("log", (e) => logs.push(e));
    session.on("prompt", (r) => prompts.push(r.id));

    const second = { ...entry, sequence: 2 };
    f.emit({ kind: "logs", entries: [entry, second] });
    f.emit({ kind: "prompt", id: "p1", spec: { kind: "input", message: "Name?", default: "" } });
    f.emit({ kind: "settled", ok: true, folder: "/runs/dev-abc", summary: ["om → /runs/dev-abc"] });

    expect(logs).toEqual([entry, second]); // a batch fans out one `log` per entry, in order
    expect(prompts).toEqual(["p1"]);
    await expect(session.result).resolves.toEqual({
      ok: true,
      folder: "/runs/dev-abc",
      summary: ["om → /runs/dev-abc"],
    });
  });

  test("a started message fires `started` with the run's folder", () => {
    const f = fakeTransport();
    const session = createChannel(f.transport);
    const started: unknown[] = [];
    session.on("started", (info) => started.push(info));

    f.emit({ kind: "started", folder: "/runs/dev-abc/2026-01-01/10-00-00" });
    expect(started).toEqual([{ folder: "/runs/dev-abc/2026-01-01/10-00-00" }]);
  });

  test("an up message fires `up` with the run's folder before it settles", async () => {
    const f = fakeTransport();
    const session = createChannel(f.transport);
    const ups: unknown[] = [];
    session.on("up", (info) => ups.push(info));

    f.emit({ kind: "up", ok: true, folder: "/runs/dev-abc/2026-01-01/10-00-00" });
    expect(ups).toEqual([{ ok: true, folder: "/runs/dev-abc/2026-01-01/10-00-00" }]);

    // Still running: `up` says the body returned, not that the run is over.
    let settled = false;
    void session.result.then(() => (settled = true));
    await Promise.resolve();
    expect(settled).toBe(false);
  });

  test("answer and cancel send the right supervisor messages", () => {
    const f = fakeTransport();
    const session = createChannel(f.transport);
    session.answer("p1", "Ada");
    session.answer("p2", "yes", "input");
    session.cancel();
    expect(f.sent).toEqual([
      { kind: "answer", id: "p1", value: "Ada", via: "input" },
      { kind: "answer", id: "p2", value: "yes", via: "input" },
      { kind: "cancel" },
    ]);
  });

  test("a prompt-done message fires promptDone with the withdrawn id", () => {
    const f = fakeTransport();
    const session = createChannel(f.transport);

    const done: string[] = [];
    session.on("promptDone", (id) => done.push(id));

    f.emit({ kind: "prompt", id: "p1", spec: { kind: "input", message: "Name?", default: "" } });
    f.emit({ kind: "prompt-done", id: "p1" });

    expect(done).toEqual(["p1"]);
  });

  test("an unexpected close before settle resolves a failed verdict", async () => {
    const f = fakeTransport();
    const session = createChannel(f.transport);
    f.close(1);
    await expect(session.result).resolves.toEqual({ ok: false, folder: "", summary: [] });
  });

  test("a close after `started` still names the folder the run was writing", async () => {
    const f = fakeTransport();
    const session = createChannel(f.transport);
    f.emit({ kind: "started", folder: "/runs/dev-abc" });
    f.close(1);
    await expect(session.result).resolves.toMatchObject({ ok: false, folder: "/runs/dev-abc" });
  });

  test("a close before settle carries the child's own output as the summary", async () => {
    // The child never reached `settled`, so it has no summary of its own — and a verdict with
    // nothing in it tells the user only that something failed, never what.
    const f = fakeTransport();
    const session = createChannel({
      ...f.transport,
      diagnostics: () => ["Error: Cannot find module './nope.ts'", "  at loadESM (node:internal)"],
    });
    f.close(1);

    await expect(session.result).resolves.toEqual({
      ok: false,
      folder: "",
      summary: [
        "the run ended before it could report:",
        "Error: Cannot find module './nope.ts'",
        "  at loadESM (node:internal)",
      ],
    });
  });

  test("a run that reports for itself is not second-guessed by its raw output", async () => {
    // `settled` is the run's own account. Node prints warnings and inspector banners to the
    // same streams, so a diagnostic tail must never dilute a verdict the run already gave.
    const f = fakeTransport();
    const session = createChannel({ ...f.transport, diagnostics: () => ["ExperimentalWarning"] });
    f.emit({ kind: "settled", ok: true, folder: "/runs/dev-abc", summary: ["om → /runs/dev-abc"] });
    f.close(0);

    await expect(session.result).resolves.toEqual({
      ok: true,
      folder: "/runs/dev-abc",
      summary: ["om → /runs/dev-abc"],
    });
  });
});

describe("createChannel — rewrite", () => {
  test("hands a rewrite message's entries to the rewrite handlers", () => {
    const f = fakeTransport();
    const session = createChannel(f.transport);
    const got: unknown[] = [];
    session.on("rewrite", (entries) => got.push(entries));
    const scrubbed = { ...entry, message: "token ‹secret:t›" };
    f.emit({ kind: "rewrite", entries: [scrubbed] });
    expect(got).toEqual([[scrubbed]]);
  });
});
