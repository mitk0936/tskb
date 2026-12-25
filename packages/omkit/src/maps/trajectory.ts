import { callerSite } from "../foundation/callsite.ts";
import {
  TRAJECTORY_INPUT,
  proofSinkOf,
  type EvidenceRecord,
  type MapNodeSpec,
  type MapSpec,
  type PathSpec,
  type ProofSink,
  type StepEnd,
  type StepSpec,
  type TrajectoryInput,
  type TrajectorySpec,
} from "../foundation/evidence.ts";
import { walkBoundaries } from "./boundary.ts";
import { isPlaced, type Landmark, type Placed } from "./landmark.ts";
import type { Map } from "./map.ts";

/** Phantom brand every flow carries, so a path's callback can return any of them. */
declare const FLOW: unique symbol;

/** What a path's callback returns: a flow, whatever it has seen. */
export interface AnyFlow {
  readonly [FLOW]?: true;
}

/**
 * One path's flow, written as a chain: `.from(x)` starts it, and each `.to(x, via?)` is the
 * next step, numbered in reading order. `via` says what kind of hop it is: a call
 * (`"POST /api/checkout"`), a response (`"201 Created"`) or an event (`"order.created"`). A later `.from(x)` restarts the flow at
 * a landmark already in this path. `Seen` is every landmark the path has reached so far.
 *
 * @experimental Part of the beta `omkit/maps` API; it may change between releases.
 */
export interface Flow<Ids extends string = string, Seen extends Placed = never> extends AnyFlow {
  /** Start the flow at `x`, or restart it at a landmark already in this path. */
  from<X extends [Seen] extends [never] ? Placed<Ids> : Seen>(x: X): Flow<Ids, Seen | X>;
  /** The next step, to `x`; `via` says how (`"POST /api/checkout"`, `"201 Created"`). */
  to<X extends Placed<Ids>>(x: X, via?: string): Flow<Ids, Seen | X>;
}

/** The optional half of `map.trajectory(...)`'s input. */
export interface TrajectoryOptions {
  /** What the use case is, in one sentence. */
  desc?: string;
  /** Further facts, shown with it. Free-form. */
  meta?: Readonly<Record<string, string>>;
}

/** A path proven in a run. */
export interface Proof {
  readonly trajectory: string;
  readonly path: string;
  /** The records, as `ctx.assert` / `ctx.snapshot` returned them. */
  readonly evidence: readonly EvidenceRecord[];
  /** Whether every assert in the evidence passed. */
  readonly ok: boolean;
  /** `file:line` of the `.proof(...)` call. */
  readonly provenAt?: string;
}

/**
 * One use case over the map (checkout, sign-up, a nightly import), as one or more paths: the
 * ways that use case can go, where the code branches (card accepted or declined, cache hit or
 * miss). A second use case is a second trajectory, not another path. Frozen: `.path(...)` returns a
 * new trajectory. Proven, a path at a time, inside a run with `.proof(path, records)`.
 *
 * `Paths` is the union of its path names, which is what `.proof` accepts.
 *
 * @experimental Part of the beta `omkit/maps` API; it may change between releases.
 */
export interface Trajectory<Ids extends string = string, Paths extends string = never> {
  readonly name: string;
  readonly desc?: string;
  readonly meta?: Readonly<Record<string, string>>;
  /** The map it is drawn on. */
  readonly map: Map<Ids>;
  /** `file:line` of the `map.trajectory(...)` call. */
  readonly definedAt?: string;
  readonly paths: readonly PathSpec[];
  /**
   * Add a path: one self-contained flow, another way this use case can go (a branch in the code,
   * or another route to the same outcome). Not a stage of the flow, and not another use case.
   *
   * ```ts
   * .path("card accepted", (p) => p
   *   .from(browser.customer)
   *   .to(browser.submit)
   *   .to(api.checkout, "POST /api/checkout"))
   * ```
   */
  path<const N extends string>(
    name: N,
    flow: (p: Flow<Ids>) => AnyFlow
  ): Trajectory<Ids, Paths | N>;
  /**
   * Prove path `path` with records from the current run: what `ctx.assert(...)` returns and
   * `ctx.snapshot(...)` resolves. The proof shows in the run as a node of its own. Changes
   * nothing about the run's verdict.
   */
  proof(path: Paths, records: readonly EvidenceRecord[]): Proof;
}

/** The id a landmark goes by in the run until finalize; code is told apart by its call site. */
function landmarkId(l: Landmark): string {
  return l.kind === "code" && l.definedAt !== undefined ? `${l.id}@${l.definedAt}` : l.id;
}

function stepEnd(p: Placed): StepEnd {
  const l = p.landmark;
  return { id: landmarkId(l), label: l.label, kind: l.kind, boundary: p.boundary };
}

/** Record one path's flow, checking each landmark as it comes. */
function recordPath(
  map: object,
  where: string,
  flow: (p: Flow) => AnyFlow
): { steps: StepSpec[]; used: Placed[] } {
  const steps: StepSpec[] = [];
  const used: Placed[] = [];
  const seen = new Set<string>();
  let current: Placed | undefined;
  const at = () => `${where}, step ${steps.length + 1}`;
  const check = (x: unknown): Placed => {
    if (!isPlaced(x)) {
      throw new Error(`${at()}: expected a landmark placed with map.at(…), got ${String(x)}`);
    }
    if (x.map !== map) throw new Error(`${at()}: ${x.landmark.label} is placed on another map`);
    const key = `${landmarkId(x.landmark)}@${x.boundary}`;
    if (!seen.has(key)) {
      seen.add(key);
      used.push(x);
    }
    return x;
  };
  const to = (x: unknown, via?: string) => {
    if (current === undefined) throw new Error(`${where} must start with .from(…)`);
    const from = current;
    const to = check(x);
    steps.push(
      Object.freeze({
        no: steps.length + 1,
        from: stepEnd(from),
        to: stepEnd(to),
        ...(via === undefined || via === "" ? {} : { via }),
      })
    );
    current = to;
    return recorder;
  };
  const recorder = {
    from(x: unknown) {
      if (current !== undefined) {
        const known =
          isPlaced(x) && seen.has(`${landmarkId(x.landmark)}@${x.boundary}`) && x.map === map;
        if (!known) {
          const label = isPlaced(x) ? x.landmark.label : String(x);
          throw new Error(`${at()}: from(${label}) is not earlier in this path`);
        }
        current = x as Placed;
        return recorder;
      }
      current = check(x);
      return recorder;
    },
    to,
  };
  flow(recorder as unknown as Flow);
  return { steps, used };
}

/** The whole map as plain data, for the run record. */
function mapSpecOf(map: Map<string>): MapSpec {
  const boundaries: MapSpec["boundaries"][number][] = [];
  walkBoundaries(map.boundaries, (b, parent) => {
    boundaries.push({
      id: b.id,
      ...(b.type === undefined ? {} : { type: b.type }),
      ...(b.desc === undefined ? {} : { desc: b.desc }),
      ...(b.meta === undefined ? {} : { meta: b.meta }),
      ...(b.definedAt === undefined ? {} : { definedAt: b.definedAt }),
      ...(parent === undefined ? {} : { parent }),
      children: b.children.map((c) => c.id),
    });
  });
  return { ...(map.definedAt === undefined ? {} : { definedAt: map.definedAt }), boundaries };
}

/** Every landmark the paths use, once by id, with the boundaries it is placed in. */
function nodesOf(used: readonly Placed[], site: string | undefined): MapNodeSpec[] {
  const out = new globalThis.Map<string, { spec: MapNodeSpec; placements: string[] }>();
  for (const p of used) {
    const l = p.landmark;
    const id = landmarkId(l);
    let entry = out.get(id);
    if (!entry) {
      entry = {
        spec: {
          id,
          label: l.label,
          kind: l.kind,
          ...(l.pattern === undefined ? {} : { pattern: l.pattern }),
          ...(l.desc === undefined ? {} : { desc: l.desc }),
          ...(l.meta === undefined ? {} : { meta: l.meta }),
          ...(l.definedAt === undefined ? {} : { definedAt: l.definedAt }),
          sites: site === undefined ? [] : [site],
          placements: [],
        },
        placements: [],
      };
      out.set(id, entry);
    }
    if (!entry.placements.includes(p.boundary)) entry.placements.push(p.boundary);
  }
  return [...out.values()].map(({ spec, placements }) => ({ ...spec, placements }));
}

/** The one run every record came from. Hand-made records, or records from two runs, are refused. */
function sinkOf(where: string, evidence: readonly unknown[]): ProofSink {
  if (evidence.length === 0) {
    throw new Error(`${where} needs at least one record from ctx.assert or ctx.snapshot`);
  }
  let sink: ProofSink | undefined;
  for (const record of evidence) {
    const own = proofSinkOf(record);
    if (own === undefined) {
      throw new Error(
        `${where}: evidence must be what ctx.assert(...) returns or ctx.snapshot(...) ` +
          `resolves inside a run, got ${String(record)}`
      );
    }
    if (sink !== undefined && own !== sink) {
      throw new Error(`${where}: every record must come from the same run`);
    }
    sink = own;
  }
  return sink!;
}

class TrajectoryImpl implements Trajectory<string, string> {
  readonly desc?: string;
  readonly meta?: Readonly<Record<string, string>>;
  readonly definedAt?: string;
  declare readonly [TRAJECTORY_INPUT]: TrajectoryInput;

  constructor(
    readonly name: string,
    options: TrajectoryOptions,
    readonly map: Map<string>,
    definedAt: string | undefined,
    readonly paths: readonly PathSpec[],
    private readonly used: readonly Placed[]
  ) {
    if (options.desc !== undefined) this.desc = options.desc;
    if (options.meta !== undefined) this.meta = Object.freeze({ ...options.meta });
    if (definedAt !== undefined) this.definedAt = definedAt;
    const trajectory: TrajectorySpec = {
      name,
      ...(this.desc === undefined ? {} : { desc: this.desc }),
      ...(this.meta === undefined ? {} : { meta: this.meta }),
      ...(definedAt === undefined ? {} : { definedAt }),
      paths,
    };
    const input: TrajectoryInput = {
      map: mapSpecOf(map),
      mapRef: map,
      nodes: nodesOf(used, definedAt),
      trajectory,
    };
    Object.defineProperty(this, TRAJECTORY_INPUT, { value: input, enumerable: false });
    Object.defineProperty(this, "used", { enumerable: false });
    Object.freeze(this);
  }

  path(name: string, flow: (p: Flow) => AnyFlow): Trajectory<string, string> {
    const where = `trajectory '${this.name}'`;
    if (typeof name !== "string" || name.trim() === "") {
      throw new Error(`${where}: path(name) requires a non-empty name`);
    }
    if (this.paths.some((p) => p.name === name)) {
      throw new Error(`${where}: path '${name}' is defined twice`);
    }
    const { steps, used } = recordPath(this.map, `${where}, path '${name}'`, flow);
    if (steps.length === 0) throw new Error(`${where}: path '${name}' needs at least one step`);
    const path: PathSpec = Object.freeze({
      no: this.paths.length + 1,
      name,
      steps: Object.freeze(steps),
    });
    const options = {
      ...(this.desc === undefined ? {} : { desc: this.desc }),
      ...(this.meta === undefined ? {} : { meta: this.meta }),
    };
    return new TrajectoryImpl(
      this.name,
      options,
      this.map,
      this.definedAt,
      Object.freeze([...this.paths, path]),
      [...this.used, ...used]
    );
  }

  proof(path: string, records: readonly EvidenceRecord[]): Proof {
    if (!this.paths.some((p) => p.name === path)) {
      const names = this.paths.map((p) => p.name).join(", ");
      throw new Error(`trajectory '${this.name}' has no path '${path}' (paths: ${names})`);
    }
    const sink = sinkOf(`trajectory '${this.name}'.proof('${path}')`, records);
    const evidence = Object.freeze([...records]);
    const provenAt = callerSite();
    sink({
      ...this[TRAJECTORY_INPUT],
      path,
      ...(provenAt === undefined ? {} : { provenAt }),
      evidence,
    });
    return Object.freeze({
      trajectory: this.name,
      path,
      evidence,
      ok: evidence.every((r) => r.kind !== "assert" || r.passed),
      ...(provenAt === undefined ? {} : { provenAt }),
    });
  }
}

/** A trajectory with no paths yet, on `map`. `definedAt` is the user's `map.trajectory(...)` line. */
export function makeTrajectory(
  map: Map<string>,
  name: string,
  options: TrajectoryOptions,
  definedAt: string | undefined
): Trajectory<string, never> {
  if (typeof name !== "string" || name.trim() === "") {
    throw new Error("trajectory(name) requires a non-empty name");
  }
  return new TrajectoryImpl(name, options, map, definedAt, Object.freeze([]), []) as never;
}
