import { callerSite } from "../foundation/callsite.ts";

/**
 * What a boundary stands for. The listed types are suggestions; any string is accepted, so a
 * project can name its own (`"vm"`, `"edge-function"`, …).
 */
export type BoundaryType =
  | "host"
  | "environment"
  | "process"
  | "application"
  | "service"
  | "database"
  | "container"
  | "runtime"
  | "worker"
  | "module"
  | (string & {});

/** The optional half of {@link Boundary}'s input. */
export interface BoundaryOptions {
  /** What kind of place this is: a host, a process, a service… */
  type?: BoundaryType;
  /** What the boundary is and what it is responsible for: the one sentence a reader needs. */
  desc?: string;
  /** Further facts, shown with it: `{ runs: "node", port: "3000" }`. Free-form. */
  meta?: Readonly<Record<string, string>>;
}

/** Phantom key carrying a boundary's ids in its type; never set at runtime. */
declare const IDS: unique symbol;

/**
 * A named place in the system (a host, a process, a service) that can hold others. Frozen.
 *
 * `Ids` is the union of this boundary's id and every id nested inside it: what lets a map reject
 * a duplicate at compile time and accept only its own ids.
 *
 * @experimental Part of the beta `omkit/maps` API; it may change between releases.
 */
export interface Boundary<Ids extends string = string> {
  /** The boundary's id: unique across the whole map, nested boundaries included. */
  readonly id: string;
  readonly type?: BoundaryType;
  readonly desc?: string;
  readonly meta?: Readonly<Record<string, string>>;
  readonly children: readonly Boundary[];
  /** `file:line` of the `Boundary(...)` call. */
  readonly definedAt?: string;
  readonly [IDS]?: Ids;
}

/** The ids a boundary (and everything inside it) holds, as a union of literals. */
export type IdsOf<B> = B extends Boundary<infer I> ? I : never;

/** The ids two unions share; a wide `string` on either side is never a clash. */
type Clash<A extends string, B extends string> = string extends A | B ? never : A & B;

/**
 * Checks `C`'s boundaries, left to right, against the ids already `Seen` and each other. Each
 * position is `unknown` (fine) or an error string, so a duplicate surfaces at the duplicate
 * argument as `… is not assignable to type '"boundary 'a' is defined twice"'`.
 */
export type UniqueIds<Seen extends string, C extends readonly unknown[]> = C extends readonly [
  infer H,
  ...infer T,
]
  ? readonly [
      [Clash<Seen, IdsOf<H>>] extends [never]
        ? unknown
        : `boundary '${Clash<Seen, IdsOf<H>>}' is defined twice`,
      ...UniqueIds<Seen | IdsOf<H>, T>,
    ]
  : readonly [];

/** Walk `roots` pre-order, calling `visit` with each boundary and its parent's id. */
export function walkBoundaries(
  roots: readonly Boundary[],
  visit: (b: Boundary, parent: string | undefined) => void,
  parent?: string
): void {
  for (const b of roots) {
    visit(b, parent);
    walkBoundaries(b.children, visit, b.id);
  }
}

/** Throws when two boundaries in the trees under `roots` share an id, naming both sites. */
export function assertUniqueIds(roots: readonly Boundary[]): void {
  const seen = new globalThis.Map<string, Boundary>();
  walkBoundaries(roots, (b) => {
    const first = seen.get(b.id);
    if (first) {
      throw new Error(
        `boundary '${b.id}' is defined twice ` +
          `(at ${first.definedAt ?? "an unknown site"} and ${b.definedAt ?? "an unknown site"})`
      );
    }
    seen.set(b.id, b);
  });
}

/**
 * Name a place in the system, with what it is and what it holds.
 *
 * ```ts
 * Boundary("cloud", { type: "environment" }, [
 *   Boundary("api", { type: "service", desc: "The shop's HTTP API" }),
 *   Boundary("database", { type: "database" }),
 * ]);
 * ```
 *
 * @experimental Part of the beta `omkit/maps` API; it may change between releases.
 */
export function Boundary<const I extends string>(id: I, options?: BoundaryOptions): Boundary<I>;
export function Boundary<const I extends string, const C extends readonly Boundary[]>(
  id: I,
  children: C & UniqueIds<I, C>
): Boundary<I | IdsOf<C[number]>>;
export function Boundary<const I extends string, const C extends readonly Boundary[]>(
  id: I,
  options: BoundaryOptions,
  children: C & UniqueIds<I, C>
): Boundary<I | IdsOf<C[number]>>;
export function Boundary(
  id: string,
  second?: BoundaryOptions | readonly Boundary[],
  third?: readonly Boundary[]
): Boundary {
  if (typeof id !== "string" || id.trim() === "") {
    throw new Error("Boundary(id) requires a non-empty id");
  }
  const options: BoundaryOptions = Array.isArray(second) ? {} : ((second ?? {}) as BoundaryOptions);
  const children: readonly Boundary[] = Array.isArray(second) ? second : (third ?? []);
  const { type, desc, meta } = options;
  const definedAt = callerSite();
  const boundary: Boundary = Object.freeze({
    id,
    ...(type === undefined ? {} : { type }),
    ...(desc === undefined ? {} : { desc }),
    ...(meta === undefined ? {} : { meta: Object.freeze({ ...meta }) }),
    children: Object.freeze([...children]),
    ...(definedAt === undefined ? {} : { definedAt }),
  });
  assertUniqueIds([boundary]);
  return boundary;
}
