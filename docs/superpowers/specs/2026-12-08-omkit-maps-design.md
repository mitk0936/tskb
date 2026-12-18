# omkit maps — one runtime map, trajectories placed at the call site

Replaces the beta `omkit/views` API (nodes registered per view, boundaries listing their nodes, several views per system).

## Why

Views made every model repeat its boundaries. Each boundary also listed its nodes by hand. The omkit-runtime model kept two views, by layer and by process, which placed the same ~40 nodes twice. That made the boundaries confusing to read and tiresome to maintain. Most of what the layers view said is already shown by the folder tree drawn inside each boundary.

The new model:

- **One map per project**: a small tree of the places things run (a server, a container inside it, a browser, a host). Each place has a name, a description and meta.
- **No node registry for code.** Runs pass the imported function, class or method directly.
- **Placement happens where the evidence is.** A run says which boundary a relation happened in, when it proves the relation.

## Goals

- A project declares exactly one map. It is short enough to read at a glance and nested where things nest (a container inside a server).
- Boundaries are referred to by name: typed, autocompleted, and unique across the map.
- A run proves relations with `ProjectMap.in(name).trajectory(...)` or `ProjectMap.trajectory(...)`, using code values directly and `node(...)` only for what isn't code.
- The report draws the map with nested platforms, the code in each boundary laid out as its folder tree (as today), and the proven trajectories through them.

## Non-goals

- tskb integration (using tskb's graph nodes as map nodes). This may come later.
- Declaring non-code nodes in the map (`Boundary("host").holds(postgres)`). Everything is placed at the call site for now.
- Compatibility with `omkit/views`. It is beta and is removed outright.

## Anti-goals

- A model where the same thing has to be written in two places.
- Boundary references that are long or deep: a reference is a name, never a path.
- Doing a full TypeScript type-check at finalize. Code lookup must stay fast and syntactic, like today's `refSource`.

## API

```ts
import { RuntimeMap, Boundary, node } from "omkit/maps";

export const ProjectMap = RuntimeMap.contains(
  Boundary("server", {
    description: "The VM the app is deployed to",
    meta: { region: "eu-1" },
  }).contains(
    Boundary("container", { description: "The Next.js app", meta: { command: "next start" } })
  ),
  Boundary("browser", { description: "The shopper's browser" }),
  Boundary("host", { description: "Managed services" })
);

export const shopper = node("Shopper", { kind: "actor" });
export const postgres = node("Postgres", { kind: "storage" });
```

In a run:

```ts
import { placeOrder, OrderRepo } from "../src/orders";

// every plain endpoint is placed in "container"
ProjectMap.in("container")
  .trajectory("the order is stored", [
    { from: placeOrder, to: OrderRepo.prototype.insert },
    { from: OrderRepo.prototype.insert, to: ProjectMap.at("host", postgres), label: "INSERT" },
  ])
  .proof(p.assert(row !== undefined, "the order row exists"));

// crossing boundaries: each endpoint placed explicitly
ProjectMap.trajectory("checkout posts", {
  from: ProjectMap.at("browser", payButton),
  to: ProjectMap.at("container", checkoutRoute),
  label: "POST /api/checkout",
}).proof(...records);
```

### Map and boundaries

- `RuntimeMap.contains(...boundaries)` builds the map (named so it never shadows the built-in `Map` in a file that imports it). `Boundary(name, { description?, kind?, meta? })` builds a boundary, and `.contains(...children)` nests boundaries under it. Both return immutable values.
- **Names are the identity.** They are inferred as literal types, so `ProjectMap.in` and `ProjectMap.at` accept only the map's names (a union, autocompleted). A name must be unique across the whole map, nested ones included. A duplicate is a compile error where the types can see it, and always a runtime error that names both places.
- Nesting only affects drawing (a child is drawn inside its parent). It is never part of a reference.
- Every boundary records `definedAt` (`callerSite()`), as today.
- The map records `definedAt` too. A run may prove through only one map; a second, different map object in the same run is an error.

### Endpoints

An endpoint is one of:

- **Code:** any object or function value, such as an imported function, a class, a method (`Cls.prototype.m`), a static member (`Cls.m`), a namespace (`import * as ns`) or an omkit `action(...)`. Its identity is the value itself.
- **A non-code node:** `node(label, { kind?, description? })`. The label is its name and its key, as today. `kind` defaults to `"concept"`.
- **A placed endpoint:** `ProjectMap.at(name, codeOrNode)`.

Primitives are rejected at compile time (the endpoint type is `object`) and at runtime. `node(label, { ref })` stays as the escape hatch for code that needs a custom label, or that can't be passed as a value: a getter, or a constant.

### Placement

- Under `.in(name)`, every endpoint that isn't wrapped in `at` is placed in `name`.
- Without `.in`, an endpoint that isn't wrapped is **outside every boundary**. That is where actors usually belong.
- `at(name, x)` always wins.
- One value may be placed in several boundaries across a run (shared code running in the browser and the server). It is then drawn once in each. It is the same node, so its identity and code are shared.

### Trajectories and proofs

These are unchanged from the current API, apart from where the trajectory hangs:

- `name`, a single edge `{ from, to, label? }` or a non-empty list of them, and `.proof(...records)`.
- Proofs that share a name merge into one trajectory, with the union of their edges.
- Records must come from the run.

## The run record

`result.json` gets `map` in place of `views`. It is written only when a proof was made.

```jsonc
"map": {
  "definedAt": "…/map.ts:3",
  "boundaries": [
    { "name": "server", "description": "…", "kind": "…", "meta": {…}, "definedAt": "…", "children": ["container"] },
    { "name": "container", "parent": "server", … }
  ],
  "nodes": [
    // code: id = "<qualified symbol>-<hash8 of declaration path + symbol>", or "code:<fn.name>" when unresolved
    { "id": "placeOrder-1a2b3c4d", "label": "placeOrder", "kind": "code",
      "code": { "site", "file", "line", "symbol", "symbolKind", "container?" },
      "description": "first line of its JSDoc", "placements": ["container"] },
    { "id": "postgres", "label": "Postgres", "kind": "storage", "placements": ["host"] }
  ]
}
```

- Each proof's edges carry `{ from: { id, boundary? }, to: { id, boundary? }, label? }`, where `boundary` is absent when the endpoint is outside.
- `proofs.log` keeps today's line format, with `@boundary` after a placed label: `placeOrder@container → Postgres@host (INSERT)`.

## Finding the code

This happens at finalize, in `withViewCode`, which is renamed. For each code value the run records `fn.name` (or nothing for a namespace) and the `file:line` of the `.trajectory(...)` call. Resolution is syntactic, in this order:

1. Parse the trajectory's file. Find access chains in it whose last segment is the runtime name (`placeOrder`, `OrderRepo.prototype.insert`, `OrderRepo.insert`). Look first inside the call expression at that line, then anywhere in the file, which covers loop variables, shared arrays and constants like `writers`.
2. Follow the chain with the existing `refSource` machinery (imports, re-exports, barrels, `dist` → `src`, members).
3. If two different declarations match the same name, record the node with no location, rather than guess.
4. Namespaces and anonymous functions: use the unique chain in the call expression if there is one. Otherwise leave the location out.

A resolved declaration also gives the description: the first sentence of its JSDoc.

The rejected alternative was resolving through the type checker (an expression's type back to its declaration). It is more robust for variables, but it needs a full `ts.Program` at finalize, which is seconds per run.

## Report

- **No view picker.** One map, drawn whole, including boundaries no proof touched (dimmed), because the map is the system's picture.
- **Nested boundaries:** a child is drawn as a raised platform inside its parent's footprint, with its own code tree.
  - The parent lays out its own nodes in the area its children leave free.
  - Layout runs bottom-up: a child's size is known before its parent is laid out.
- Nodes placed in several boundaries are drawn in each. Hovering one highlights all its copies.
- Nodes outside every boundary form a row in front, as today.
- Everything else is kept: the folder trees, the symbol lines, the edge numbering and labels, the side panel, the eye buttons, the code popover and the boundary cards (now showing the parent and children).

## What changes in the repo

- **Package code:**
  - `packages/omkit/src/views/` becomes `src/maps/`, with `map.ts`, `boundary.ts`, `node.ts` and `trajectory.ts`. The export `omkit/views` becomes `omkit/maps`.
  - `foundation/evidence.ts` and `output/writers/views.ts` get the new record types.
  - `ExecutionTree.recordProof` records the map once.
  - `viewCode.ts` and `refSource.ts` change to resolve code by name at the call site.
- **Report:** `report.js` and `report.css` get nested layout, a single map and multiple placements.
- **Tests:**
  - The tests under `tests/unit/views` become `tests/unit/maps`.
  - The `ref-source` tests gain cases for lookup by name, loop variables, ambiguous names and members.
- **omkit-runtime model:**
  - `model/` becomes `map.ts` (boundaries plus ~6 non-code nodes); `nodes.ts` and `views.ts` are deleted.
  - The proofs pass omkit's own exports directly.
  - The map, sketched: `host` › (`omkit process`, `om child process`, `mcp host`), and `channels` for stdio/IPC. The builder settles the final shape by what the proofs place.
- **Docs:**
  - `VIEWS.md` becomes `MAPS.md`, and `package.json` `files` is updated to match.
  - The omkit README section, `om/README.md` and the views export in the skill check are updated.
  - Retake `references/omkit/report-views.png` as `report-map.png`.

## Cleanup: no leftovers

The views API is removed completely, not left beside the maps API. When the work is done, a search for each of the following finds nothing outside `docs/superpowers/` and run logs:

- **Package source:**
  - the `omkit/views` export and the `src/views/` folder;
  - `ViewSpec`, `ViewSpecNode`, `ViewSpecBoundary`, `ViewNode`, `View`, `NodeOf`, `BoundaryOptions`;
  - `boundaryOf`, `allNodes`, `unbounded`, `viewKey`, the `name#2` keying, `run.views`, and `ProofView.view`/`viewKey`.
- **Report:**
  - the view picker, `specOf`, `layoutView` and `renderViews` (renamed rather than kept alongside), `viewNodeSources`;
  - the `vw-` CSS classes that no longer have markup (prefix renamed only if every use moves);
  - the `Outside any boundary` legend that came from `unbounded`;
  - the code-popover path that showed a `node(...)` call for every code node. It remains only for the `node({ ref })` escape hatch.
- **Tests:** `tests/unit/views/`, and the fixtures and helpers used only by it.
- **Model:** `om/models/omkit-runtime/model/nodes.ts` and `views.ts`, plus the PascalCase view names.
- **Docs and assets:**
  - `VIEWS.md`, its entry in `package.json` `files`, and the README links to it;
  - `references/omkit/report-views.png`.

Also:

- Dead helpers in `refSource.ts` that only served the `ref:`-inside-`node()` lookup go, unless the escape hatch still needs them.
- Lint, `tsc --noUnusedLocals` on `om/` and the full omkit test run must be clean.
- `npm run build:docs` and `omkit skill --check` must be up to date.

## Decided by Claude (open to correction)

- Endpoints that aren't wrapped are outside every boundary unless `.in` is used. `at` always wins.
- One map per run is enforced. Boundary names are unique across the map.
- A name that matches two declarations gets no location, instead of a guessed one.
- Boundaries no proof touched are still drawn, dimmed.
- The `node({ ref })` escape hatch is kept for getters, constants and custom labels.

## Left to the builder

- The exact geometry of nested platforms.
- How a node that appears in several boundaries is highlighted.
- How the JSDoc description is extracted.
- The final omkit-runtime map.
