# omkit maps: Map, landmarks, trajectories, proofs

Supersedes `2026-12-08-omkit-maps-design.md` (the `RuntimeMap` / `.in()` / call-site trajectory POC).

## Why

omkit runs show what happened. Maps show what it means for the system, so that a developer builds
one stable mental picture of how the runtime is laid out and how each product flow is implemented.

- A project has **one map** (rarely two) of where things run: hosts, processes, services, databases.
- **Trajectories** are product flows (usually consumer flows) laid on that same map every time,
  each step anchored to an implementation landmark in the real codebase (type-only imports).
- **Proofs** connect a run to a trajectory path: the run's asserts and snapshots show that the
  path held.

## Goals

- A small, typed DSL: `Map`, `Boundary`, `Code`, `Concept`, `map.at`, `map.trajectory`, `.path`,
  `.from`, `.to`, `.returns`, `.emits`, `.proof`.
- Boundary ids, path names and in-path `.from()` targets are checked at compile time.
- One trajectory per use case and per file, landmarks and paths together, in a `trajectory/` folder beside the
  actions for that use case. Paths are the ways the use case can go (branches in the code), not stages and
  not other use cases.
- The report draws the map, lists every trajectory and path by name, and switches between them;
  proofs are visible nodes in the timeline and the flow diagram.
- `omkit init` writes a tsconfig whose `baseUrl` is the repo root, so oms and trajectories can
  `import type` from the codebase.

## Non-goals

- Static verification that the code really makes the calls a trajectory claims (later).
- Several maps in one run: a run still draws through one map (as today); a second map is refused.
- JSX syntax. TypeScript types every JSX expression as `JSX.Element`, so ids cannot be inferred
  from it; the builder below infers them.

## Anti-goals

- Writing the same id or landmark twice to get type safety.
- Loading the codebase's modules to name them: code landmarks are type-only.
- A full type-check when a run finalizes: code lookup stays syntactic (`refSource`).

## Approaches considered

1. JSX with generated id types (`.d.ts` codegen): rejected: build step, stale types.
2. JSX plus ids declared again in a global registry: rejected: every id written twice.
3. **Function-call builder shaped like JSX (chosen)**: exact literal inference, no build step.

Within (3), an object tree keyed by id was considered and rejected in favour of `Boundary(id, opts, children)`.
For trajectories, call-site trajectories (POC), branch callbacks and fan-out `.to([a, b])` were
considered and rejected: paths are self-contained linear flows that restart with `.from(x)`.

## API

### Map

```ts
import { Map, Boundary } from "omkit/maps";

export const ShopMap = Map(
  Boundary("customer-device", { type: "host", desc: "The shopper's phone or laptop" }, [
    Boundary("browser", { type: "application" }),
  ]),
  Boundary("cloud", { type: "environment" }, [
    Boundary("api", { type: "service", desc: "The shop's HTTP API", meta: { runs: "node" } }),
    Boundary("database", { type: "database" }),
  ]),
  Boundary("payment-provider", { type: "service" })
);
```

- `Boundary(id, options?, children?)`, also `Boundary(id, children)`. Options: `type`
  (open vocabulary, suggested: host, environment, process, application, service, database,
  container, runtime, worker, module), `desc`, `meta` (`Record<string, string>`).
- `Map(...boundaries)` returns `Map<Ids>`, where `Ids` is the union of every id, nested ones included.
  Ids are unique map-wide: compile error where the types can see it, always a runtime error that
  names both definition sites.
- Shadowing the built-in `Map` in the defining file is accepted (`globalThis.Map` if needed).
- `map.boundary(id)`, `map.all()`, `map.parentOf(id)`, `map.definedAt` remain.

### Landmarks

```ts
const api = ShopMap.at("api", {
  checkout: Code<CheckoutController["post"]>("Checkout endpoint", { desc: "POST /api/checkout" }),
  place: Code<OrderService["place"]>("Place order"),
});
const db = ShopMap.at("database", {
  orders: Concept("orders table", { type: "storage" }),
});
```

- `Code<T>(label, { desc?, meta? })`: code named by type only. `T` is constrained to functions,
  constructors and objects (members, modules); `Code<string>` is a compile error. Must be called
  directly; the report reads `T` from that call's source line. `ref` is never loaded.
- `Concept(label, { type?, desc?, meta? })`: anything not code. Open vocabulary, suggested:
  actor, storage, external, event, message, ui. Default `type`: `"concept"`.
- `map.at(id, group)` places each landmark of `group` in boundary `id` and returns them keyed as
  given. Each placed landmark's type carries its boundary id and key, which is what lets `.from()`
  be checked.
- **Identity in the record:** a code landmark is its resolved declaration (`codeId`), a concept is
  its label key; either plus the boundaries it is placed in (`placements`). Two trajectory files
  that declare the same code in the same boundary give one dot on the map. A label mismatch on one
  id keeps the first label and warns at finalize.

### Trajectories

```ts
export const Checkout = ShopMap.trajectory("Checkout", {
  desc: "A customer pays for their cart and gets an order",
})
  .path("card accepted", (p) =>
    p
      .from(browser.customer)
      .to(browser.submit)
      .to(api.checkout, "POST /api/checkout")
      .to(api.place)
      .from(api.place)
      .to(api.insert)
      .to(db.orders, "INSERT")
      .from(api.checkout)
      .to(browser.submit, "201 Created")
  )
  .path("card declined", (p) => p /* … */);
```

- `map.trajectory(name, { desc?, meta? })`, then `.path(name, (p) => flow)` one or more times.
  Paths are alternatives; each is a self-contained flow. Path names are unique per trajectory and
  inferred as a literal union.
- In a flow: `.from(x)` starts (first) or restarts; each `.to(x, via?)` is the next step;
  `via` names the hop (a call, a response, an event). Superseded: `.returns`/`.emits` were dropped
  as `.to` with a different line style. Each step is numbered:
  steps are numbered 1..n in reading order; paths 1..n in order written. A hop reads `path · step`.
- A `.from(x)` after the first must name a landmark already in the path: compile-time via the
  accumulated landmark union, always at runtime (error names trajectory, path, step).
- A landmark placed on another map is a runtime error.
- A path needs at least one step.
- Trajectories are plain frozen values with `name`, `desc`, `meta`, `map`, `definedAt`, `paths`.

### Proofs

```ts
Checkout.proof("card accepted", [ctx.assert(row !== undefined, "order stored"), snap]);
```

- `trajectory.proof(path, records)`: `path` autocompletes from the trajectory's paths; records are
  what `ctx.assert` returns / `ctx.snapshot` resolves, from one run (as today). Returns `Proof`.
- Declarative: changes no verdict (a failed assert already counted).
- A proof becomes a **node** in the execution tree (`kind: "proof"`) under the node that proved it,
  named `Checkout · card accepted`, instant, its status passed when every assert passed and failed otherwise,
  without failing the run. It shows in the timeline and the flow diagram like intents do.

### Linking an om to trajectories

```ts
om("checkout").trajectories(Checkout).run(async (ctx) => { … });
```

The run record carries the trajectories an om lists **and** every trajectory proven during the run,
each with all its paths, whether proven or not.

## Run record (`result.json`)

- `map`: boundaries `{ id, type?, desc?, meta?, definedAt?, parent?, children }` + `nodes`
  (landmarks as today: id, label, kind, description, placements, sites, code).
- `trajectories`: `{ name, desc?, meta?, definedAt?, paths: [{ name, no, steps: [{ no,
from, to, via? }] }] }`.
- `proofs`: `{ trajectory, path, node, ok, provenAt?, evidence }`.

## Report

- Map tab: the map as today (isometric platforms, code grouped by folder). The side panel lists
  every trajectory with its desc, and under it every path with its number, proof status
  (proven ✓ / failed ✗ / unproven) and numbered steps. Selecting a path shows it alone on the map;
  "all" overlays them.
- Timeline and flow diagram: proof nodes, styled distinctly (like intents), open to their evidence.

## Removed

`RuntimeMap`, `Boundary(...).contains`, `map.in()`, call-site `map.trajectory(name, edges)`,
`node`, `codeNode`, `nodeKey` export, `Placed`/`Endpoint`/`TrajectoryEdge` exports. Value-based
code endpoints (passing a function) go too: code is always `Code<T>`.

## `omkit init`

`tsconfig.omkit.json` gains `"baseUrl": "../"` (the scaffold lives one level under the repo
root, as with tskb) and includes `map.ts` and `**/*.trajectory.ts`. The README documents
`import type { X } from "src/…"`.

## Migration in this repo

- `om/models/omkit-runtime`: map → `Map`/`Boundary`; each proof's call-site trajectory becomes a
  `trajectory/*.trajectory.ts` file beside it; proofs call `X.proof("path", [...])`.
- `MAPS.md`, `README.md`, the docs in `docs/src/omkit/*`: rewritten with the shop example (never the
  desktop sample).

## Left to the builder

Exact CSS, path-switcher layout, how proof nodes look in the flow diagram, error wording.
