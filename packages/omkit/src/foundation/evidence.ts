import type { Pattern } from "./pattern.ts";

/**
 * Evidence records and proofs — plain shapes shared by `core` (which makes records and stores
 * proofs) and `maps` (which proves trajectories with them). Kept in foundation so neither has
 * to import the other.
 */

/** What `ctx.assert(condition, message)` returns: the assertion as the run recorded it. */
export interface AssertRecord {
  readonly kind: "assert";
  readonly message: string;
  readonly passed: boolean;
  /** The node that asserted (attribution id) and its execution path. */
  readonly nodeId: string;
  readonly path: string;
  /** The timeline entry's run-global sequence — its exact place in `raw.jsonl`. */
  readonly sequence: number;
  /** `file:line` of the `assert` call, when the stack had one. */
  readonly site?: string;
}

/** What `ctx.snapshot(name, value)` resolves: the snapshot as the run recorded it. */
export interface SnapshotRecord {
  readonly kind: "snapshot";
  readonly name: string;
  /** Absolute path to the snapshot's JSON file. */
  readonly file: string;
  readonly nodeId: string;
  readonly path: string;
  readonly sequence: number;
  /** `file:line` of the `snapshot` call, when the stack had one. */
  readonly site?: string;
}

/** A record a trajectory can be proven with. */
export type EvidenceRecord = AssertRecord | SnapshotRecord;

/** One end of a step, as serialized: a placed landmark. */
export interface StepEnd {
  /** The landmark's id in the run (re-keyed to its declaration at finalize, for code). */
  readonly id: string;
  readonly label: string;
  /** `"code"`, or the concept's type. */
  readonly kind: string;
  /** The boundary it is placed in. */
  readonly boundary: string;
}

/** One step of a path: numbered 1..n in reading order. */
export interface StepSpec {
  readonly no: number;
  readonly from: StepEnd;
  readonly to: StepEnd;
  /** How: `"POST /api/checkout"`, `"INSERT"`, `"order.created"`. */
  readonly via?: string;
}

/** One path of a trajectory: a self-contained flow, numbered 1..n in the order written. */
export interface PathSpec {
  readonly no: number;
  readonly name: string;
  readonly steps: readonly StepSpec[];
}

/** A trajectory, as serialized: a product flow over the map, as alternative paths. */
export interface TrajectorySpec {
  readonly name: string;
  readonly desc?: string;
  readonly meta?: Readonly<Record<string, string>>;
  /** `file:line` of the `map.trajectory(...)` call. */
  readonly definedAt?: string;
  readonly paths: readonly PathSpec[];
}

/**
 * What a code node resolved to: the declaration's site, file, and symbol. Together the nodes'
 * `file`s rebuild the folder → module → class → member structure of a boundary.
 */
export interface NodeCode {
  /** `file:line` of the declaration. */
  readonly site: string;
  /** Absolute path to the declaring module. */
  readonly file: string;
  readonly line: number;
  /** The declared name — `finalize` for a method, the file's name for a whole module. */
  readonly symbol: string;
  /**
   * What the declaration is: `function`, `class`, `method`, `getter`, `property`, `const`,
   * `variable`, `module`, or — for an `action(...)` / `om(...)` value — `action` / `om`.
   */
  readonly symbolKind: string;
  /** The class a member belongs to. */
  readonly container?: string;
  /** The pattern the class's name says it is (`OrderFacade`); absent when it says none. */
  readonly containerPattern?: Pattern;
  /** The first sentence of the declaration's JSDoc. */
  readonly doc?: string;
}

/** A boundary of the map, as serialized: what it is, and where it sits in the nesting. */
export interface MapBoundarySpec {
  readonly id: string;
  readonly type?: string;
  readonly desc?: string;
  readonly meta?: Readonly<Record<string, string>>;
  /** `file:line` of the `Boundary(...)` call. */
  readonly definedAt?: string;
  /** The id of the boundary that holds this one; absent for a top-level boundary. */
  readonly parent?: string;
  /** The ids of the boundaries nested directly inside this one, in order. */
  readonly children: readonly string[];
}

/** The map a run draws through, as serialized: every boundary, parents before children. */
export interface MapSpec {
  /** `file:line` of the `Map(...)` call. */
  readonly definedAt?: string;
  readonly boundaries: readonly MapBoundarySpec[];
}

/** A landmark the run's trajectories pass through, as serialized: one per id, wherever placed. */
export interface MapNodeSpec {
  readonly id: string;
  readonly label: string;
  /** `"code"`, or the concept's type. */
  readonly kind: string;
  /**
   * The pattern it is drawn as: the one the landmark names, else, once the run finalizes, the one
   * its code's name or type says. Absent when neither does.
   */
  readonly pattern?: Pattern;
  readonly desc?: string;
  readonly meta?: Readonly<Record<string, string>>;
  /** `file:line` of the `Code(...)` / `Concept(...)` call. */
  readonly definedAt?: string;
  /** `file:line` of each `map.trajectory(...)` call the landmark appeared in, first seen first. */
  readonly sites: readonly string[];
  /** The boundaries the landmark is placed in, first seen first. */
  readonly placements: readonly string[];
  /**
   * Where the code lives, and what it is: read statically from the `Code<T>` type argument when
   * the run finalizes. Absent for a concept, or code that could not be followed.
   */
  readonly code?: NodeCode;
}

/**
 * A trajectory as handed to the run: the map it is drawn on, the landmarks it passes through,
 * and its paths. Serializable, except `mapRef`.
 */
export interface TrajectoryInput {
  readonly map: MapSpec;
  /** The map object itself: how the run tells one map from another (by identity). */
  readonly mapRef: object;
  /** The landmarks the trajectory passes through, each once. */
  readonly nodes: readonly MapNodeSpec[];
  readonly trajectory: TrajectorySpec;
}

/**
 * The key a trajectory value keeps its {@link TrajectoryInput} under, so `core` can read an om's
 * listed trajectories without importing `maps`.
 */
export const TRAJECTORY_INPUT: unique symbol = Symbol("omkit.trajectoryInput");

/** The input a trajectory value carries, or `undefined` for anything else. */
export function trajectoryInputOf(x: unknown): TrajectoryInput | undefined {
  if (x === null || typeof x !== "object") return undefined;
  const input = (x as { [TRAJECTORY_INPUT]?: unknown })[TRAJECTORY_INPUT];
  return input !== null && typeof input === "object" ? (input as TrajectoryInput) : undefined;
}

/** A proof as handed to the run: a trajectory, the path proven, and the records. */
export interface ProofInput extends TrajectoryInput {
  /** The name of the path proven. */
  readonly path: string;
  /** `file:line` of the `.proof(...)` call. */
  readonly provenAt?: string;
  readonly evidence: readonly EvidenceRecord[];
}

/**
 * Where a record can send a proof. Every record a run hands out carries its run's sink under
 * this key (non-enumerable, so it never shows up in JSON) — the capability that lets
 * `trajectory.proof(path, records)` land in the run that produced them without `maps` importing
 * the engine, and without any global lookup.
 */
export const PROOF_SINK: unique symbol = Symbol("omkit.proofSink");

export type ProofSink = (proof: ProofInput) => void;

/** Attach `sink` to `record`, non-enumerably, and freeze it. */
export function withProofSink<R extends EvidenceRecord>(record: R, sink: ProofSink): R {
  Object.defineProperty(record, PROOF_SINK, { value: sink, enumerable: false });
  return Object.freeze(record);
}

/** The sink a record carries, if it came from a run. */
export function proofSinkOf(record: unknown): ProofSink | undefined {
  if (record === null || typeof record !== "object") return undefined;
  const sink = (record as { [PROOF_SINK]?: unknown })[PROOF_SINK];
  return typeof sink === "function" ? (sink as ProofSink) : undefined;
}
