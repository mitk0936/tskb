import { callerSite } from "../foundation/callsite.ts";
import {
  assertUniqueIds,
  walkBoundaries,
  type Boundary,
  type IdsOf,
  type UniqueIds,
} from "./boundary.ts";
import { placeGroup, type Landmark, type Placed } from "./landmark.ts";
import { makeTrajectory, type Trajectory, type TrajectoryOptions } from "./trajectory.ts";

/**
 * One map of a project: where things run, as nested boundaries, each with an id unique across
 * the map. Frozen. `Ids` is the union of every boundary id, nested ones included.
 *
 * @experimental Part of the beta `omkit/maps` API; it may change between releases.
 */
export interface Map<Ids extends string = string> {
  /** The top-level boundaries, in the order given. */
  readonly boundaries: readonly Boundary[];
  /** `file:line` of the `Map(...)` call. */
  readonly definedAt?: string;
  /** The boundary with id `id`. */
  boundary(id: Ids): Boundary;
  /** Every boundary, nested ones included, parents before their children. */
  all(): readonly Boundary[];
  /** The id of the boundary that holds `id`, or `undefined` for a top-level one. */
  parentOf(id: Ids): string | undefined;
  /**
   * Place landmarks in boundary `id`. Returns them keyed as given, each typed by its boundary
   * and key.
   *
   * ```ts
   * const api = ShopMap.at("api", {
   *   place: Code<OrderService["place"]>("Place order"),
   *   orders: Concept("orders table", { type: "storage" }),
   * });
   * ```
   */
  at<const B extends Ids, const G extends Readonly<Record<string, Landmark>>>(
    id: B,
    group: G
  ): { readonly [K in keyof G & string]: Placed<B, K> };
  /**
   * One use case over this map, as named paths: the ways it can go where the code branches.
   * Define it in a file of its own, in a `trajectory/` folder beside the actions for that use case.
   *
   * ```ts
   * export const Checkout = ShopMap.trajectory("Checkout", { desc: "A customer pays" })
   *   .path("card accepted", (p) => p.from(browser.customer).to(api.checkout));
   * ```
   */
  trajectory(name: string, options?: TrajectoryOptions): Trajectory<Ids, never>;
}

interface Entry {
  readonly boundary: Boundary;
  readonly parent: string | undefined;
}

/**
 * The project's map: nested boundaries, typically one per project, defined once and shared by
 * every trajectory.
 *
 * ```ts
 * export const ShopMap = Map(
 *   Boundary("browser", { type: "application" }),
 *   Boundary("cloud", { type: "environment" }, [
 *     Boundary("api", { type: "service" }),
 *     Boundary("database", { type: "database" }),
 *   ]),
 * );
 * ```
 *
 * @experimental Part of the beta `omkit/maps` API; it may change between releases.
 */
export function Map<const B extends readonly Boundary[]>(
  ...boundaries: B & UniqueIds<never, B>
): Map<IdsOf<B[number]>> {
  const roots = boundaries as readonly Boundary[];
  const definedAt = callerSite();
  assertUniqueIds(roots);
  const index = new globalThis.Map<string, Entry>();
  walkBoundaries(roots, (boundary, parent) => index.set(boundary.id, { boundary, parent }));
  const all = Object.freeze([...index.values()].map((e) => e.boundary));
  const entry = (id: string): Entry => {
    const found = index.get(id);
    if (!found) throw new Error(`the map has no boundary '${id}'`);
    return found;
  };
  const map: Map = Object.freeze({
    boundaries: Object.freeze([...roots]),
    ...(definedAt === undefined ? {} : { definedAt }),
    boundary: (id: string) => entry(id).boundary,
    all: () => all,
    parentOf: (id: string) => entry(id).parent,
    at: (id: string, group: Readonly<Record<string, Landmark>>) => {
      if (!index.has(id)) throw new Error(`no boundary '${id}' in the map`);
      return placeGroup(map, id, group) as never;
    },
    // `callerSite()` is called here, in this module, so it names the user's line.
    trajectory: (name: string, options: TrajectoryOptions = {}) =>
      makeTrajectory(map, name, options, callerSite()),
  });
  return map;
}
