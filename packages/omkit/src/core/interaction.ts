import type { LogEntry } from "../foundation/LogEntry.ts";

/**
 * A normalized prompt request the supervisor renders. The `prompt` action builds it;
 * `interaction.ts` treats it as an opaque payload (no dependency on the action layer,
 * so there is no core→actions import cycle).
 */
export interface PromptSpec {
  kind: "input" | "choice" | "multiline";
  message: string;
  default: string;
  choices?: { label: string; value: string }[];
  /** A one-line type sketch shown with the message — set for `multiline` JSON prompts. */
  hint?: string;
  /**
   * The answer is a secret: a frontend hides what is typed (and the default), and an assistant
   * is never asked — the MCP side answers with the default, `via: "secret-not-elicited"`.
   */
  secret?: boolean;
}

// child → supervisor
export type ChildMessage =
  | { kind: "prompt"; id: string; spec: PromptSpec }
  | { kind: "prompt-done"; id: string }
  /** Log entries, oldest first — batched, see {@link Supervisor.log}. */
  | { kind: "logs"; entries: LogEntry[] }
  /**
   * Entries already sent, again, scrubbed of a secret registered after they went up. Keyed by
   * `sequence`; the receiver replaces what it holds. Never carries the secret itself.
   */
  | { kind: "rewrite"; entries: LogEntry[] }
  /**
   * The run has its dated folder and its body is about to run. The first message of a run, so
   * whoever started it can say where it is being recorded even if nothing else ever arrives.
   */
  | { kind: "started"; folder: string }
  /**
   * The root body has returned. For a long-lived run this is the moment its stack is up
   * and can be reached from outside; the run itself goes on until it is torn down.
   */
  | { kind: "up"; ok: boolean; folder: string }
  | { kind: "settled"; ok: boolean; folder: string; summary: string[] };

// supervisor → child
export type AnswerMessage = { kind: "answer"; id: string; value: string; via: string };
export type SupervisorMessage = AnswerMessage | { kind: "cancel" };

type Send = (message: ChildMessage) => void;
type OnMessage = (handler: (message: SupervisorMessage) => void) => void;

/**
 * How long log entries wait to share one message. Short enough to read as live on screen; long
 * enough that a burst — a build or test suite printing hundreds of lines — crosses as a handful
 * of messages rather than hundreds.
 */
const LOG_BATCH_MS = 25;

/**
 * The child-side handle to an out-of-process supervisor. Sends prompt requests, live log
 * entries, and the final verdict up the channel; resolves prompts when the matching answer
 * comes back; and invokes a cancel handler on a `cancel` message. Purely a transport — it
 * decides nothing (the child keeps its own prompt timeout; see the `prompt` action).
 */
export class Supervisor {
  private seq = 0;
  private readonly pending = new Map<string, (answer: AnswerMessage) => void>();
  private cancelHandler: (() => void) | undefined;
  private batch: LogEntry[] = [];
  /** The newest sequence already sent up — a rewrite only resends what the other side has. */
  private lastSent = 0;
  private flushTimer: ReturnType<typeof setTimeout> | undefined;
  private readonly send: Send;

  constructor(
    private readonly sendRaw: Send,
    onMessage: OnMessage
  ) {
    // Every other message leaves through here, so a pending batch always goes first: the entries
    // that led to a prompt are the context it is read in, and a run's closing entries must land
    // before its verdict.
    this.send = (message) => {
      this.flush();
      sendRaw(message);
    };
    onMessage((message) => {
      if (message.kind === "answer") {
        const resolve = this.pending.get(message.id);
        if (resolve) {
          this.pending.delete(message.id);
          resolve(message);
        }
      } else if (message.kind === "cancel") {
        this.cancelHandler?.();
      }
    });
  }

  request(spec: PromptSpec, signal: AbortSignal): Promise<AnswerMessage> {
    const id = `p${++this.seq}`;
    return new Promise<AnswerMessage>((resolve, reject) => {
      const onAbort = () => {
        this.pending.delete(id);
        // The child is giving up on this prompt (timeout or teardown) and moving on. Tell the
        // supervisor so it withdraws the prompt from its UI — otherwise a stale, unanswerable
        // prompt box lingers on screen for the rest of the run.
        this.send({ kind: "prompt-done", id });
        reject(new Error("prompt aborted"));
      };
      if (signal.aborted) return onAbort();
      signal.addEventListener("abort", onAbort, { once: true });
      this.pending.set(id, (answer) => {
        signal.removeEventListener("abort", onAbort);
        resolve(answer);
      });
      this.send({ kind: "prompt", id, spec });
    });
  }

  /**
   * Queue a log entry; it goes up with whatever else arrives within {@link LOG_BATCH_MS}.
   *
   * Batched because each IPC message costs the supervisor an event-loop turn (on Windows, Node
   * delivers at most one per turn), and a frontend with slow frames can only take so many turns
   * a second. A message per entry let a chatty run outpace the interactive app, which then kept
   * replaying the log long after the run had finished, with `settled` stuck behind it.
   */
  log(entry: LogEntry): void {
    this.batch.push(entry);
    this.flushTimer ??= setTimeout(() => this.flush(), LOG_BATCH_MS);
  }

  private flush(): void {
    if (this.flushTimer) clearTimeout(this.flushTimer);
    this.flushTimer = undefined;
    if (this.batch.length === 0) return;
    const entries = this.batch;
    this.batch = [];
    this.lastSent = entries[entries.length - 1]!.sequence;
    this.sendRaw({ kind: "logs", entries });
  }

  /**
   * Entries scrubbed after a late `ctx.secret`. One still waiting in the batch is swapped in
   * place, so its plaintext never goes up at all; ones already sent go up again as one
   * `rewrite` message, after the batch.
   */
  rewrite(entries: readonly LogEntry[]): void {
    const resend: LogEntry[] = [];
    for (const entry of entries) {
      const waiting = this.batch.findIndex((b) => b.sequence === entry.sequence);
      if (waiting >= 0) this.batch[waiting] = entry;
      else if (entry.sequence <= this.lastSent) resend.push(entry);
    }
    if (resend.length > 0) this.send({ kind: "rewrite", entries: resend });
  }

  started(folder: string): void {
    this.send({ kind: "started", folder });
  }

  up(ok: boolean, folder: string): void {
    this.send({ kind: "up", ok, folder });
  }

  settled(ok: boolean, folder: string, summary: string[]): void {
    this.send({ kind: "settled", ok, folder, summary });
  }

  onCancel(handler: () => void): void {
    this.cancelHandler = handler;
  }
}

/** Build a supervisor over an arbitrary channel — used in tests and by {@link detect}. */
export function createSupervisor(send: Send, onMessage: OnMessage): Supervisor {
  return new Supervisor(send, onMessage);
}

/**
 * The real supervisor when this process was `fork`ed with an IPC channel and marked
 * supervised (`OMKIT_SUPERVISED=1`), else `null`. Detected once at import.
 */
function detect(): Supervisor | null {
  const supervised = process.env.OMKIT_SUPERVISED === "1" && typeof process.send === "function";
  // Read the flag once, then clear it from the environment so any subprocess this run spawns
  // (a shell command, a nested `npm test`, …) does not inherit it and spuriously enter
  // supervised mode. Each omkit child's status is set explicitly by whoever forks it.
  delete process.env.OMKIT_SUPERVISED;
  if (!supervised) return null;
  const send: Send = (message) => void process.send!(message);
  const onMessage: OnMessage = (handler) =>
    process.on("message", (m) => handler(m as SupervisorMessage));
  return createSupervisor(send, onMessage);
}

let current: Supervisor | null = detect();

/** The active supervisor, or `null` when running bare. */
export function activeSupervisor(): Supervisor | null {
  return current;
}

/** Test seam: override the active supervisor (pass `null` to restore bare mode). */
export function installSupervisor(supervisor: Supervisor | null): void {
  current = supervisor;
}
