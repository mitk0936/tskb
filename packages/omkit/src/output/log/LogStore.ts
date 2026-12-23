import { AsyncQueue } from "../../foundation/AsyncQueue.ts";
import type { LogEntry, LogInput, ReadableLog } from "../../foundation/LogEntry.ts";
import type { Redactor } from "../../foundation/Redactor.ts";

/**
 * The run's single append-only timeline. Owns the run-global `sequence`, keeps the
 * full history (for replay + finalize projections), and fans live entries out to
 * subscribers. It holds no presentation — headers/prefixes are applied by writers
 * at read time. Actions receive it only as {@link ReadableLog}.
 */
export class LogStore implements ReadableLog {
  private seq = 0;
  private readonly history: LogEntry[] = [];
  private readonly subscribers = new Set<AsyncQueue<LogEntry>>();
  private ended = false;

  /**
   * @param redactor  Every entry's `message` and `source` pass through it before the entry is
   *   stamped, so nothing downstream — history, subscribers, writers — ever sees a secret.
   */
  constructor(private readonly redactor?: Redactor) {}

  /** Append one entry; redacts it, stamps `sequence`/`ts`, retains it, fans it out. */
  append(input: LogInput): LogEntry {
    const sequence = ++this.seq;
    const redactor = this.redactor;
    const clean: LogInput = redactor
      ? {
          ...input,
          message: redactor.text(
            input.message,
            { where: "log", nodeId: input.nodeId },
            { node: input.path, sequence }
          ),
          source: redactor.text(input.source, { where: "log", nodeId: input.nodeId }),
        }
      : input;
    const entry: LogEntry = { ...clean, sequence, ts: Date.now() };
    this.history.push(entry);
    for (const subscriber of this.subscribers) subscriber.push(entry);
    return entry;
  }

  subscribe({ replay = false } = {}): AsyncIterable<LogEntry> {
    const queue = new AsyncQueue<LogEntry>();
    if (replay) for (const entry of this.history) queue.push(entry);
    if (this.ended) queue.close();
    else this.subscribers.add(queue);

    const subscribers = this.subscribers;
    const history = this.history;
    const inner = queue[Symbol.asyncIterator]();
    return {
      [Symbol.asyncIterator]() {
        return {
          // An entry is read in its latest form: one queued before a late `ctx.secret`
          // scrubbed it must not reach a subscriber (the raw stream, the supervisor) as it was.
          next: async () => {
            const step = await inner.next();
            if (step.done) return step;
            return { done: false, value: history[step.value.sequence - 1] ?? step.value };
          },
          return: () => {
            subscribers.delete(queue);
            queue.close();
            return Promise.resolve({ done: true, value: undefined });
          },
        };
      },
    };
  }

  /** EOF for readers: end every live subscription and refuse new ones. Called once at finalize. */
  close(): void {
    this.ended = true;
    for (const queue of this.subscribers) queue.close();
    this.subscribers.clear();
  }

  /**
   * Run every entry already on the timeline through `redactor.scrub` again — after a value was
   * registered late, so it may already be in earlier entries. A changed entry is replaced in
   * place (same `sequence` and `ts`); the replacements are returned, oldest first.
   */
  scrub(redactor: Redactor): LogEntry[] {
    const changed: LogEntry[] = [];
    for (let i = 0; i < this.history.length; i++) {
      const entry = this.history[i]!;
      const message = redactor.scrub(entry.message);
      const source = redactor.scrub(entry.source);
      if (message === entry.message && source === entry.source) continue;
      const clean: LogEntry = { ...entry, message, source };
      this.history[i] = clean;
      changed.push(clean);
    }
    return changed;
  }

  /** The complete history — the source for finalize-time projections (per-node logs, rollups). */
  entries(): readonly LogEntry[] {
    return this.history;
  }
}
