import path from "node:path";
import { newUuid, makeId, omHash } from "../foundation/ids.ts";
import { fsSafe } from "../foundation/fsSafe.ts";
import { siteFile } from "../foundation/callsite.ts";
import { defer, type Deferred } from "../foundation/Deferred.ts";
import { LogStore } from "../output/log/LogStore.ts";
import { Redactor } from "../foundation/Redactor.ts";
import { secretEnv } from "../foundation/secretEnv.ts";
import { rewriteTextFile } from "../output/scan/rewriteText.ts";
import { RunFiles, type SecretHit } from "../output/scan/RunFiles.ts";
import { redactJsonText } from "../output/scan/scanRunFolder.ts";
import { isStrictEnv } from "./loadProjectConfig.ts";
import { secretValues, type SecretPath } from "./secretArg.ts";
import type { OmkitProjectConfig } from "../foundation/projectConfig.ts";
import { RunFolder } from "../output/folder/RunFolder.ts";
import { RawStream } from "../output/log/RawStream.ts";
import { SnapshotStore } from "../output/snapshot/SnapshotStore.ts";
import { ArtifactStore, type ArtifactRecord } from "../output/artifact/ArtifactStore.ts";
import { ConsoleCapture } from "../output/console/ConsoleCapture.ts";
import { LiveRenderer } from "../output/LiveRenderer.ts";
import { writeNodeLogs } from "../output/writers/NodeLogWriter.ts";
import { writeRollup } from "../output/writers/RollupWriter.ts";
import { writeResult } from "../output/writers/ResultWriter.ts";
import {
  redactionBanners,
  redactionWarnings,
  reportTemplate,
  writeReport,
} from "../output/writers/ReportWriter.ts";
import { nodeRecords, type NodeRecord } from "../output/writers/nodeRecord.ts";
import { mapCodeFailure, withMapCode } from "../output/writers/mapCode.ts";
import type {
  ArtifactView,
  NodeView,
  ProofEvidenceView,
  ProofView,
  RedactionSummary,
  RunMap,
  RunView,
  WarningView,
} from "../output/writers/views.ts";
import type {
  MapNodeSpec,
  MapSpec,
  ProofInput,
  TrajectoryInput,
  TrajectorySpec,
} from "../foundation/evidence.ts";
import { ActionRun, type NodeInit } from "./ActionRun.ts";
import { procRegistry } from "../system/proc.ts";
import { currentNode, handlerOf } from "./context.ts";
import { activeSupervisor } from "./interaction.ts";
import type {
  DescribedArgs,
  Exec,
  LaunchSpec,
  OmDescription,
  ResolvedMcpExposure,
} from "./types.ts";
import type { LogEntry } from "../foundation/LogEntry.ts";

/**
 * The run: a module singleton that owns the log store, the run folder, the node
 * registry, and the process-wide teardown. `launch` creates a child node under the
 * ambient current action and runs it; `runRoot` runs the `om` body as the root and
 * drives the whole thing to `finalize`, which always produces the artifacts.
 */
export class ExecutionTree {
  static current: ExecutionTree | null = null;

  /** The most recent run — kept for test/debug introspection (not nulled at finalize). */
  static last: ExecutionTree | null = null;

  /** The ambient-run guard: an action can only run inside a root `om(...)`. */
  static require(): ExecutionTree {
    if (!ExecutionTree.current) {
      throw new Error("no active om() run — an action can only run inside a root om(...)");
    }
    return ExecutionTree.current;
  }

  /** For tests: drop the singleton so the next `om(...)` starts clean. */
  static reset(): void {
    ExecutionTree.current = null;
  }

  /** Keeps secrets out of everything below: every entry and every projection pass through it. */
  readonly redactor: Redactor;
  readonly store: LogStore;
  readonly folder: RunFolder;
  readonly root: ActionRun;
  /** The om's name, as given to `om(name)`. */
  readonly name: string;
  /**
   * The om's `.describe(…)` summary, carried here from the builder so it survives the
   * terminal `.run(...)` call. Stored so it is retrievable; nothing reads it yet.
   */
  readonly description: OmDescription | undefined;
  /**
   * The om's `.mcp(…)` exposure, carried here from the builder for the same reason
   * `description` is: `.run(...)` is the terminal call, and an om has no definition object
   * to hang it on. The MCP server reads its own copy from the discovery fork, not from
   * here — this is what makes the carry observable, and therefore testable, at all.
   */
  readonly mcp: ResolvedMcpExposure | undefined;

  private readonly rawStream: RawStream;
  private readonly consoleCapture: ConsoleCapture;
  private readonly snapshotStore: SnapshotStore;
  private readonly artifactStore = new ArtifactStore();
  private readonly registry: ActionRun[] = [];
  private readonly schemaCache = new Map<() => DescribedArgs, unknown>();
  private readonly unsettled = new Set<Promise<unknown>>();
  private readonly originalLog = console.log.bind(console);
  private streaming: Promise<void> | undefined;
  private liveRendering: Promise<void> | undefined;
  private forwarding: Promise<void> | undefined;
  private assertionsPassed = 0;
  private assertionsFailed = 0;
  /** Paths proven during the run, in order — projected into `result.json`. */
  private readonly proofs: ProofView[] = [];
  /** The trajectories the run draws — listed on the om, then proven — once each, by name + site. */
  private readonly trajectories = new Map<string, TrajectorySpec>();
  /**
   * The one map the trajectories are drawn on — `ref` is the map object (for the one-map check),
   * and `nodes` every landmark, by id, merged across trajectories. Unset until the first one.
   */
  private map?: { ref: object; spec: MapSpec; nodes: Map<string, MergedNode> };
  /**
   * The run's one proof sink, carried on every record its nodes hand out. One function for the
   * whole run — not one per node — because identity is how `.proof()` tells records of this run
   * from another's: a snapshot from an action and an assert from the root must match.
   */
  private readonly proofSink: NodeInit["proofSink"] = (proof) => this.recordProof(proof);
  // The root's args are resolved *inside* its body (prompting is async), so unlike a
  // child node's they cannot be handed to `run()` up front — they are recorded here
  // instead and projected onto the root by `nodeView`.
  private rootArgs: readonly unknown[] = [];
  private readonly faults: Array<{ action: string; error: string }> = [];
  /** Starts worth a look, one per line of code — see {@link checkCaller}. */
  private readonly warnings = new Map<string, WarningView & { count: number }>();
  /** `redaction.strict` or `OMKIT_REDACT=strict`: a token-format hit fails the run. */
  private readonly strict: boolean;
  /** Plugins whose failure is already a fault — one each, however often they fail. */
  private readonly failedPlugins = new Set<string>();
  /**
   * Redacted projections, made once: the same node is projected for its log header and for
   * `result.json`, and redacting it twice would count every replacement twice.
   */
  private readonly projected = new Map<string, unknown>();
  /**
   * Disk work for redaction — rewrites after a late secret, scans of registered artifacts — one
   * task after another, so two never touch the same file at once; finalize waits for the last.
   */
  private rewriting: Promise<void> = Promise.resolve();
  /** The run folder's files, as far as secrets go: what was redacted, flagged, left outside. */
  private readonly runFiles: RunFiles;
  /** A live rewrite of `raw.jsonl` failed, so finalize rewrites it once the stream is closed. */
  private rawDirty = false;

  static graceMs = 5000; // teardown waits this long for nodes to settle, then finalizes anyway

  private phase: "open" | "closing" | "closed" = "open";
  // Memoizes the in-flight finalize work so the grace timer's fire-and-forget call
  // and runRoot's awaited call share (and both wait on) the same execution — a plain
  // boolean guard would let the second caller return early while the first is still
  // mid-flight (writes/uninstall not yet done), resolving `om()` too soon.
  private finalizing: Promise<void> | undefined;
  private graceTimer: NodeJS.Timeout | undefined;
  private readonly teardownGrace: Deferred<void> = defer<void>();
  private readonly onSigint = (): void => this.teardown("interrupted (SIGINT)");

  // Process hooks — installed at run start, removed at finalize (they must not outlive the run).
  private readonly onUncaught = (e: unknown): void => this.onFatal("uncaughtException", e);
  private readonly onUnhandled = (e: unknown): void => this.onFatal("unhandledRejection", e);

  constructor(
    name: string,
    definedAt?: string,
    description?: OmDescription,
    mcp?: ResolvedMcpExposure,
    config: OmkitProjectConfig = {}
  ) {
    const redaction = config.redaction ?? {};
    this.redactor = new Redactor({
      ...(redaction.keys ? { keys: redaction.keys } : {}),
      ...(redaction.patterns === undefined ? {} : { patterns: redaction.patterns }),
      ...(config.plugins ? { plugins: config.plugins } : {}),
      onPluginFailure: (plugin, error) => {
        if (this.failedPlugins.has(plugin)) return;
        this.failedPlugins.add(plugin);
        this.recordFault("redaction", `redaction plugin "${plugin}" threw: ${error.message}`);
      },
    });
    this.strict = redaction.strict === true || isStrictEnv(process.env.OMKIT_REDACT);
    this.store = new LogStore(this.redactor);
    for (const { name: envName, value } of secretEnv(process.env, redaction.env)) {
      this.registerQuietly(value, envName);
    }
    this.name = name;
    this.description = description;
    this.mcp = mcp;
    // The run's identity: its name + where om() is written (not how it was launched),
    // so same-named oms in different files get distinct log folders.
    this.folder = new RunFolder(name, omHash(name, siteFile(definedAt)));
    this.snapshotStore = new SnapshotStore(this.folder);
    this.folder.ensure();
    this.root = new ActionRun({
      ...this.nodeDeps(),
      name: "main",
      definedAt, // where om() was called — the run's script
      uuid: newUuid(),
      id: "main",
      path: "main",
      parentId: null,
      parentSignal: null,
      bubble: () => {}, // the root has no parent to bubble into
    });
    this.registry.push(this.root);
    this.rawStream = new RawStream(this.rawStreamPath());
    this.runFiles = new RunFiles(this.folder.path(), this.redactor);
    this.consoleCapture = new ConsoleCapture(this.store, () =>
      (currentNode.getStore() ?? this.root).toRef()
    );
    ExecutionTree.last = this;
  }

  /**
   * Register a value known before the run has anything to scrub — an env var. A value too
   * short to mask is named in the log, never shown.
   */
  private registerQuietly(value: string, label: string): void {
    if (this.redactor.register(value, label) === "too-short") this.warnShort(label);
  }

  /** Named in the log, never shown: the value is what must stay out. */
  private warnShort(label: string): void {
    this.redactionWarning(`secret "${label}" is shorter than 6 characters and was not registered`);
  }

  /** A run-level line about redaction — a secret that could not be registered, and why. */
  redactionWarning(message: string): void {
    this.store.append({ nodeId: "run", path: "run", level: "run", source: "redaction", message });
  }

  /**
   * `ctx.secret`: register a value mid-run, and take it back out of what is already recorded.
   * Before this returns, the history is scrubbed (so every later projection is clean) and a
   * supervisor is sent the scrubbed lines it already has; the promise resolves once
   * `raw.jsonl` and the snapshot files on disk are rewritten. Rewrites run one at a time.
   */
  registerSecret(value: unknown, label: string): Promise<void> {
    if (typeof value !== "string") {
      return Promise.reject(new TypeError(`ctx.secret expects a string, got ${typeof value}`));
    }
    const outcome = this.redactor.register(value, label);
    if (outcome === "too-short") this.warnShort(label);
    if (outcome !== "registered") return Promise.resolve();
    this.projected.clear(); // made before this value was known
    const changed = this.store.scrub(this.redactor);
    activeSupervisor()?.rewrite(changed);
    return this.queueDisk(() => this.rewriteDisk());
  }

  /**
   * Register the values `paths` point at in `args`: an om's resolved args, or an action's at
   * launch. Only a string can be a secret value; any other is named in a warning, once per path.
   */
  registerSecretArgs(paths: readonly SecretPath[], args: unknown): Promise<void> {
    const warned = new Set<string>();
    const pending: Array<Promise<void>> = [];
    for (const { label, value } of secretValues(paths, args)) {
      if (typeof value === "string") pending.push(this.registerSecret(value, label));
      else if (!warned.has(label)) {
        warned.add(label);
        this.redactionWarning(`secret arg "${label}" is not a string and was not registered`);
      }
    }
    return Promise.all(pending).then(() => {});
  }

  /** Run `task` after the disk work already queued (see {@link rewriting}). */
  private queueDisk(task: () => Promise<void>): Promise<void> {
    const work = this.rewriting.then(task);
    this.rewriting = work.catch(() => {});
    return work;
  }

  /** The record already on disk, minus every value registered so far. */
  private async rewriteDisk(): Promise<void> {
    if (!(await this.rawStream.rewrite(this.store.entries()))) this.rawDirty = true;
    for (const file of this.snapshotStore.files()) {
      await rewriteTextFile(file, (line) => this.redactor.scrub(line));
    }
    // Files the om wrote wait for finalize: a process may still be writing to them.
  }

  /** `ctx.artifact`: an artifact outside the run folder is listed; inside it, finalize scans it. */
  private noteArtifact(file: string): void {
    this.runFiles.artifact(file);
  }

  /** A redacted projection, made once per key (see {@link projected}). */
  private once<T>(key: string, make: () => T): T {
    if (!this.projected.has(key)) this.projected.set(key, make());
    return this.projected.get(key) as T;
  }

  /** Record the run's resolved args, so the root's log header reports them. */
  setRootArgs(args: unknown): void {
    this.rootArgs = [args];
  }

  /** Launch an instance under the ambient current node (or the root). */
  launch(spec: LaunchSpec): ActionRun {
    if (this.phase !== "open") {
      throw new Error(`cannot launch ${spec.name}: the run is "${this.phase}", not "open"`);
    }
    const caller = currentNode.getStore();
    const parent = caller ?? this.root;
    // An action's `secret()` args, before anything about this launch is recorded.
    const secrets = spec.meta?.secretPaths?.() ?? [];
    if (secrets.length > 0) void this.registerSecretArgs(secrets, spec.args[0]).catch(() => {});
    const uuid = newUuid();
    // Masked before the id is made: a node's id names its log file, and a command's name is
    // its whole command line.
    const name = this.redactor.text(spec.name, { where: "value" });
    const id = makeId(name, uuid);
    const nodePath = `${parent.path}/${id}`;
    const node = new ActionRun({
      ...this.nodeDeps(),
      name,
      definedAt: spec.definedAt,
      uuid,
      id,
      path: nodePath,
      parentId: parent.id,
      parentSignal: parent.signal,
      // The child folds its milestones (events/asserts/snapshots/done, icon-prefixed)
      // into the parent's log, attributed to this child's id.
      bubble: (message) => this.append(parent, "child", id, message),
    });
    node.meta = spec.meta;
    node.calledAt = spec.calledAt;
    parent.children.push(node);
    this.registry.push(node);
    // Launch reference — the parent's pointer to the child's own (absolute) log, plus where
    // the action is defined, so `main` (and any parent) shows each child's script.
    const defined = spec.definedAt ? ` · defined ${spec.definedAt}` : "";
    this.append(parent, "child", "launch", `→ ${id} · ${this.logFile(nodePath)}${defined}`);
    this.checkCaller(node, caller);
    for (const t of spec.tags) node.tag(t);
    // Arm the body now, but commit it on a microtask: this lets `withCache`/`tag` chained on
    // the returned handle (before the caller's first await) apply before the body starts.
    // The tracked promise is registered synchronously (so `drive()` waits on it), and the
    // microtask is scheduled unconditionally so a fire-and-forget launch still commits.
    node.arm(spec.body, spec.args);
    const settled = defer<void>();
    this.trackNode(settled.promise);
    queueMicrotask(() => {
      void currentNode.run(node, () => node.commit()).then(() => settled.resolve());
    });
    return node;
  }

  /**
   * Warn when `node` was started where the tree can't say who is waiting for it: with no caller,
   * so it sits under `main` for want of a better place, or by a caller already marked ok.
   *
   * Starts that are late on purpose are left alone: by `main`, as a run stays up after its body
   * returned, and by the caller's own `on(...)` handler. So are those of a caller that failed or
   * was cancelled: what it had left to do was cut short, and its steps are cancelled with it.
   */
  private checkCaller(node: ActionRun, caller: ActionRun | undefined): void {
    if (!caller) {
      this.warn(
        node,
        this.root,
        `omkit can't tell which step started "${node.name}", so it is listed under main and cancelling that step won't stop it. This happens when it is started by something made before the run, such as a shared queue.`
      );
    } else if (caller !== this.root && caller.status === "ok" && handlerOf.getStore() !== caller) {
      this.warn(
        node,
        caller,
        `"${node.name}" was started after the step that called it, "${caller.name}", had finished. Is an await missing there? If it is meant to run later, start it from an on(...) handler.`
      );
    }
  }

  /** Record a warning about `node` once per line of code, and log it the first time, on `log`. */
  private warn(node: ActionRun, log: ActionRun, warning: string): void {
    const site = node.calledAt;
    const key = `${log === this.root}\0${site ?? node.name}`;
    const seen = this.warnings.get(key);
    if (seen) {
      this.warnings.set(key, { ...seen, count: seen.count + 1 });
      return;
    }
    this.warnings.set(key, { action: node.path, warning, ...(site ? { site } : {}), count: 1 });
    this.append(log, "run", "warning", site ? `${warning} (${site})` : warning);
  }

  /** The warnings as `result.json` carries them: redacted, and a count only when it says more. */
  private warningViews(): WarningView[] {
    return [...this.warnings.values()].map(({ count, ...w }, i) => ({
      ...this.once(`warning:${i}`, () => this.redactor.leaves(w, { where: "value" })),
      ...(count > 1 ? { count } : {}),
    }));
  }

  private append(node: ActionRun, level: string, source: string, message: string): void {
    this.store.append({ nodeId: node.id, path: node.path, level, source, message });
  }

  /** The shared services every node is built with (log store, snapshots, assert tally). */
  private nodeDeps(): {
    store: LogStore;
    snapshots: SnapshotStore;
    redactor: Redactor;
    registerSecret: NodeInit["registerSecret"];
    onArtifact: NodeInit["onArtifact"];
    artifacts: ArtifactStore;
    artifactsFolder: string;
    onAssert: NodeInit["onAssert"];
    proofSink: NodeInit["proofSink"];
    onUnhandledFailure: NodeInit["onUnhandledFailure"];
  } {
    return {
      store: this.store,
      snapshots: this.snapshotStore,
      redactor: this.redactor,
      registerSecret: (value, label) => this.registerSecret(value, label),
      onArtifact: (file) => this.noteArtifact(file),
      artifacts: this.artifactStore,
      artifactsFolder: this.folder.path(),
      onAssert: (pass, actionPath, message) => this.recordAssert(pass, actionPath, message),
      proofSink: this.proofSink,
      onUnhandledFailure: (actionPath, error) => {
        this.recordFault(actionPath, error);
        this.teardown(`${actionPath} failed`);
      },
    };
  }

  private recordFault(action: string, error: unknown): void {
    this.faults.push({ action, error: messageOf(error) });
  }

  /**
   * A trajectory the run draws: its map recorded (one map per run), its landmarks merged, and
   * the trajectory kept once — by name and definition site — however often it is listed or proven.
   */
  addTrajectory(input: TrajectoryInput): void {
    this.recordMap(input);
    const t = input.trajectory;
    const key = `${t.name}@${t.definedAt ?? ""}`;
    if (!this.trajectories.has(key)) this.trajectories.set(key, t);
  }

  /**
   * A path proven with this run's records. Shown as a node of its own — `kind: "proof"`, under
   * the node whose code called `.proof(...)` — so it sits in the timeline and the flow diagram.
   * Declarative: it changes no verdict — a failed assert in the evidence already counted when it
   * was asserted; here it only marks the proof not `ok`, and the proof node never fails.
   */
  private recordProof(proof: ProofInput): void {
    this.addTrajectory(proof);
    const parent = currentNode.getStore() ?? this.root;
    const ok = proof.evidence.every((e) => e.kind !== "assert" || e.passed);
    const evidence = proof.evidence.map(
      (e): ProofEvidenceView =>
        e.kind === "assert"
          ? {
              assert: e.message,
              passed: e.passed,
              node: e.path,
              sequence: e.sequence,
              ...(e.site ? { site: e.site } : {}),
            }
          : {
              snapshot: e.name,
              file: e.file,
              node: e.path,
              sequence: e.sequence,
              ...(e.site ? { site: e.site } : {}),
            }
    );
    const name = proof.trajectory.name;
    const steps = proof.trajectory.paths.find((p) => p.name === proof.path)?.steps ?? [];
    const records = `${evidence.length} record${evidence.length === 1 ? "" : "s"}`;
    const line = `${ok ? "✓" : "✗"} ${name} · ${proof.path} · ${steps.length} step${steps.length === 1 ? "" : "s"} · ${records}`;
    let node = parent;
    if (this.phase === "open") {
      const launched: ActionRun = this.launch({
        name: `${name} · ${proof.path}`,
        args: [],
        tags: [],
        body: async () => {
          this.append(launched, "proof", "trajectory", line);
        },
        definedAt: proof.provenAt,
        calledAt: proof.provenAt,
        meta: { proof: { ok, trajectory: name, path: proof.path, evidence } },
      });
      node = launched;
    } else {
      this.append(parent, "proof", "trajectory", line);
    }
    this.proofs.push({
      trajectory: name,
      path: proof.path,
      ...(proof.provenAt === undefined ? {} : { provenAt: proof.provenAt }),
      node: node.path,
      ok,
      evidence,
    });
  }

  /**
   * Record the map a trajectory is drawn on — once, on the first — and merge its landmarks
   * into it by id, unioning their sites and placements in first-seen order. A run draws through
   * one map: a different map object is refused before anything is recorded.
   */
  private recordMap(input: TrajectoryInput): void {
    if (this.map === undefined) {
      this.map = { ref: input.mapRef, spec: input.map, nodes: new Map() };
    } else if (this.map.ref !== input.mapRef) {
      const site = (s: string | undefined): string => s ?? "an unknown site";
      throw new Error(
        `a run draws through one map: this map (defined at ${site(input.map.definedAt)}) ` +
          `is not the one this run already used (defined at ${site(this.map.spec.definedAt)})`
      );
    }
    const nodes = this.map.nodes;
    for (const n of input.nodes) {
      const { sites, placements, ...rest } = n;
      const merged = nodes.get(n.id) ?? { spec: rest, sites: [], placements: [] };
      nodes.set(n.id, merged);
      for (const s of sites) if (!merged.sites.includes(s)) merged.sites.push(s);
      for (const p of placements) if (!merged.placements.includes(p)) merged.placements.push(p);
    }
  }

  /** The run's map as `result.json` carries it, or `undefined` when nothing was proven. */
  private runMap(): RunMap | undefined {
    if (this.map === undefined) return undefined;
    return {
      ...this.map.spec,
      nodes: [...this.map.nodes.values()].map(
        ({ spec, sites, placements }): MapNodeSpec => ({
          ...spec,
          sites: [...sites],
          placements: [...placements],
        })
      ),
    };
  }

  private recordAssert(pass: boolean, actionPath: string, message: string): void {
    if (pass) {
      this.assertionsPassed++;
      return;
    }
    this.assertionsFailed++;
    // A failure during teardown is cascade, not a real fault.
    if (!this.root.signal.aborted) {
      this.recordFault(actionPath, `assertion failed: ${message}`);
    }
  }

  /** Tear the whole run down (aborts the root, cascading to every node). Idempotent. */
  cancel(): void {
    this.teardown("cancelled");
  }

  /**
   * The sole teardown path: `open → closing`, narrate the reason once, abort the root
   * (cascading to every node — procs killed, waits unblocked, daemons stopped). Later
   * calls are no-ops. A single grace timer guarantees finalize even if a node's cleanup
   * wedges after its proc is already dead, so the run always writes its log.
   */
  teardown(reason: string): void {
    if (this.phase !== "open") return;
    this.phase = "closing";
    this.narrate(`tearing down · ${reason}`);
    this.root.cancel();
    // Not unref'd: it must hold the process alive long enough to finalize.
    this.graceTimer = setTimeout(() => {
      this.teardownGrace.resolve(); // break drive()'s wait on a node that won't settle
      void this.finalize(); // …and finalize even if drive() was never reached (hung body)
    }, ExecutionTree.graceMs);
  }

  /** An escaped throw/rejection: log it, record it (unless already tearing down), tear down. */
  private onFatal(kind: string, error: unknown): void {
    this.store.append({
      nodeId: "process",
      path: "process",
      level: "error",
      source: kind,
      message: messageOf(error),
    });
    if (!this.root.signal.aborted) this.recordFault(kind, error);
    this.teardown(kind);
  }

  /** Run the `om` body as the root node, then drive to finalize. */
  async runRoot(body: Exec<object, unknown, unknown>): Promise<void> {
    this.narrate(`run started · ${this.folder.name()}`);
    this.consoleCapture.install();
    // `on`, not `once`: SIGINT must stay caught for the life of the run so it can't
    // fall through to Node's hard-kill default before finalize writes the log.
    process.on("SIGINT", this.onSigint);
    process.on("uncaughtException", this.onUncaught);
    process.on("unhandledRejection", this.onUnhandled);
    this.streaming = this.rawStream.run(this.store);
    const supervisor = activeSupervisor();
    if (supervisor) {
      // First, so the folder is known even when the body takes the whole process down.
      supervisor.started(this.folder.path());
      // Supervised: the supervisor owns the terminal. Forward every entry up the channel
      // instead of rendering, and tear down on its cancel request.
      supervisor.onCancel(() => this.cancel());
      this.forwarding = (async () => {
        for await (const entry of this.store.subscribe({ replay: true })) supervisor.log(entry);
      })();
    } else {
      // Bare: live, curated milestones to the terminal — a single in-place status line on a TTY.
      // Straight to process.stdout, which patch-console doesn't intercept (no capture feedback).
      this.liveRendering = new LiveRenderer(process.stdout).run(this.store);
    }

    const rootPromise = currentNode.run(this.root, () => this.root.run(body, []));
    this.trackNode(rootPromise);
    await rootPromise;
    // The body has returned. A long-lived run is "up" from here — its daemons keep it
    // open — and a supervisor that started it wants to know, because nothing else on the
    // channel distinguishes "still booting" from "up and driveable" before `settled`.
    if (supervisor) supervisor.up(this.verdictOk(), this.folder.path());

    await this.drive();
    await this.finalize();
  }

  /**
   * Track a launched node's `run()` promise until it settles (drives `drive()`'s
   * wait). `run()` itself never rejects — the node's own constructor already
   * swallows its settled rejection (via the private field, not the `.result` getter,
   * so it doesn't mark the node observed and defeat the unobserved-failure check).
   */
  private trackNode(promise: Promise<void>): void {
    const tracked = promise.finally(() => this.unsettled.delete(tracked));
    this.unsettled.add(tracked);
  }

  private async drive(): Promise<void> {
    // Drain every launched node. Teardown aborts them (procs reaped, waits unblocked),
    // so they settle and this returns. The grace timer resolves `teardownGrace` if a
    // node's own cleanup wedges — the OS process is already dead by then.
    while (this.unsettled.size > 0) {
      const graced = await Promise.race([
        Promise.allSettled([...this.unsettled]).then(() => false),
        this.teardownGrace.promise.then(() => true),
      ]);
      if (graced) break;
    }
  }

  private finalize(): Promise<void> {
    if (!this.finalizing) this.finalizing = this.finalizeOnce();
    return this.finalizing;
  }

  private async finalizeOnce(): Promise<void> {
    if (this.phase === "open") this.teardown("completed");
    this.phase = "closed";
    if (this.graceTimer) clearTimeout(this.graceTimer);
    // Reap any Windows grandchild a mashed Ctrl+C orphaned before killTree could reach it
    // (no-op elsewhere, and when nothing was tracked).
    procRegistry.sweep();
    this.narrate("finished");
    this.store.close();
    await this.streaming;
    await this.liveRendering;
    await this.forwarding;
    await this.rewriting;
    // A live rewrite that could not replace the file (Windows: someone had it open) is done
    // again now the stream is closed; if that fails too, the run says so.
    if (this.rawDirty && !(await this.rawStream.rewrite(this.store.entries()))) {
      this.recordFault("redaction", "raw.jsonl could not be rewritten after a late ctx.secret");
    }
    // Every file the om left in the folder, before omkit writes its own beside them.
    const omFiles = await this.runFiles.scanOmFiles();

    const flat = this.registry.map((node) => this.nodeView(node));
    const entries = this.store.entries();
    const at = (name: string): string => path.join(this.folder.path(), name);
    const assertSummary = `⊨ ${this.assertionsPassed} passed · ⊭ ${this.assertionsFailed} failed`;
    const summary = this.summaryLines(at, assertSummary);
    await writeNodeLogs(flat, entries, summary);
    await writeRollup(at("events.log"), flat, entries, (e) => e.level === "event");
    await writeRollup(at("asserts.log"), flat, entries, (e) => e.level === "assert", assertSummary);
    await writeRollup(at("snapshots.log"), flat, entries, (e) => e.level === "snapshot");
    await writeRollup(at("artifacts.log"), flat, entries, (e) => e.level === "artifact");
    if (this.proofs.length > 0) {
      await writeRollup(at("proofs.log"), flat, entries, (e) => e.level === "proof");
    }
    // The canary: omkit writes its own files redacted, so a secret in one is a path it missed.
    for (const hit of await this.runFiles.canary(omFiles, this.canaryForms())) {
      this.recordMissed(hit);
    }
    // Every projection is made (and any token format in it counted) before strict mode reads
    // the hits; projections are cached, so the next call only picks up the new faults.
    this.runView();
    this.recordStrictFaults();
    // result.json and report.html are omkit's too: a secret in one is taken out as they are
    // written. On a hit they are written again, now with the failure in them.
    const missed = await this.writeVerdict(at, entries);
    if (missed.length > 0) {
      for (const hit of missed) this.recordMissed(hit);
      await this.writeVerdict(at, entries);
    }

    // Only now let go of the process hooks — a Ctrl+C during the writes must still be
    // caught (as a no-op) so it can't fall through to Node's kill-without-log default.
    process.off("SIGINT", this.onSigint);
    process.off("uncaughtException", this.onUncaught);
    process.off("unhandledRejection", this.onUnhandled);
    this.consoleCapture.uninstall();
    ExecutionTree.current = null;
    const supervisor = activeSupervisor();
    // Forward the same recap block the bare run prints to its terminal, so a supervising
    // frontend (the ink console) can show it verbatim — see printSummary.
    if (supervisor) supervisor.settled(this.verdictOk(), this.folder.path(), summary);
    else this.printSummary(summary);
    if (!this.verdictOk()) process.exitCode = 1;
  }

  /**
   * `result.json` and `report.html`, from the run as it stands, with the canary over both. Returns
   * the secrets it found and took out.
   */
  private async writeVerdict(
    at: (name: string) => string,
    entries: readonly LogEntry[]
  ): Promise<SecretHit[]> {
    const plain = this.runView();
    // Finding the map's code is best effort — a parser failure must not cost the run its record.
    const run = await withMapCode(plain, this.originalLog).catch((e: unknown) => {
      this.originalLog(mapCodeFailure(e));
      return plain;
    });
    await writeResult(at("result.json"), run);
    const forms = this.canaryForms();
    const missed = await this.runFiles.search([at("result.json")], forms);
    // The page also carries fixed code (d3, its scripts), whose words can end up in the run's own
    // text too: a form found in that code says nothing, so the page is not searched for it.
    const code = forms.length > 0 && (await reportTemplate().catch(() => null));
    const pageForms = code ? forms.filter((f) => !code.includes(f.bytes)) : forms;
    // The page is a convenience over the record above — a failure to build it must not
    // cost the run its verdict, its exit code, or its other files.
    try {
      await writeReport(at("report.html"), {
        name: this.name,
        folder: this.folder.path(),
        run,
        entries,
        artifacts: this.curatedArtifactsWithNode(),
        redact: (text, where) => this.redactor.text(text, { where }),
        redactJson: (text) => redactJsonText(text, this.redactor),
        // the page is packed, so it is searched before it is written
        check: (text) => {
          const { hit, text: clean } = this.runFiles.searchUnwritten(
            at("report.html"),
            text,
            pageForms
          );
          if (hit) missed.push(hit);
          return clean;
        },
      });
    } catch (e) {
      this.originalLog(
        `omkit: report.html not written — ${e instanceof Error ? e.message : String(e)}`
      );
    }
    return missed;
  }

  /**
   * What the canary looks for: every registered form, minus those that also appear in text
   * omkit writes without recording it — where the run lives (its folder, the om's name, the
   * files that define its nodes, the ids made from their names), what the code says about
   * itself (descriptions, schemas, trajectories, the map), file names, and the report's fixed
   * copy. A form found there can't be told apart from it in omkit's files, so it isn't a miss.
   * It is still masked wherever the run's data carries it.
   */
  private canaryForms(): ReturnType<Redactor["forms"]> {
    const parts: string[] = [this.folder.path(), this.name, process.cwd()];
    for (const node of this.registry) {
      parts.push(node.id, node.path, node.definedAt ?? "", node.calledAt ?? "");
      const { description, mcp, inputSchema } = this.metaView(node);
      parts.push(JSON.stringify({ description, mcp, inputSchema }));
    }
    parts.push(JSON.stringify([...this.trajectories.values()]));
    parts.push(JSON.stringify(this.runMap() ?? null));
    parts.push(JSON.stringify(this.runFiles.summary()));
    for (const { file } of this.artifactStore.all()) parts.push(file);
    const redactions = this.redactionSummary();
    parts.push(...redactionBanners(redactions), ...redactionWarnings(redactions));
    const unrecorded = parts.join("\n");
    return this.redactor.forms().filter((f) => !unrecorded.includes(f.bytes.toString("utf8")));
  }

  /** A registered secret in one of omkit's own files: named by file and label, never value. */
  private recordMissed(hit: SecretHit): void {
    this.recordFault(
      "redaction",
      `redaction missed a registered secret in ${hit.file} (${hit.label})`
    );
  }

  /**
   * The end-of-run recap: the run folder, sibling log paths, and the assert tally.
   * Shared verbatim between the terminal (via {@link printSummary}) and the tail of
   * `main.log` (as the footer passed to `writeNodeLogs`), so both close the same way.
   */
  private summaryLines(at: (name: string) => string, assertSummary: string): string[] {
    return [
      `om → ${this.folder.path()}`,
      `  main log  → ${at("main.log")}`,
      `  events    → ${at("events.log")}`,
      `  asserts   → ${at("asserts.log")}   ${assertSummary}`,
      `  snapshots → ${at("snapshots.log")}`,
      `  artifacts → ${at("artifacts.log")}`,
      // Only a run that proved a trajectory has a proofs.log — most runs never prove one.
      ...(this.proofs.length > 0 ? [`  proofs    → ${at("proofs.log")}`] : []),
      `  report    → ${at("report.html")}`,
    ];
  }

  /** The recap to the terminal (files are already written). */
  private printSummary(lines: readonly string[]): void {
    const term = this.originalLog;
    term("");
    for (const line of lines) term(line);
  }

  private verdictOk(): boolean {
    return this.faults.length === 0;
  }

  private nodeView(
    node: ActionRun,
    records: ReadonlyMap<string, NodeRecord> = new Map()
  ): NodeView {
    const { links = [], events = [] } = records.get(node.id) ?? {};
    const own = this.nodeProjection(node);
    return {
      id: node.id,
      uuid: node.uuid,
      name: own.name,
      definedAt: node.definedAt,
      ...(node.calledAt === undefined ? {} : { calledAt: node.calledAt }),
      path: node.path,
      parentId: node.parentId,
      tags: own.tags,
      args: own.args,
      status: node.status,
      ...(node.cached ? { cached: true as const } : {}),
      startedAt: node.startedAt,
      endedAt: node.endedAt,
      duration: node.duration,
      logFile: this.logFile(node.path),
      ...this.metaView(node),
      ...own.value,
      ...(links.length ? { links } : {}),
      ...(events.length ? { events } : {}),
      children: node.children.map((child) => this.nodeView(child, records)),
    };
  }

  /** What a node holds of the run's data — name, tags, args, value — redacted, once. */
  private nodeProjection(node: ActionRun): {
    name: string;
    tags: string[];
    args: unknown[];
    value: Pick<NodeView, "value" | "valueNote">;
  } {
    return this.once(`node:${node.id}`, () => {
      const info = { where: "args" as const, nodeId: node.id };
      const value = valueView(node.value);
      return {
        name: this.redactor.text(node.name, { where: "value", nodeId: node.id }),
        tags: node.tags.map((t) => this.redactor.text(t, { where: "value", nodeId: node.id })),
        // The root never has args passed to `run()`; its own are resolved mid-body.
        args: (node.parentId === null ? this.rootArgs : node.args).map((a) =>
          this.redactor.value(argView(a), info)
        ),
        value: this.redactor.value(value, { where: "value", nodeId: node.id }),
      };
    });
  }

  /**
   * The node's self-description, projected for the record. The root's comes from the om
   * builder; a child's from its action definition. The args schema is converted here, once per
   * definition, so a step launched a thousand times converts its schema once.
   */
  private metaView(
    node: ActionRun
  ): Pick<NodeView, "description" | "mcp" | "inputSchema" | "kind" | "proof"> {
    const meta =
      node.parentId === null
        ? { description: this.description, mcp: this.mcp, describeArgs: node.meta?.describeArgs }
        : node.meta;
    if (!meta) return {};
    let inputSchema: unknown;
    if (meta.describeArgs) {
      if (!this.schemaCache.has(meta.describeArgs)) {
        this.schemaCache.set(meta.describeArgs, meta.describeArgs().inputSchema);
      }
      inputSchema = this.schemaCache.get(meta.describeArgs);
    }
    return {
      ...(meta.description === undefined ? {} : { description: { ...meta.description } }),
      ...(meta.mcp === undefined ? {} : { mcp: { ...meta.mcp } }),
      ...(inputSchema === undefined ? {} : { inputSchema }),
      ...("inline" in meta && meta.inline ? { kind: "intent" as const } : {}),
      ...("proof" in meta && meta.proof ? this.proofMeta(node, meta.proof) : {}),
    };
  }

  /** A proof node's record — its asserts carry their messages, so it is redacted, once. */
  private proofMeta(
    node: ActionRun,
    proof: NonNullable<NonNullable<ActionRun["meta"]>["proof"]>
  ): Pick<NodeView, "kind" | "proof"> {
    return {
      kind: "proof",
      proof: this.once(`proof-meta:${node.id}`, () =>
        this.redactor.leaves(proof, { where: "value", nodeId: node.id })
      ),
    };
  }

  /** Test seam: the projected run view (same object written to result.json). */
  runViewForTest(): RunView {
    return this.runView();
  }

  /** Test seam: the run's curated artifacts. */
  artifactsForTest(): readonly ArtifactRecord[] {
    return this.artifactStore.all();
  }

  /** Test seam: every log entry recorded for this run. */
  entriesForTest(): readonly LogEntry[] {
    return this.store.entries();
  }

  private runView(): RunView {
    const value = this.once("root-value", () =>
      this.redactor.value(serialisable(this.root.value), { where: "value", nodeId: "main" })
    );
    const map = this.runMap();
    const records = nodeRecords(
      this.store.entries(),
      this.registry.map((n) => ({ id: n.id, childStarts: n.children.map((c) => c.startedAt) }))
    );
    return {
      ok: this.faults.length === 0,
      failures: this.faults.map((f, i) =>
        this.once(`fault:${i}`, () => this.redactor.leaves(f, { where: "failure" }))
      ),
      ...(this.warnings.size > 0 ? { warnings: this.warningViews() } : {}),
      assertions: { passed: this.assertionsPassed, failed: this.assertionsFailed },
      startedAt: this.root.startedAt,
      endedAt: this.root.endedAt,
      duration: this.root.duration,
      rawStream: this.rawStreamPath(),
      root: this.nodeView(this.root, records),
      artifacts: this.curatedArtifacts(),
      trajectories: [...this.trajectories.values()],
      proofs: this.proofs.map((p, i) =>
        this.once(`proof:${i}`, () => this.redactor.leaves(p, { where: "value" }))
      ),
      ...(map === undefined ? {} : { map }),
      ...(value === undefined ? {} : { value }),
      redactions: this.redactionSummary(),
    };
  }

  /** The `redactions` block of `result.json`: counts and sites, never values. */
  private redactionSummary(): RedactionSummary {
    const { known, keys, patterns, plugins, patternHits } = this.redactor.counts();
    return {
      known,
      keys,
      patterns,
      plugins,
      patternHits,
      files: this.runFiles.summary(),
    };
  }

  /**
   * In strict mode, a token format matching anywhere fails the run: something reached the
   * record that nobody registered. One fault per rule, naming where it first matched; and one
   * per binary file that holds a registered secret, which redaction can't change.
   */
  private recordStrictFaults(): void {
    if (!this.strict) return;
    const byRule = new Map<string, { count: number; node?: string; sequence?: number }>();
    for (const hit of this.redactor.counts().patternHits) {
      const seen = byRule.get(hit.rule);
      if (seen) seen.count++;
      else byRule.set(hit.rule, { count: 1, node: hit.node, sequence: hit.sequence });
    }
    for (const [rule, { count, node, sequence }] of byRule) {
      const where =
        node === undefined
          ? ""
          : ` (first in ${node}${sequence === undefined ? "" : ` at sequence ${sequence}`})`;
      this.recordFault(
        "redaction",
        `strict: pattern rule ${rule} matched ${count} time(s)${where} — register the value with ctx.secret() or mark it with secret(...)`
      );
    }
    for (const { file, label } of this.runFiles.flaggedFiles()) {
      this.recordFault("redaction", `strict: ${file} contains the registered secret ${label}`);
    }
  }

  /**
   * The run's curated artifacts, keyed by `(nodeId, name)`: one action re-registering
   * a name (e.g. re-labelling the same file after regenerating it) updates that entry
   * in place rather than appending a second one, so `result.json` always reflects the
   * latest registration per name. Keying on the pair — not `name` alone — matters
   * because two *different* actions can independently choose the same name (two
   * screenshot steps both calling `ctx.artifact("screenshot", …)`); those describe two
   * distinct files and both must survive into `result.json`, not collapse into one.
   * Position follows first registration; `artifacts.log` (a chronological rollup, like
   * `events.log`/`asserts.log`) is unaffected either way and still lists every call.
   *
   * The pair is joined with `\0` — the same separator `omHash` uses, and for the same
   * reason: a step name may legitimately contain colons (`TSKB:root:watch:docs`) and an
   * artifact name is free-form, so any printable separator can be forged inside a key.
   */
  private curatedArtifacts(): readonly ArtifactView[] {
    return this.curatedArtifactsWithNode().map(({ nodeId: _nodeId, ...view }) => view);
  }

  /** {@link curatedArtifacts}, each still carrying the node that registered it (for the report). */
  private curatedArtifactsWithNode(): Array<ArtifactView & { nodeId: string }> {
    const byKey = new Map<string, ArtifactView & { nodeId: string }>();
    const clean = (text: string): string => this.redactor.text(text, { where: "value" });
    for (const [i, { name, file, description, mime, nodeId }] of this.artifactStore
      .all()
      .entries()) {
      byKey.set(
        `${nodeId}\0${name}`,
        this.once(`artifact:${i}`, () => ({
          name: clean(name),
          // A path is where the file is: masking it would point the record (and the report,
          // which reads the file to show it) at a file that doesn't exist.
          file,
          mime,
          ...(description === undefined ? {} : { description: clean(description) }),
          nodeId,
        }))
      );
    }
    return [...byKey.values()];
  }

  /**
   * Absolute `.log` path for a node — root is `main.log`, children drop the `main/`
   * prefix. One directory level per ancestor, mirroring the tree.
   *
   * Every `/` here is a level, and that holds only because ids are sanitised where they are
   * made (see `makeId`): a name that carried its own separators would be split here into
   * levels it never had, and the run folder would grow directories spelling out a command's
   * arguments. `fsSafe` stays as the second line of defence for anything that reaches a
   * segment by another route; it cannot be the first, since by this point a separator from a
   * name and a separator from the tree are the same character.
   */
  private logFile(nodePath: string): string {
    const rel = nodePath === "main" ? "main" : nodePath.slice("main/".length);
    const safe = rel.split("/").map(fsSafe).join(path.sep);
    return path.join(this.folder.path(), `${safe}.log`);
  }

  private rawStreamPath(): string {
    return path.join(this.folder.path(), "raw.jsonl");
  }

  private narrate(message: string): void {
    this.store.append({ nodeId: "run", path: "run", level: "run", source: "run", message });
  }
}

const messageOf = (error: unknown): string =>
  error instanceof Error ? (error.stack ?? error.message) : String(error);

/**
 * The value as `result.json` will carry it, or undefined when it cannot be carried. A
 * body may hand back anything — a capability handle, a cyclic object — and the run must
 * still write its record; a value that does not survive JSON is dropped, not fatal.
 */
/** A node's return value is recorded up to this many characters of JSON. */
const VALUE_CAP = 512 * 1024;

/**
 * What a node returned, for the record: the value itself when JSON can carry it and it fits,
 * otherwise a one-line note saying what it was — so "returned a Page" is still on the record.
 */
function valueView(value: unknown): Pick<NodeView, "value" | "valueNote"> {
  if (value === undefined) return {};
  const kind =
    value === null
      ? "null"
      : typeof value === "object"
        ? ((value as object).constructor?.name ?? "object")
        : typeof value;
  let text: string | undefined;
  try {
    text = JSON.stringify(value);
  } catch {
    text = undefined;
  }
  if (text === undefined) return { valueNote: `${kind} (not JSON)` };
  if (text.length > VALUE_CAP) {
    return {
      valueNote: `${kind}, ${Math.round(text.length / 1024)} KB of JSON — too large to record`,
    };
  }
  return { value: JSON.parse(text) as unknown };
}

/** Past this, one recorded arg is replaced by a note. Args repeat per node, so this sits well under {@link VALUE_CAP}. */
const ARG_CAP = 64 * 1024;

/**
 * One launch arg, for the record. Plain data is kept; a function, or anything built from a
 * class (an activity, a page, a client), is recorded as a short tag rather than walked, since
 * walking a live object can drag its whole graph in — an activity passed as an arg once
 * serialized to its entire tree. Whatever is still too large, or will not serialize, becomes
 * a note.
 */
function argView(arg: unknown): unknown {
  let text: string | undefined;
  try {
    text = JSON.stringify(arg, (_key, value: unknown) => liveTag(value) ?? value);
  } catch {
    return `[${kindOf(arg)} — not JSON]`;
  }
  if (text === undefined) return undefined;
  if (text.length > ARG_CAP) {
    return `[${kindOf(arg)}, ${Math.round(text.length / 1024)} KB of JSON — too large to record]`;
  }
  return JSON.parse(text) as unknown;
}

/** A tag for a function or a class instance — anything that is not plain data; undefined otherwise. */
function liveTag(value: unknown): string | undefined {
  if (typeof value === "function") return `[Function${value.name ? ` ${value.name}` : ""}]`;
  if (value === null || typeof value !== "object" || Array.isArray(value)) return undefined;
  if (value instanceof ActionRun) return `[Activity ${value.id}]`;
  const proto = Object.getPrototypeOf(value) as object | null;
  return proto === null || proto === Object.prototype ? undefined : `[${kindOf(value)}]`;
}

const kindOf = (value: unknown): string =>
  value === null
    ? "null"
    : typeof value === "object"
      ? ((value as object).constructor?.name ?? "object")
      : typeof value;

function serialisable(value: unknown): unknown {
  if (value === undefined) return undefined;
  try {
    return JSON.parse(JSON.stringify(value)) as unknown;
  } catch {
    return undefined;
  }
}

/** One landmark of the run's map, as merged across trajectories. */
interface MergedNode {
  readonly spec: Omit<MapNodeSpec, "sites" | "placements">;
  readonly sites: string[];
  readonly placements: string[];
}
