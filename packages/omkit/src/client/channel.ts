import type { ChildMessage, SupervisorMessage } from "../core/interaction.ts";
import type { RunSession, RunEvents, Verdict } from "./types.ts";

/** The minimal duplex the channel needs — satisfied by a real ChildProcess or a fake. */
export interface Transport {
  send(message: SupervisorMessage): void;
  onMessage(handler: (message: ChildMessage) => void): void;
  onClose(handler: (code: number | null) => void): void;
  /**
   * Whatever the child printed outside the channel, for a close that never reached `settled`.
   * Read only on that path — a run that reports for itself needs no second account.
   */
  diagnostics?(): string[];
}

/**
 * Turn a child transport into a {@link RunSession}: fan `log`/`prompt`/`prompt-done` child
 * messages out to handlers, resolve `result` on `settled`, and map `answer`/`cancel` back down
 * the wire. A close before `settled` resolves a failed verdict so `result` never hangs.
 */
export function createChannel(transport: Transport): RunSession {
  const handlers: { [K in keyof RunEvents]: RunEvents[K][] } = {
    log: [],
    prompt: [],
    promptDone: [],
    started: [],
    up: [],
    settled: [],
    rewrite: [],
  };
  let settled = false;
  /** Where the run is being recorded, once the child has said so. */
  let folder = "";
  let resolveResult!: (v: Verdict) => void;
  const result = new Promise<Verdict>((resolve) => (resolveResult = resolve));

  const emit = <K extends keyof RunEvents>(event: K, ...args: Parameters<RunEvents[K]>): void => {
    for (const h of handlers[event]) (h as (...a: Parameters<RunEvents[K]>) => void)(...args);
  };

  transport.onMessage((message) => {
    if (message.kind === "logs") {
      // Batched on the wire (see Supervisor.log); consumers still see one `log` per entry.
      for (const entry of message.entries) emit("log", entry);
    } else if (message.kind === "rewrite") {
      emit("rewrite", message.entries);
    } else if (message.kind === "prompt") {
      emit("prompt", { id: message.id, spec: message.spec });
    } else if (message.kind === "prompt-done") {
      emit("promptDone", message.id);
    } else if (message.kind === "started") {
      folder = message.folder;
      emit("started", { folder });
    } else if (message.kind === "up") {
      emit("up", { ok: message.ok, folder: message.folder });
    } else if (message.kind === "settled") {
      settled = true;
      const verdict: Verdict = { ok: message.ok, folder: message.folder, summary: message.summary };
      emit("settled", verdict);
      resolveResult(verdict);
    }
  });

  transport.onClose(() => {
    if (settled) return;
    // The child died before it could report: there is no summary of its own, and a run folder
    // only if it got as far as `started`. What it printed on its way out — a module that failed
    // to load, a crash during import — is the only account of why, so it stands in as the
    // summary. Without it the frontend shows a bare "✗ failed" and the reason is lost with the
    // process.
    const output = transport.diagnostics?.() ?? [];
    const summary = output.length ? ["the run ended before it could report:", ...output] : [];
    resolveResult({ ok: false, folder, summary });
  });

  return {
    on(event, handler) {
      handlers[event].push(handler as never);
    },
    answer(id, value, via = "input") {
      transport.send({ kind: "answer", id, value, via });
    },
    cancel() {
      transport.send({ kind: "cancel" });
    },
    result,
  };
}
