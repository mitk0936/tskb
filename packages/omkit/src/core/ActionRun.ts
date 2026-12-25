import { AsyncLocalStorage } from "node:async_hooks";
import { defer, type Deferred } from "../foundation/Deferred.ts";
import { events, type Emitter, type EventHandler } from "../foundation/events.ts";
import { CancelledError } from "../foundation/CancelledError.ts";
import { untilAborted } from "../foundation/untilAborted.ts";
import { renderValue } from "../foundation/format.ts";
import type { ActionRef } from "../foundation/ActionRef.ts";
import { callerSite } from "../foundation/callsite.ts";
import type { LogEntry, LogLink } from "../foundation/LogEntry.ts";
import {
  withProofSink,
  type AssertRecord,
  type ProofSink,
  type SnapshotRecord,
} from "../foundation/evidence.ts";
import { currentNode, handlerOf } from "./context.ts";
import { traceHandle, REF_CALL_CAP } from "./refTrace.ts";
import { createProc } from "../system/proc.ts";
import { FolderCache } from "../system/fs/FolderCache.ts";
import type { LogStore } from "../output/log/LogStore.ts";
import type { Redactor } from "../foundation/Redactor.ts";
import type { SnapshotStore } from "../output/snapshot/SnapshotStore.ts";
import type { ArtifactStore } from "../output/artifact/ArtifactStore.ts";
import type {
  ActionContext,
  ActionMeta,
  Activity,
  Exec,
  InstanceEvents,
  NodeStatus,
} from "./types.ts";

/** Everything a node needs to exist, minus its behavior. */
export interface NodeInit {
  readonly store: LogStore;
  readonly name: string;
  /** `file:line` where the action was defined (the `.run(...)` site) — for the log header. */
  readonly definedAt: string | undefined;
  readonly uuid: string;
  /** `${name}_${shortId}`, or `main` for the root. */
  readonly id: string;
  /** Ancestry of ids joined by `/`. */
  readonly path: string;
  readonly parentId: string | null;
  /** The parent's signal — this node's controller chains off it. */
  readonly parentSignal: AbortSignal | null;
  /** The run's snapshot store — backs `ctx.snapshot`. */
  readonly snapshots: SnapshotStore;
  /** The run's redactor — a snapshot goes through it before it is written. */
  readonly redactor: Redactor;
  /** Register a secret with the run — backs `ctx.secret`. */
  readonly registerSecret: (value: string, label: string) => Promise<void>;
  /** A file was registered with `ctx.artifact` — the run scans it for secrets. */
  readonly onArtifact: (file: string) => void;
  /** The run's artifact registry — backs `ctx.artifact`. */
  readonly artifacts: ArtifactStore;
  /** Absolute path to the run's output folder — backs `ctx.artifactsFolder`. */
  readonly artifactsFolder: string;
  /** Report an assertion outcome to the run verdict. */
  readonly onAssert: (pass: boolean, path: string, message: string) => void;
  /** Where a trajectory proven with this node's records is sent — carried on each record. */
  readonly proofSink: ProofSink;
  /** Called when this node fails while unobserved — the tree tears down + records a fault. */
  readonly onUnhandledFailure: (path: string, error: unknown) => void;
  /** Bubble a milestone line into this node's parent log (no-op for the root). */
  readonly bubble: (message: string) => void;
}

/**
 * One node in the {@link ExecutionTree}: its identity, tags, timing, and terminal
 * state, plus the run handle (`result`/`ref`/`once`/`tag`/`cancel`). Self-contained —
 * `run(exec, args)` executes the body inside the error boundary and settles the
 * node; it never throws (the failure is delivered through `.result`).
 */
export class ActionRun<
  Result = unknown,
  Events extends object = object,
  Handle = unknown,
> implements Activity<Result, Events, Handle> {
  readonly id: string;
  readonly uuid: string;
  readonly name: string;
  readonly definedAt: string | undefined;
  readonly path: string;
  readonly parentId: string | null;
  readonly tags: string[] = [];
  /** What the definition said about itself (`.describe()`, `.mcp()`, `.args()`); for the record. */
  meta: ActionMeta | undefined;
  /** `file:line` of the call that launched this node (absent for the root). */
  calledAt: string | undefined;
  /** The captured args this node ran with (for the log header); set at run start. */
  args: readonly unknown[] = [];
  readonly children: ActionRun[] = [];
  readonly controller = new AbortController();

  status: NodeStatus = "running";
  value: Result | undefined;
  error: unknown;
  startedAt = 0;
  endedAt = 0;
  duration = 0;
  /** Set when `withCache` found nothing changed and skipped the body: `ok`, but no work done. */
  cached = false;

  private readonly store: LogStore;
  private readonly snapshots: SnapshotStore;
  private readonly redactor: Redactor;
  private readonly registerSecret: (value: string, label: string) => Promise<void>;
  private readonly onArtifact: (file: string) => void;
  private readonly artifacts: ArtifactStore;
  private readonly artifactsFolder: string;
  private readonly onAssert: (pass: boolean, path: string, message: string) => void;
  private readonly proofSink: ProofSink;
  private readonly onUnhandledFailure: (path: string, error: unknown) => void;
  private readonly bubble: (message: string) => void;
  private readonly emitter: Emitter<InstanceEvents<Events, Result>> = events();
  private readonly settled: Deferred<Result> = defer<Result>();
  private readonly handle: Deferred<Handle> = defer<Handle>();
  private attached = false;
  private observed = false;
  private refObserved = false;
  /** The traced handle every `.ref` reader shares (see {@link traceHandle}); made on first read. */
  private tracedRef: Promise<Handle> | undefined;
  private cancelLogged = false;
  // The armed body + args, set at launch and run once by `commit()` on a microtask — the
  // window during which `withCache` may still wrap the body. `committed` closes that window.
  private armedExec: Exec<Events, Handle, Result> | undefined;
  private armedArgs: readonly unknown[] = [];
  private committed = false;
  // Set only by the parent-signal abort listener (an ANCESTOR cancelling this node).
  // Distinguishes a run/ancestor teardown from this node's own subtree-abort on failure,
  // so the unobserved-failure check below isn't fooled by our own controller.abort().
  private cascadeCancelled = false;

  constructor(init: NodeInit) {
    this.id = init.id;
    this.uuid = init.uuid;
    this.name = init.name;
    this.definedAt = init.definedAt;
    this.path = init.path;
    this.parentId = init.parentId;
    this.store = init.store;
    this.snapshots = init.snapshots;
    this.redactor = init.redactor;
    this.registerSecret = init.registerSecret;
    this.onArtifact = init.onArtifact;
    this.artifacts = init.artifacts;
    this.artifactsFolder = init.artifactsFolder;
    this.onAssert = init.onAssert;
    this.proofSink = init.proofSink;
    this.onUnhandledFailure = init.onUnhandledFailure;
    this.bubble = init.bubble;

    // Chain cancellation: an ancestor's abort ⇒ this subtree aborts (and is flagged as a
    // cascade, so a concurrent own-failure isn't misread as a fresh unhandled fault).
    const parent = init.parentSignal;
    const onAncestorAbort = (): void => {
      this.cascadeCancelled = true;
      this.noteCancelled(); // this node is being cancelled by an ancestor's teardown
      this.controller.abort();
    };
    if (parent) {
      if (parent.aborted) onAncestorAbort();
      else parent.addEventListener("abort", onAncestorAbort, { once: true });
    }
    // A void-handle awaiter shouldn't surface an unhandled rejection at settle.
    void this.handle.promise.catch(() => {});
    // An unobserved failure is routed to teardown explicitly; swallow the raw rejection
    // here (via the field, not the `done` getter) so it isn't also an unhandledRejection.
    void this.settled.promise.catch(() => {});
  }

  /** A stable reference for headers/attribution (tags are the accumulated set now). */
  toRef(): ActionRef {
    return { id: this.id, name: this.name, path: this.path, tags: [...this.tags] };
  }

  /** This node's abort signal — handed to the exec as `ctx.signal`. */
  get signal(): AbortSignal {
    return this.controller.signal;
  }

  // ── Run handle surface ─────────────────────────────────────────────────────

  get result(): Promise<Result> {
    this.observed = true;
    // The outcome itself: resolves the value, rejects with the error (CancelledError on cancel).
    // Reading it marks the failure observed, so a `.result.catch(fn)` handles a fire-and-forget
    // crash without tearing the run down.
    return this.settled.promise;
  }

  /** The attached handle; rejects on failure/cancel. */
  get ref(): Promise<Handle> {
    this.refObserved = true;
    // One traced handle for every reader — identity holds across reads, and each method call
    // another node makes on it is recorded here as a `ref` link.
    if (!this.tracedRef) {
      this.tracedRef = this.handle.promise.then((h) =>
        traceHandle(h, {
          call: (c) =>
            this.link(
              `${c.key}() ← ${c.from} · ${c.ms}ms${c.outcome === "failed" ? " · failed" : ""}`,
              {
                op: "ref",
                from: c.from,
                ...(c.site ? { site: c.site } : {}),
                key: c.key,
                ms: c.ms,
                outcome: c.outcome,
              }
            ),
          capped: () => this.log("info", "ref", `ref calls past ${REF_CALL_CAP} are not recorded`),
        })
      );
      void this.tracedRef.catch(() => {});
    }
    return this.tracedRef;
  }

  on<K extends keyof InstanceEvents<Events, Result>>(
    key: K,
    handler: EventHandler<InstanceEvents<Events, Result>[K]>
  ): void {
    // A late `on("error")` (e.g. attached after an `await`, once the body has already
    // failed) still receives the failure: the emitter snapshots the last "error" payload
    // and replays it to a new listener.
    if (key === "error") this.observed = true;
    // Emitting runs handlers in the emitting node's scope. Bound to the scope that subscribed
    // instead, as a `.result.catch(fn)` is: what a handler starts or prints is the listener's,
    // and the abort of a node that just failed can't cancel the recovery its failure started.
    const asListener: typeof handler = (payload, meta) =>
      handlerOf.run(currentNode.getStore(), handler, payload, meta);
    this.emitter.listen(key, AsyncLocalStorage.bind(asListener));
  }

  once<K extends keyof InstanceEvents<Events, Result>>(
    key: K
  ): Promise<InstanceEvents<Events, Result>[K] | undefined> {
    // Who waits, from where — recorded on this node as a `once` link when the wait ends.
    const from = currentNode.getStore();
    const site = callerSite();
    const t0 = Date.now();
    const note = (outcome: "fired" | "ended" | "failed"): void => {
      if (!from || from.id === this.id) return;
      const ms = Date.now() - t0;
      this.link(`${String(key)} ← ${from.id} · ${outcome} after ${ms}ms`, {
        op: "once",
        from: from.id,
        ...(site ? { site } : {}),
        key: String(key),
        ms,
        outcome,
      });
    };
    // `done` is the outcome itself — identical to `.result` (resolve the value, reject on failure).
    if (key === "done") {
      const outcome = this.result as Promise<InstanceEvents<Events, Result>[K]>;
      outcome.then(
        () => note("fired"),
        () => note("failed")
      );
      return outcome;
    }
    // Awaiting an event observes the activity: resolve the payload when it fires, but if the
    // activity settles first, resolve `undefined` on success and **reject** on failure/cancel —
    // so an event gate surfaces a failure instead of hanging (or, for `error`, hand back the error).
    this.observed = true;
    return new Promise((resolve, reject) => {
      let done = false;
      const win = (): boolean => (done ? false : (done = true));
      this.emitter.listenOnce(key, (p) => {
        if (!win()) return;
        note("fired");
        resolve(p);
      });
      this.settled.promise.then(
        () => {
          if (!win()) return;
          note("ended");
          resolve(undefined);
        },
        (error: unknown) => {
          if (!win()) return;
          // Awaiting the `error` event hands back the error; any other gate rejects on failure.
          note(key === "error" ? "fired" : "failed");
          if (key === "error") resolve(error as never);
          else reject(error);
        }
      );
    });
  }

  tag(name: string): this {
    this.tags.push(name);
    this.log("tag", "tag", name);
    return this;
  }

  withCache(...paths: string[]): Activity<Result | undefined, Events, Handle> {
    if (this.committed) {
      throw new Error("withCache: already launched — chain it before the first await");
    }
    // No inputs fingerprint to a constant, so every run after the first success would skip.
    if (paths.length === 0) {
      throw new Error("withCache: pass at least one input path — with none it would skip forever");
    }
    // Validate + canonicalize eagerly (fails fast on a relative path), then wrap the armed
    // body so a fingerprint hit skips it. Applied before `commit()` runs the body.
    const targets = FolderCache.resolvePaths(paths);
    const inner = this.armedExec;
    const skipped = (): void => void (this.cached = true);
    if (inner) this.armedExec = cacheGate(inner, targets, skipped) as Exec<Events, Handle, Result>;
    return this as unknown as Activity<Result | undefined, Events, Handle>;
  }

  cancel(): void {
    // A cancel from another node is a link: who stopped this one, and from where.
    const from = currentNode.getStore();
    if (from && from.id !== this.id && this.parentId !== null && this.status === "running") {
      const site = callerSite();
      this.link(`by ${from.id}${site ? ` @ ${site}` : ""}`, {
        op: "cancel",
        from: from.id,
        ...(site ? { site } : {}),
      });
    }
    this.noteCancelled(); // a direct cancel of this activity
    this.controller.abort();
  }

  /**
   * Log a cancellation milestone on this node (once) and bubble it to the parent, so a
   * cancellation is visible per-action and up the tree into `main`. Only while the node is
   * still running — a node that already settled isn't "cancelled" by a later teardown — and
   * never for the root, whose cancellation is the run-level `tearing down · …` narration.
   */
  private noteCancelled(): void {
    if (this.cancelLogged || this.parentId === null || this.status !== "running") return;
    this.cancelLogged = true;
    this.log("event", "cancel", "cancelled");
    this.bubble("⊘ cancelled");
  }

  // ── Execution ──────────────────────────────────────────────────────────────

  /**
   * Arm the node with its body + args. The body is not run here — {@link commit} runs it
   * one microtask later, leaving a window in which `withCache` can still wrap it.
   */
  arm(exec: Exec<Events, Handle, Result>, args: readonly unknown[]): void {
    this.armedExec = exec;
    this.armedArgs = args;
  }

  /** Run the armed body once (idempotent). Called on a microtask after the launching call. */
  commit(): Promise<void> {
    if (this.committed) return Promise.resolve();
    this.committed = true;
    const exec = this.armedExec;
    this.armedExec = undefined;
    return exec ? this.run(exec, this.armedArgs) : Promise.resolve();
  }

  /** Run the body inside the error boundary, settling the node. Never rejects. */
  async run(exec: Exec<Events, Handle, Result>, args: readonly unknown[]): Promise<void> {
    this.args = args;
    this.startedAt = Date.now();
    this.lifecycle("launched");
    // Cancelled before the body could start — the run tore down between the launching call
    // and this microtask. Record a clean stop without invoking the body, so a daemon that
    // only listens for `abort` (its listener would never fire, the abort having already
    // happened) can't wedge teardown.
    if (this.controller.signal.aborted) {
      this.fail(new CancelledError());
      return;
    }
    try {
      const result = await exec(this.context(), ...(args as never[]));
      this.succeed(result);
    } catch (error) {
      this.fail(error);
    }
  }

  private context(): ActionContext<Events, Handle> {
    return {
      signal: this.signal,
      untilAborted: () => untilAborted(this.signal),
      logs: this.store,
      emit: ((key: keyof Events, payload: unknown) => {
        (this.emitter.emit as (k: keyof Events, p?: unknown) => void)(key, payload);
        const rendered = payload === undefined ? "" : ` · ${renderValue(payload)}`;
        const site = callerSite();
        this.store.append({
          nodeId: this.id,
          path: this.path,
          level: "event",
          source: "event",
          message: `${String(key)}${rendered}`,
          event: { key: String(key), ...(site ? { site } : {}) },
        });
        this.bubble(`⚡ ${String(key)}${rendered}`);
      }) as unknown as Emitter<Events>["emit"],
      attach: (handle: Handle) => this.attach(handle),
      tag: (name: string) => void this.tag(name),
      assert: (condition: boolean, message: string) => this.assertInvariant(condition, message),
      snapshot: (name: string, value: unknown) => this.captureSnapshot(name, value),
      artifact: (name, file, opts) => this.registerArtifact(name, file, opts),
      artifactsFolder: this.artifactsFolder,
      secret: (value: string, label = "secret") => this.registerSecret(value, label),
      proc: createProc(
        (source, level, message) =>
          this.store.append({ nodeId: this.id, path: this.path, level, source, message }),
        this.signal
      ),
    };
  }

  private assertInvariant(condition: boolean, message: string): AssertRecord {
    const site = callerSite();
    const line = `${condition ? "⊨ pass" : "⊭ FAIL"} · ${message}`;
    const entry = this.log("assert", "assert", line);
    this.bubble(line);
    this.onAssert(condition, this.path, message);
    return withProofSink(
      {
        kind: "assert",
        message,
        passed: condition,
        nodeId: this.id,
        path: this.path,
        sequence: entry.sequence,
        ...(site ? { site } : {}),
      },
      this.proofSink
    );
  }

  private async captureSnapshot(name: string, value: unknown): Promise<SnapshotRecord> {
    // before the first await: past it the stack no longer reaches the caller
    const site = callerSite();
    // Through JSON first, as the file will be (a value JSON cannot carry throws here, as it
    // always has), so the redactor walks plain data: key names, then every string.
    const json = JSON.stringify(value);
    const plain = json === undefined ? value : (JSON.parse(json) as unknown);
    const clean = this.redactor.value(plain, { where: "snapshot", nodeId: this.id });
    const file = await this.snapshots.write(name, clean, this.id);
    const entry = this.log("snapshot", "snapshot", `${name} → ${file}`);
    this.bubble(`📸 ${name} → ${file}`);
    return withProofSink(
      {
        kind: "snapshot",
        name,
        file,
        nodeId: this.id,
        path: this.path,
        sequence: entry.sequence,
        ...(site ? { site } : {}),
      },
      this.proofSink
    );
  }

  private registerArtifact(
    name: string,
    file: string,
    opts?: { description?: string; mime?: string }
  ): string {
    const record = this.artifacts.register(name, file, this.id, opts);
    this.onArtifact(record.file);
    this.log("artifact", "artifact", `${name} → ${record.file}`);
    this.bubble(`📎 ${name} → ${record.file}`);
    return record.file;
  }

  private attach(handle: Handle): void {
    if (this.attached) return;
    this.attached = true;
    this.handle.resolve(handle);
    this.sysEmit("attached");
    this.bubble("attached");
  }

  private succeed(result: Result): void {
    this.finishTiming();
    this.status = "ok";
    this.value = result;
    this.lifecycle("done · ok");
    this.bubble("✓ done · ok");
    this.settled.resolve(result);
    this.sysEmit("done", result);
    // Settle a never-attached void handle so `.ref` awaiters resolve instead of hang.
    this.handle.resolve(undefined as Handle);
  }

  private fail(error: unknown): void {
    this.finishTiming();
    // Classify: an aborted signal ⇒ intentional teardown, not a fault. The thrown
    // error is then just the killed-child artifact (often blank), so we drop it and
    // record a clean stop; a genuine failure keeps its error and the ✗ styling.
    if (this.signal.aborted) {
      this.status = "cancelled";
      this.error = error;
      this.lifecycle("done · cancelled");
      this.bubble("⊘ done · cancelled");
      this.sysEmit("done", undefined);
      this.settled.reject(new CancelledError());
      this.handle.reject(new CancelledError());
      return;
    }
    this.status = "failed";
    this.error = error;
    this.log("error", "error", messageOf(error));
    this.bubble(`✗ ${firstLine(messageOf(error))}`);
    this.sysEmit("error", error);
    this.lifecycle("done · failed");
    this.bubble("✗ done · failed");
    this.sysEmit("done", undefined);
    this.settled.reject(error);
    this.handle.reject(error);
    // A failed action's work is over: abort its OWN subtree (children → CancelledError,
    // procs killed). This is local cleanup, independent of the run verdict. It sets our
    // signal.aborted, which is why the check below uses `cascadeCancelled`, not
    // `signal.aborted`, to tell an unhandled fault from a run/ancestor teardown.
    this.controller.abort();
    // If, one microtask on, no one is positioned to receive this error (no `.result`/`.ref`/
    // `.once` read, no `on("error")`, no `.result.catch`) and we weren't caught in an ancestor's
    // teardown, it's unhandled — tell the tree to tear the run down and record the fault.
    // `sysEmit("error")` above already ran, so a live error handler has set `observed`.
    queueMicrotask(() => {
      const observed = this.observed || (this.refObserved && !this.attached);
      if (!observed && !this.cascadeCancelled) this.onUnhandledFailure(this.path, error);
    });
  }

  /** The framework's own emits (loosely typed — sidesteps EmitArgs for void payloads). */
  private sysEmit(key: "attached" | "done" | "error", payload?: unknown): void {
    (this.emitter.emit as unknown as (k: string, p?: unknown) => void)(key, payload);
  }

  private finishTiming(): void {
    this.endedAt = Date.now();
    this.duration = this.endedAt - this.startedAt;
  }

  /**
   * A lifecycle transition (`launched`, `done · ok|failed|cancelled`) — logged as an
   * `event` on this node so it joins the unified event stream (`events.log`) and the
   * node's own log, distinct from user emits by its `lifecycle` source.
   */
  private lifecycle(message: string): void {
    this.log("event", "lifecycle", message);
  }

  private log(level: string, source: string, message: string): LogEntry {
    return this.store.append({ nodeId: this.id, path: this.path, level, source, message });
  }

  /** A cross-node interaction, on this (the targeted) node's log; `source` is the link's op. */
  private link(message: string, link: LogLink): void {
    this.store.append({
      nodeId: this.id,
      path: this.path,
      level: "link",
      source: link.op,
      message,
      link,
    });
  }
}

const messageOf = (error: unknown): string =>
  error instanceof Error ? (error.stack ?? error.message) : String(error);

const firstLine = (message: string): string => message.split("\n", 1)[0] ?? message;

/**
 * Wrap an exec so it skips (returns `undefined`, logging `cached, skipping`) when the
 * input `targets` are unchanged since the last successful run, else runs the inner body
 * and records the fresh fingerprint. `onSkip` is called when it skips. Backs
 * {@link ActionRun.withCache}.
 */
const cacheGate = <E extends object, H, R>(
  inner: Exec<E, H, R>,
  targets: string[],
  onSkip: () => void
): Exec<E, H, R | undefined> =>
  (async (ctx, ...args): Promise<R | undefined> => {
    const fp = await FolderCache.fingerprint(targets);
    if ((await FolderCache.read(targets)) === fp) {
      console.log("cached, skipping");
      onSkip();
      return undefined;
    }
    const result = await inner(ctx, ...(args as never[]));
    await FolderCache.write(targets, fp);
    return result;
  }) as Exec<E, H, R | undefined>;
