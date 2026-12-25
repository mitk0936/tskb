/**
 * Plain, serializable projections the `core` layer builds from the tree and hands
 * to the writers. Kept here (output) as data-only shapes so the writers never
 * import `core`.
 */
import type { MapNodeSpec, MapSpec, TrajectorySpec } from "../../foundation/evidence.ts";

/**
 * The one map the run's trajectories are drawn on, as projected into `result.json`: its
 * boundaries, whole, and every landmark the trajectories pass through, each once.
 */
export interface RunMap extends MapSpec {
  readonly nodes: readonly MapNodeSpec[];
}

/**
 * Something a node did to another one: called a method on its `.ref` (`ref`), waited on one of
 * its events (`once`), or cancelled it (`cancel`). Recorded on the node that did it.
 */
export interface LinkView {
  readonly op: "ref" | "once" | "cancel";
  /** Path of the other node. */
  readonly node: string;
  /** The called method (`ref`) or the awaited event (`once`). */
  readonly key?: string;
  /** `file:line` of the call. */
  readonly site?: string;
  readonly startedAt: number;
  readonly endedAt: number;
  /** Millis spent in it — the sum, when it is several folded into one. */
  readonly duration: number;
  /** `ok` | `failed` for a ref call; `fired` | `ended` | `failed` for a wait. */
  readonly outcome?: string;
  /** How many in a row this stands for, when more than one. */
  readonly count?: number;
  /** Its place in `raw.jsonl` — the first one's, when several. */
  readonly sequence: number;
}

/** An event a node emitted with `ctx.emit`. Its payload is in `raw.jsonl`, at `sequence`. */
export interface EventView {
  readonly key: string;
  /** `file:line` of the `emit` call. */
  readonly site?: string;
  readonly startedAt: number;
  /** When the last one was emitted; `startedAt` again for a single one. */
  readonly endedAt: number;
  /** How many in a row this stands for, when more than one. */
  readonly count?: number;
  readonly sequence: number;
}

export interface NodeView {
  readonly id: string;
  readonly uuid: string;
  readonly name: string;
  /** `file:line` where the action was defined (the `.run(...)` site); absent for the root. */
  readonly definedAt?: string;
  /** `file:line` of the call that launched this node; absent for the root. */
  readonly calledAt?: string;
  readonly path: string;
  readonly parentId: string | null;
  readonly tags: readonly string[];
  readonly args: readonly unknown[];
  readonly status: string;
  /** Set when `withCache` skipped the body because its inputs had not changed. */
  readonly cached?: true;
  readonly startedAt: number;
  readonly endedAt: number;
  readonly duration: number;
  /** Absolute path to this node's own `.log`. */
  readonly logFile: string;
  /** What the definition's `.describe()` said — its summary and any further props. */
  readonly description?: { readonly summary: string; readonly [prop: string]: unknown };
  /** The definition's `.mcp()` exposure; absent when it is not exposed. */
  readonly mcp?: { readonly mode: string };
  /** The definition's `.args()` schema as JSON Schema; absent without one. */
  readonly inputSchema?: unknown;
  /** What the node returned, when JSON can carry it; absent for `undefined` and for failures. */
  readonly value?: unknown;
  /** Why a returned value is not in {@link value}: what it was, and that it was too big or not JSON. */
  readonly valueNote?: string;
  /**
   * `"intent"` for an inline `intent(…)` (or deprecated `step(…)`), `"proof"` for a trajectory
   * path proven with `.proof(…)`; absent for an action launched from a definition.
   */
  readonly kind?: "intent" | "proof";
  /** For a proof node: the path it proved, whether it held, and its evidence. */
  readonly proof?: {
    readonly ok: boolean;
    readonly trajectory: string;
    readonly path: string;
    readonly evidence: readonly ProofEvidenceView[];
  };
  /** What the node did to others — ref calls, waits, cancels — in start order; absent when nothing. */
  readonly links?: readonly LinkView[];
  /** The events the node emitted, in order; absent when none. */
  readonly events?: readonly EventView[];
  readonly children: readonly NodeView[];
}

/** A curated artifact, as projected into `result.json`. Data-only — no core import. */
export interface ArtifactView {
  readonly name: string;
  /** Absolute path to the file. */
  readonly file: string;
  readonly description?: string;
  readonly mime: string;
}

/**
 * One piece of a proof's evidence, as projected into `result.json`: an assert by its message,
 * a snapshot by its file. `node` is the path of the node that recorded it; `sequence` is its
 * place in `raw.jsonl`.
 */
export type ProofEvidenceView =
  | {
      readonly assert: string;
      readonly passed: boolean;
      readonly node: string;
      readonly sequence: number;
      /** `file:line` of the `assert` call. */
      readonly site?: string;
    }
  | {
      readonly snapshot: string;
      readonly file: string;
      readonly node: string;
      readonly sequence: number;
      /** `file:line` of the `snapshot` call. */
      readonly site?: string;
    };

/** One path proven during the run (`trajectory.proof(path, records)`), as projected into `result.json`. */
export interface ProofView {
  readonly trajectory: string;
  readonly path: string;
  /** `file:line` of the `.proof(...)` call. */
  readonly provenAt?: string;
  /** Path of the proof's own node. */
  readonly node: string;
  /** Whether every assert in the evidence passed. */
  readonly ok: boolean;
  readonly evidence: readonly ProofEvidenceView[];
}

/**
 * What redaction did in a run, for `result.json`: counts only, never values. `patternHits`
 * says where a token format was masked — a value that reached the record without being
 * registered first.
 */
export interface RedactionSummary {
  readonly known: number;
  readonly keys: number;
  readonly patterns: number;
  readonly plugins: Readonly<Record<string, number>>;
  readonly patternHits: ReadonlyArray<{ rule: string; node?: string; sequence?: number }>;
  readonly files: {
    /** Text files in the run folder that were rewritten, relative to it. */
    readonly redacted: readonly string[];
    /** Binary files holding a registered secret, left unchanged. */
    readonly flagged: ReadonlyArray<{ file: string; label: string }>;
    /** Compressed archives, which a byte search cannot see into. */
    readonly unscanned: readonly string[];
    /** Registered artifacts outside the run folder (absolute), never modified. */
    readonly outside: readonly string[];
  };
}

/**
 * A start worth a look: omkit could not tie the step to one still at work, so its place in the
 * tree may mislead. It says nothing of the step's own outcome, and does not fail the run.
 */
export interface WarningView {
  /** Path of the step that was started — the first one, when several. */
  readonly action: string;
  readonly warning: string;
  /** `file:line` of the call that started it. */
  readonly site?: string;
  /** How many starts this line made that way, when more than one. */
  readonly count?: number;
}

export interface RunView {
  readonly ok: boolean;
  readonly failures: ReadonlyArray<{ action: string; error: string }>;
  /** Starts worth a look, one per line of code; absent when there are none. */
  readonly warnings?: readonly WarningView[];
  readonly assertions: { readonly passed: number; readonly failed: number };
  readonly startedAt: number;
  readonly endedAt: number;
  readonly duration: number;
  /** Absolute path to `raw.jsonl`. */
  readonly rawStream: string;
  readonly root: NodeView;
  /** Files the run labelled via `ctx.artifact`, in registration order. */
  readonly artifacts: readonly ArtifactView[];
  /** The trajectories the run draws: those the om listed, then those proven, each once. */
  readonly trajectories: readonly TrajectorySpec[];
  /** Paths proven during the run, in the order proven. */
  readonly proofs: readonly ProofView[];
  /** The map the trajectories are drawn on; absent when the run has none. */
  readonly map?: RunMap;
  /**
   * What the om body returned, when it returned something JSON can carry. Absent
   * otherwise — most bodies return nothing; an action host returns its action's result.
   */
  readonly value?: unknown;
  /** What redaction masked in this run. */
  readonly redactions: RedactionSummary;
}
