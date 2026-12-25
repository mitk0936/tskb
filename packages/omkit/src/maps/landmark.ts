import { callerSite } from "../foundation/callsite.ts";
import { PATTERNS, type Pattern } from "../foundation/pattern.ts";

/**
 * What `Code<T>` accepts: functions, classes, and objects (a class member's type, a module's
 * namespace). Primitives are not code. `null` and `undefined` are let through so that a member
 * that may be unset (`private record: Seen | undefined`) can be named as `Cls["record"]`: `T` is
 * read for the declaration it names, not for its value.
 */
export type CodeTarget =
  | ((...args: never[]) => unknown)
  | (abstract new (...args: never[]) => unknown)
  | object
  | null
  | undefined;

/**
 * What a concept stands for. The listed types are suggestions; any string is accepted.
 */
export type ConceptType =
  | "actor"
  | "storage"
  | "external"
  | "event"
  | "message"
  | "ui"
  | "concept"
  | (string & {});

/** The options every landmark takes. */
export interface LandmarkOptions {
  /** What it is, in one sentence. For code, defaults to the declaration's JSDoc summary. */
  desc?: string;
  /** Further facts, shown with it. Free-form. */
  meta?: Readonly<Record<string, string>>;
  /**
   * The classic pattern it plays, which is what the map draws it as: a queue, a guard, a cache.
   * Code whose name says so (`orderQueue`, `isValid`, `handleSave`) needs none; `"plain"` is for
   * a name that says it wrongly.
   */
  pattern?: Pattern;
}

/**
 * Something a trajectory passes through: a piece of code (`Code<T>`) or anything else
 * (`Concept`). Frozen. It knows nothing about where it runs; `map.at(...)` places it.
 *
 * @experimental Part of the beta `omkit/maps` API; it may change between releases.
 */
export interface Landmark {
  /** What a reader sees. */
  readonly label: string;
  /**
   * How the run record refers to it until finalize: the label as a key for a concept,
   * `code:<key>` for code (re-keyed to its declaration when the run is written).
   */
  readonly id: string;
  /** `"code"`, or the concept's type. */
  readonly kind: string;
  readonly pattern?: Pattern;
  readonly desc?: string;
  readonly meta?: Readonly<Record<string, string>>;
  /** `file:line` of the `Code(...)` / `Concept(...)` call: where the report reads `T` from. */
  readonly definedAt?: string;
}

/** A label as a key: lowercase words joined by dashes. */
export function labelKey(label: string): string {
  const key = label
    .toLowerCase()
    .replace(/[^\p{L}\p{N}]+/gu, "-")
    .replace(/^-+|-+$/g, "");
  return key === "" ? label.trim() : key;
}

const LANDMARK: unique symbol = Symbol("omkit.landmark");

/** Whether `x` was made by {@link Code} or {@link Concept}. */
export function isLandmark(x: unknown): x is Landmark {
  return x !== null && typeof x === "object" && (x as { [LANDMARK]?: unknown })[LANDMARK] === true;
}

function make(
  label: string,
  kind: string,
  id: (key: string) => string,
  options: LandmarkOptions
): Landmark {
  if (typeof label !== "string" || label.trim() === "") {
    throw new Error("a landmark requires a non-empty label: it is how the landmark is named");
  }
  const { desc, meta, pattern } = options;
  if (pattern !== undefined && !PATTERNS.includes(pattern)) {
    throw new Error(
      `landmark '${label}': no pattern '${String(pattern)}' (patterns: ${PATTERNS.join(", ")})`
    );
  }
  const definedAt = callerSite();
  const landmark = {
    label,
    id: id(labelKey(label)),
    kind,
    ...(pattern === undefined ? {} : { pattern }),
    ...(desc === undefined ? {} : { desc }),
    ...(meta === undefined ? {} : { meta: Object.freeze({ ...meta }) }),
    ...(definedAt === undefined ? {} : { definedAt }),
  };
  Object.defineProperty(landmark, LANDMARK, { value: true, enumerable: false });
  return Object.freeze(landmark);
}

/**
 * A piece of code, named by its type alone. The code is never loaded: the run reads `T` from
 * this call's source line when it writes the record, and finds the declaration it names. So code
 * from another runtime (a browser bundle, another process) is fine with `import type`.
 *
 * ```ts
 * import type { OrderService } from "src/orders/service.js";
 * const place = Code<OrderService["place"]>("Place order");
 * ```
 *
 * `T` can be `typeof fn`, `Cls`, `Cls["member"]`, `typeof ns.fn`, `typeof import("…").X`, or a
 * same-file `type` alias of one of these. Call `Code` directly: wrapped in a helper, the type
 * argument the run reads is the helper's, not yours.
 *
 * @experimental Part of the beta `omkit/maps` API; it may change between releases.
 */
export function Code<T extends CodeTarget>(
  label: string,
  options: LandmarkOptions = {}
): Landmark & { readonly type?: T } {
  return make(label, "code", (key) => `code:${key}`, options);
}

/**
 * Anything a trajectory passes through that is not code: a person, a table, a third-party
 * service, an event.
 *
 * ```ts
 * const customer = Concept("Customer", { type: "actor" });
 * ```
 *
 * @experimental Part of the beta `omkit/maps` API; it may change between releases.
 */
export function Concept(
  label: string,
  options: LandmarkOptions & { type?: ConceptType } = {}
): Landmark {
  const { type, ...rest } = options;
  return make(label, type ?? "concept", (key) => key, rest);
}

/** The brand `map.at(...)` puts on what it returns. */
const PLACED: unique symbol = Symbol("omkit.placed");

/**
 * A landmark placed in a boundary of a map, by `map.at(id, { key: landmark })`. Its type carries
 * the boundary id and the key, which is how a path checks `.from(x)` at compile time.
 *
 * @experimental Part of the beta `omkit/maps` API; it may change between releases.
 */
export interface Placed<B extends string = string, K extends string = string> {
  readonly landmark: Landmark;
  readonly boundary: B;
  readonly key: K;
  /** The map it is placed on. */
  readonly map: object;
}

/** Whether `x` was made by `map.at(...)`. */
export function isPlaced(x: unknown): x is Placed {
  return x !== null && typeof x === "object" && (x as { [PLACED]?: unknown })[PLACED] === true;
}

/** Place every landmark of `group` in `boundary` of `map`, keyed as given. */
export function placeGroup(
  map: object,
  boundary: string,
  group: Readonly<Record<string, unknown>>
): Readonly<Record<string, Placed>> {
  const out: Record<string, Placed> = {};
  for (const [key, landmark] of Object.entries(group)) {
    if (!isLandmark(landmark)) {
      throw new Error(
        `at('${boundary}'): '${key}' is not a landmark: use Code<T>(…) or Concept(…)`
      );
    }
    const placed = { landmark, boundary, key, map };
    Object.defineProperty(placed, PLACED, { value: true, enumerable: false });
    out[key] = Object.freeze(placed);
  }
  return Object.freeze(out);
}
