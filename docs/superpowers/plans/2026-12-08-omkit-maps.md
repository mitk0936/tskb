# omkit maps Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Replace the beta `omkit/views` API with `omkit/maps`: one `RuntimeMap` of nested, named boundaries per project, with trajectories placed at the call site (`ProjectMap.in(name)` / `ProjectMap.at(name, x)`) and code passed as the imported values themselves.

**Architecture:**

- `src/maps/` holds structure only: boundaries, the map, non-code nodes and trajectories. It may import `foundation` and nothing else, like `views` today.
- A proof hands the run a plain `ProofInput` through the record's proof sink, as today. `ExecutionTree` accumulates one `RunMap`: the boundaries, plus every endpoint with its placements.
- At finalize, `withMapCode` finds each code endpoint's declaration. It looks up the endpoint's runtime name in the file where the trajectory was written, then follows it with the existing `refSource` machinery.
- The report draws the single map with nested platforms.

**Tech Stack:** TypeScript (ESM, `.ts` imports), vitest, the `typescript` compiler API (syntactic only), d3 in `report.js`, playwright-core for screenshot checks.

**Spec:** [docs/superpowers/specs/2026-12-08-omkit-maps-design.md](../specs/2026-12-08-omkit-maps-design.md)

## Global Constraints

- Public names: `RuntimeMap`, `Boundary` and `node` are exported from `omkit/maps`. There is no `Map` export, and no `omkit/views` export.
- One map per run. A proof through a second, different map object throws `"a run proves through one map: this map (defined at A) is not the one this run already used (defined at B)"`.
- Boundary names are unique across the whole map, nested ones included.
  - A duplicate literal name is a compile error at the duplicate argument: `Type 'Boundary<"a">' is not assignable to type '"boundary 'a' is defined twice"'`.
  - It always also throws at runtime, at `contains`, naming both `definedAt` sites.
  - Names typed as wide `string` aren't checked at compile time, and are never falsely flagged.
- Code node ids:
  - At finalize, a resolved code node's id becomes `<qualified symbol>-<omHash(qualified symbol, absolute declaration file)>`, for example `Repo.insert-1a2b3c4d`. That is the same 8-hex sha256 convention as run folders (`foundation/ids.ts` `omHash`).
  - An unresolved node keeps its runtime id, `code:<name>` (plus `#n`).
  - Two runtime ids that resolve to the same declaration merge into one node.
- Boundaries are referred to by name only. Nesting is never part of a reference.
- An endpoint is an object or a function (TS type `object`). Primitives are refused at runtime, naming the edge (`edge[1].to`).
- Placement rules:
  - under `.in(name)`, an endpoint not wrapped in `at` goes in `name`;
  - without `.in`, it is outside every boundary;
  - `at` always wins.
- Proofs that share a trajectory name merge in the report, with the union of their edges. This is unchanged.
- `result.json` has `map` (not `views`) only when a proof was made. A run that proved nothing never loads `typescript`.
- Code lookup is syntactic, with no `ts.Program`. If a name matches two different declarations, the node gets no location.
- No leftovers: the spec's "Cleanup: no leftovers" list must grep empty when Task 6 finishes.
- Git: the user commits. Tasks end with a verification step and no commit.
- Run vitest from the repo root in PowerShell: `npx vitest run packages/omkit/...`.

## Review Focus

1. **The same function placed in two boundaries**, in one trajectory or across trajectories. It is one node with two `placements`, and each edge connects the copy in its own boundary. Tests: Task 2 `places one value in two boundaries`, Task 4 layout check.
2. **Two different functions with the same `name`** (two `handler`s). They get distinct runtime ids (`code:handler`, `code:handler#2`), and lookup by name refuses to guess. Tests: Task 2 `keeps namesake functions apart`, Task 3 `refuses an ambiguous name`.
3. **An endpoint that is `undefined` at runtime** (an import cycle, or a misspelled re-export). This throws `trajectory 'X': edge[0].from must be a function, an object or node(...), got undefined`, not a crash later. Test: Task 2.
4. **`at` inside `.in`**: an endpoint wrapped in `at("host", x)` under `.in("container")` lands in `host`. Test: Task 2 `at wins over in`.
5. **A run that proved nothing**: no `map` key, no Map tab, and `typescript` is never imported. Tests: Task 2 `leaves a run without proofs without a map`, Task 3 `does not load typescript without a map`.

---

### Task 1: Map, boundaries and nodes (`src/maps/`, structure only)

**Files:**

- Create:
  - `packages/omkit/src/maps/boundary.ts`
  - `packages/omkit/src/maps/map.ts`
  - `packages/omkit/src/maps/node.ts` (moved from `src/views/node.ts`)
  - `packages/omkit/src/maps/index.ts`
- Test:
  - `packages/omkit/tests/unit/maps/node.test.ts` (moved from `tests/unit/views/node.test.ts`; `ViewNode` → `MapNode`)
  - `packages/omkit/tests/unit/maps/map.test.ts`
- Modify:
  - `packages/omkit/package.json`: the `"./views"` export becomes `"./maps"` (`./dist/maps/index.js` / `.d.ts`);
  - `packages/omkit/eslint.config.js:47-73`: `views` becomes `maps` in the layer rule and its message.

**Interfaces:**

- Produces (`maps/node.ts`), unchanged from views apart from the rename:
  - `node<const L extends string, R = undefined>(label: L, options?: { kind?: string; description?: string; ref?: R }): MapNode<R, L>`;
  - `MapNode { label; id; kind; description?; ref: R; definedAt? }`;
  - `nodeKey(label: string): string`;
  - `isMapNode(x: unknown): x is MapNode`.
- Produces (`maps/boundary.ts`):
  - `Boundary<const N extends string>(name: N, options?: BoundaryOptions): Boundary<N>`;
  - `BoundaryOptions { description?: string; kind?: string; meta?: Readonly<Record<string, string>> }`;
  - the `Boundary<Names extends string>` interface: `{ readonly name: string; description?; kind?; meta?; readonly children: readonly Boundary<string>[]; readonly definedAt?: string; contains<const C extends readonly Boundary<string>[]>(...children: C & UniqueNames<Names, C>): Boundary<Names | NamesOf<C[number]>> }`;
  - `type NamesOf<B> = B extends Boundary<infer N> ? N : never`;
  - the duplicate check, proven in a spike. It is the only type-level algorithm here, so its body is given:

    ```ts
    type Clash<A extends string, B extends string> = string extends A | B ? never : A & B;
    export type UniqueNames<
      Seen extends string,
      C extends readonly unknown[],
    > = C extends readonly [infer H, ...infer T]
      ? readonly [
          [Clash<Seen, NamesOf<H>>] extends [never]
            ? unknown
            : `boundary '${Clash<Seen, NamesOf<H>>}' is defined twice`,
          ...UniqueNames<Seen | NamesOf<H>, T>,
        ]
      : readonly [];
    ```

    `RuntimeMap.contains` uses `(...boundaries: B & UniqueNames<never, B>)`.

- Produces (`maps/map.ts`):
  - `RuntimeMap.contains<B extends readonly Boundary<string>[]>(...boundaries: B): RuntimeMap<NamesOf<B[number]>>`;
  - the `RuntimeMap<Names>` interface: `{ readonly boundaries: readonly Boundary<string>[]; readonly definedAt?: string; boundary(name: Names): Boundary<string>; all(): readonly Boundary<string>[] /* pre-order */; parentOf(name: Names): string | undefined }`. Task 2 adds `in`, `at` and `trajectory`.
- Produces (`maps/index.ts`): re-exports of the above, plus `type` re-exports from Task 2.

- [ ] **Step 1: Write the failing tests** in `map.test.ts`:
  - `builds nested boundaries`: `RuntimeMap.contains(Boundary("server").contains(Boundary("container")), Boundary("browser"))`. Then `all().map(b => b.name)` equals `["server","container","browser"]`, `parentOf("container") === "server"`, and `parentOf("server") === undefined`.
  - `keeps description, kind and meta`: `boundary("server")` has exactly the options it was given, plus `definedAt` matching `/map\.test\.ts:\d+$/`.
  - `refuses a duplicate name anywhere in the tree`: `Boundary("a").contains(Boundary("x"))` alongside `Boundary("x")` throws `/boundary 'x' is defined twice \(at .*map\.test\.ts:\d+ and .*map\.test\.ts:\d+\)/`. The call carries `// @ts-expect-error`, which is the compile-time half.
  - `types: duplicates are compile errors`: each of these lines carries `// @ts-expect-error` and is wrapped in `expect(() => …).toThrow()`:
    - siblings, `RuntimeMap.contains(Boundary("a"), Boundary("a"))`;
    - a child equal to its parent, `Boundary("a").contains(Boundary("a"))`;
    - a deep duplicate, `RuntimeMap.contains(Boundary("s").contains(Boundary("c").contains(Boundary("d"))), Boundary("e").contains(Boundary("d")))`.

    `RuntimeMap.contains(Boundary(wide as string), Boundary("x"))` compiles, with no false positive.

  - `refuses an empty name`: throws `/Boundary\(name\) requires a non-empty name/`.
  - `is immutable`: `contains` returns a new boundary, the original's `children` stays `[]`, and `Object.isFrozen` holds for the map, the boundaries and the arrays.
  - `types: names are a union`: `expectTypeOf(map.boundary).parameter(0).toEqualTypeOf<"server" | "container" | "browser">()`, and `// @ts-expect-error` on `map.boundary("nope")`.

- [ ] **Step 2: Run** `npx vitest run packages/omkit/tests/unit/maps`. Expected: FAIL, because the module doesn't exist.
- [ ] **Step 3: Implement** `boundary.ts`, `map.ts` and `index.ts`, and move `node.ts` with the renames. Record `definedAt` with `callerSite()` from `foundation/callsite.ts`. Build a name → `{ boundary, parent }` index once in `contains`. Update `package.json` and `eslint.config.js`.
- [ ] **Step 4: Run** the same command, then `npx tsc --noEmit -p packages/omkit`. Expected: PASS and clean.

### Task 2: Trajectories, placement and the run record

**Files:**

- Create: `packages/omkit/src/maps/trajectory.ts`
- Modify:
  - `packages/omkit/src/maps/map.ts`: add `in`, `at` and `trajectory`;
  - `packages/omkit/src/foundation/evidence.ts`: replace the `ViewSpec*` and `ProofStep` types;
  - `packages/omkit/src/output/writers/views.ts`: drop `RunViewSpec`; `RunView.views` becomes `RunView.map?`; `ProofView` drops `view` and `viewKey`;
  - `packages/omkit/src/core/ExecutionTree.ts:97-99, 248-300, 578-579`: replace `views` and `viewKey` with the map accumulator;
  - `packages/omkit/src/output/writers/ResultWriter.ts`, `RollupWriter.ts`, `NodeLogWriter.ts`, `src/mcp/resources.ts`: only where they read `run.views` or `ProofView.view*`.
- Delete:
  - `packages/omkit/src/views/`;
  - `packages/omkit/tests/unit/views/` (its run-record cases are ported below).
- Test: `packages/omkit/tests/unit/maps/trajectory.test.ts`

**Interfaces:**

- Consumes: Task 1.
- Produces (`maps/map.ts`, added to `RuntimeMap<Names>`):
  - `in(name: Names): { trajectory(name: string, edges: TrajectoryEdge | readonly [TrajectoryEdge, ...TrajectoryEdge[]]): Trajectory }`;
  - `at(name: Names, target: object): Placed`;
  - `trajectory(name, edges): Trajectory`, with the same signature as `in(...)`'s.
- Produces (`maps/trajectory.ts`):
  - `TrajectoryEdge { from: object; to: object; label?: string }`;
  - `Placed { readonly boundary: string; readonly target: object }`, branded with a module-private symbol, plus `isPlaced(x): x is Placed`;
  - `Trajectory { name; map: RuntimeMap<string>; edges: readonly { from: Endpoint; to: Endpoint; label? }[]; definedAt?; proof(...records: [EvidenceRecord, ...EvidenceRecord[]]): Proof }`;
  - `Endpoint { target: object; boundary?: string }`;
  - `Proof { trajectory; evidence; ok; provenAt? }`, as today;
  - `endpointId(target: object): string`:
    - a `MapNode` gives `node.id`;
    - a function or class gives `code:<name>`, where `name` is `fn.name` with a leading `"bound "` stripped, or `anonymous`;
    - any other object gives `code:object`;
    - a second distinct object with the same base id gets `#2`, `#3`, … The ids live in a module `WeakMap`, so they are stable for the process.
- Produces (`foundation/evidence.ts`):
  - `ProofEndpoint { id; label; kind; boundary?; codeName?: string }`. `label` is `codeName` for code. `kind` is `"code"` for functions and objects and `node.kind` for nodes.
  - `ProofEdge { from: ProofEndpoint; to: ProofEndpoint; label? }`
  - `MapBoundarySpec { name; description?; kind?; meta?; definedAt?; parent?; children: string[] }`
  - `MapSpec { definedAt?; boundaries: MapBoundarySpec[] }` (pre-order)
  - `MapNodeSpec { id; label; kind; description?; definedAt?; codeName?; sites: string[]; placements: string[]; outside?: true; code?: NodeCode }`
    - `sites` are the `.trajectory()` call sites the node appeared in.
    - `definedAt` is set only for `node(...)`.
  - `ProofInput { trajectory; map: MapSpec; mapRef: object; definedAt?; provenAt?; edges: ProofEdge[]; evidence }`. `mapRef` is the map object itself, used for the one-map check. It is never serialized.
  - `NodeCode` gains `doc?: string`.
- Produces (`output/writers/views.ts`): `RunMap extends MapSpec { nodes: MapNodeSpec[] }`; `RunView.map?: RunMap`; `ProofView { trajectory; definedAt?; provenAt?; node; ok; edges: ProofEdge[]; evidence }`.

- [ ] **Step 1: Write the failing tests** in `trajectory.test.ts`. The fixture is `Shop = RuntimeMap.contains(Boundary("server").contains(Boundary("container")), Boundary("browser"), Boundary("host"))`, with local functions `placeOrder` and `insertRow`, a class `Repo` with a method `insert`, and `postgres = node("Postgres", { kind: "storage" })`.
  - `in places plain endpoints`: in `Shop.in("container").trajectory("t", { from: placeOrder, to: insertRow })`, both edge endpoints have `boundary: "container"`.
  - `without in, endpoints are outside`: `Shop.trajectory("t", { from: placeOrder, to: postgres })` has no `boundary` on either end.
  - `at wins over in`: under `Shop.in("container")`, `to: Shop.at("host", postgres)` gives `to.boundary === "host"`.
  - `refuses a primitive or undefined endpoint`: `to: undefined` throws `/trajectory 't': edge\.to must be a function, an object or node\(\.\.\.\), got undefined/`; with a list, the message says `edge[1].to`.
  - `refuses an unknown boundary`: `// @ts-expect-error` on `Shop.in("nope")`, and at runtime `/no boundary 'nope' in the map/`.
  - `keeps namesake functions apart`: two distinct functions both named `handler` give `code:handler` and `code:handler#2`.
  - `records the proof and the map` (inside `om(...).run`):
    - `runViewForTest().map.boundaries[1]` equals `{ name: "container", parent: "server", children: [], definedAt: expect.any(String) }`;
    - the nodes include `{ id: "code:placeOrder", label: "placeOrder", kind: "code", codeName: "placeOrder", sites: [t.definedAt], placements: ["container"] }`;
    - the proof's `edges[0].from` equals `{ id: "code:placeOrder", label: "placeOrder", kind: "code", boundary: "container", codeName: "placeOrder" }`;
    - the `proofs.log` message is `"✓ t · placeOrder@container → insertRow@container (INSERT) · 1 record"`.
  - `places one value in two boundaries`: proving `placeOrder` in `container` and then via `at("browser", placeOrder)` gives one node with `placements: ["container", "browser"]`. An endpoint outside sets `outside: true`.
  - `merges repeated proofs`: two proofs of the same name give two `ProofView`s, and `map` is recorded once.
  - `refuses a second map`: proving through `Shop` and then through `RuntimeMap.contains(Boundary("x"))` throws `/a run proves through one map/`.
  - `leaves a run without proofs without a map`: `"map" in runViewForTest()` is `false`.
  - Port these unchanged from the old views tests:
    - attribution to the proving node;
    - mixed nodes of one run;
    - a failed assert makes the proof not ok;
    - fake evidence is refused;
    - records from two runs are refused.
- [ ] **Step 2: Run** `npx vitest run packages/omkit/tests/unit/maps`. Expected: FAIL.
- [ ] **Step 3: Implement.** `trajectory.ts` validates each edge, resolves its placement and builds the `ProofInput`. `ExecutionTree.recordProof`:
  - keeps `private map?: { ref: object; spec: RunMap }`;
  - merges nodes by `id`, unioning `sites` and `placements` in first-seen order;
  - builds the log line as `${label}${boundary ? "@" + boundary : ""}`.

  Delete `src/views/` and `tests/unit/views/`, and fix every `run.views` reader.

- [ ] **Step 4: Run** `npx vitest run packages/omkit`, then `npx tsc --noEmit -p packages/omkit`. Expected: all pass (`view-code.test.ts` is rewritten in Task 3; if it fails here, skip only that file until then).

### Task 3: Find code by name at the trajectory site

**Files:**

- Modify: `packages/omkit/src/output/writers/refSource.ts`
  - add `codeAt`;
  - keep `refTarget` for `node({ ref })`;
  - delete `refSite` and any helper only it used;
  - add `doc` (the JSDoc summary) to `describe`.
- Create: `packages/omkit/src/output/writers/mapCode.ts` (replaces `viewCode.ts`, which is deleted)
- Modify:
  - `packages/omkit/src/core/ExecutionTree.ts`: finalize calls `withMapCode`;
  - `packages/omkit/src/output/writers/ReportWriter.ts:88,455`: `viewNodeSources` becomes `mapNodeSources`, reading `run.map?.nodes`.
- Test:
  - `packages/omkit/tests/unit/output/ref-source.test.ts` (add cases);
  - `packages/omkit/tests/unit/output/map-code.test.ts` (replaces `view-code.test.ts`, which is deleted).

**Interfaces:**

- Consumes: `MapNodeSpec.sites`/`codeName`/`definedAt`, `RunMap` and `NodeCode` from Task 2.
- Produces:
  - `codeAt(ts: TS, site: string, name: string): NodeCode | undefined`;
  - `withMapCode(run: RunView): Promise<RunView>`. It returns `run` untouched when `!run.map`, without importing `typescript`. Otherwise:
    - every code node gets `code` from the first of its `sites` that resolves;
    - a `node({ ref })` gets `code` from `refTarget(definedAt)`;
    - `description` defaults to `code.doc`;
    - every resolved code node is re-keyed to `codeId(code)`, and the change is applied to every `run.proofs[].edges[].from/to.id`;
    - nodes that land on the same id merge: `sites` and `placements` are unioned, and `outside` is OR-ed.
  - `codeId(code: NodeCode): string` (in `mapCode.ts`) returns `${q}-${omHash(q, code.file)}`, where `q` is `code.container ? `${code.container}.${code.symbol}` : code.symbol`.

`codeAt` works like this:

1. Parse `site`'s file.
2. Find the smallest `CallExpression` whose span contains the site's line.
3. Collect the identifiers and access chains (via `accessChain`, with `prototype` dropped) whose last segment is `name`: first inside that call, and if there are none, anywhere in the file.
4. Follow each one with the existing `binding`, `exportFound` and `member` path.
5. Deduplicate the declarations by `site`. Exactly one gives `describe(found)`; none or more than one gives `undefined`.

- [ ] **Step 1: Write the failing tests** in `ref-source.test.ts`. Use the existing temp-fixture pattern, with `app/tree.ts` exporting `placeOrder`, `class Repo { insert() {} }` and `/** Writes the order. Then returns. */ export function writeOrder() {}`, and a run file that calls `X.trajectory(` on a known line.
  - `finds a function passed directly`: `codeAt(ts, "run.ts:LINE", "placeOrder")` gives `{ symbol: "placeOrder", symbolKind: "function", file: …tree.ts }`.
  - `finds a method through Cls.prototype.m`: `"insert"` gives `{ symbol: "insert", symbolKind: "method", container: "Repo" }`.
  - `finds a value passed through a loop variable`: `for (const w of [writeOrder]) X.trajectory("t", { from: w, … })` resolves `"writeOrder"` from its use elsewhere in the file.
  - `refuses an ambiguous name`: two imports that are both re-bound as `handler` from different files give `undefined`.
  - `reads the JSDoc summary`: `doc === "Writes the order."`.
- [ ] **Step 2: Write the failing tests** in `map-code.test.ts`:
  - `does not load typescript without a map`: `vi.doMock("typescript")` with a factory that throws; `withMapCode({ ...run, map: undefined })` resolves.
  - `fills code and description`: a `RunMap` with one code node whose site points at the fixture gets `code.symbol === "writeOrder"` and `description === "Writes the order."`.
  - `keeps a hand-written description`.
  - `re-keys resolved code by path + name`: the node's id becomes `` `writeOrder-${omHash("writeOrder", fixtureFile)}` ``, and the proof's edge ids follow it.
  - `merges two runtime ids that resolve to one declaration`: `code:writeOrder` and `code:writeOrder#2` (two sites, two placements) become one node, with both sites and both placements.
  - `leaves an unresolved node's id alone`: it stays `code:anonymous`.
- [ ] **Step 3: Run** `npx vitest run packages/omkit/tests/unit/output`. Expected: FAIL.
- [ ] **Step 4: Implement** `codeAt`, `mapCode.ts` and the `ReportWriter`/`ExecutionTree` wiring. Delete `viewCode.ts`, `view-code.test.ts` and `refSite`.
- [ ] **Step 5: Run** `npx vitest run packages/omkit` and `npx tsc --noEmit -p packages/omkit`. Expected: PASS.

### Task 4: Report: one map, nested platforms, multiple placements

**Files:**

- Modify:
  - `packages/omkit/src/output/writers/report/report.js` (the views section, lines ~1520–2660, and the tab wiring at 479/554/617);
  - `packages/omkit/src/output/writers/report/report.css`;
  - `packages/omkit/src/output/writers/report/*.html`, if the tab button lives in a template.

**Interfaces:**

- Consumes: `model.run.map` (`RunMap`) and `model.run.proofs` (`ProofView[]`) from Task 2, and `MapNodeSpec.code` from Task 3.
- Renames:
  - the tab is labelled **Map**: `data-view="map"`, `el.map`, `.map-view`;
  - functions `layoutView` → `layoutMap`, `renderViews` → `renderMap`, `drawViewNode` → `drawMapNode`, `viewNodeTip` → `mapNodeTip`, `viewsOverlayHtml` → `mapOverlayHtml`, `bindViewsOverlay` → `bindMapOverlay`, `applyViewsFocus` → `applyMapFocus`, `viewCodeTabs` → `mapCodeTabs`, `toggleViewCode` → `toggleMapCode`;
  - the CSS prefix `vw-` becomes `map-` in both files (mechanical: `sed 's/vw-/map-/g'` on both files, then check that `grep -c "vw-"` is 0);
  - the view picker and `viewSpecs` are deleted.

Layout:

- A node instance key is `${id}@${boundary ?? ""}`. `lay.byId` becomes `lay.byKey`. Trajectory edges look up `from.id@from.boundary`.
- `trajectoriesOf()` groups `run.proofs` by `trajectory` name, with no view filter. The edge union key includes both boundaries.
- `layoutMap(map, trajs)` lays boundaries out recursively, bottom-up:
  - a boundary's footprint is its own code tree plus its front row of non-code nodes (the existing `treeFolder` and front-row code), plus its children's footprints in a row behind them, plus padding;
  - a child is drawn as a raised platform: its world `z` is the parent's `z` + `RAISE`, where `RAISE` is a new constant of about 10 world units;
  - children are drawn after their parent;
  - top-level boundaries are arranged as today's groups;
  - nodes with `outside` form the front row, as today's unbounded group.
- Boundaries that no proof placed a node in get the class `map-plat untouched` (opacity about 0.45).
- Hovering a node instance adds `.twin` to every instance with the same `id`.
- The boundary card shows the parent and children.

- [ ] **Step 1: Make the change** as specified above. There is no unit test harness for `report.js`. Verification is Step 2 and Task 5's screenshots.
- [ ] **Step 2: Check:**
  - `node --check packages/omkit/src/output/writers/report/report.js`;
  - `grep -c "vw-\|viewSpecs\|run.views\|layoutView\|renderViews" report.js report.css` gives 0 for each file;
  - `npm run build` in `packages/omkit` succeeds.

### Task 5: The omkit-runtime model on the map

**Files:**

- Create: `om/models/omkit-runtime/map.ts`
- Delete: `om/models/omkit-runtime/model/` (`nodes.ts`, `views.ts`)
- Modify:
  - `om/models/omkit-runtime/proofs/*.ts`;
  - `om/models/omkit-runtime/omkit-runtime.ts` (header comment);
  - `om/tsconfig.omkit.json`, if it lists `model/`.

**Interfaces:**

- Consumes: `RuntimeMap`, `Boundary` and `node` from `omkit/maps`; code values from `omkit`, `omkit/actions`, `omkit/client`, `omkit/internals` and `omkit/frontends` (the same imports `model/nodes.ts` uses today).
- Produces (`map.ts`):
  - `export const OmkitMap = RuntimeMap.contains(Boundary("machine", …).contains(Boundary("supervisor", …), Boundary("om child", …), Boundary("mcp host", …)))`. Carry the descriptions and meta over from today's process view. `mcp host` is "the assistant's host app; spawns `omkit mcp` with stdio piped".
  - Non-code nodes, carried over: `developer`, `assistant`, `typedRun`, `typedMcp`, `terminal`, `stdio`, `ipc`, `supervisedFlag`, `runFolderOnDisk`, `tcpPort`, `spawnedProcesses`.
  - `omkitProcess` and `omChildProcess` are dropped, because the boundaries are the processes now.

Placement per proof. "sup" is `supervisor`, "child" is `om child`, "M" is `machine`. Code is passed directly. `at` marks an explicit placement.

| Proof file       | Trajectory                                      | Placement                                                                                                                                                                                                                                                              |
| ---------------- | ----------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| bare-run         | "a developer runs an om from a terminal"        | none; `developer` outside, `at("M", typedRun)`, then `at("sup", …)` for `parseCli`, `runCommand`, `createOmkitClient`, `discoverRegistrations`, `spawnBare`                                                                                                            |
|                  | "a bare child owns the terminal"                | `LiveRenderer` at `child` → `terminal` at `M`                                                                                                                                                                                                                          |
|                  | "a bare child writes its own record"            | `ExecutionTree.prototype.runRoot` at `child` → `runFolderOnDisk` at `M`                                                                                                                                                                                                |
| supervised-run   | "the client forks an om supervised"             | `.in("sup")`: `createOmkitClient` → `runOm`, `runOm` → `at("M", supervisedFlag)`, `runOm` → `at("child", om)`                                                                                                                                                          |
|                  | "a supervised child's log comes back…"          | `LogStore` and `Supervisor` at `child`, `ipc` at `M`, `createChannel` at `sup`                                                                                                                                                                                         |
|                  | "the verdict arrives last"                      | `Supervisor` at `child` → `createChannel` at `sup`                                                                                                                                                                                                                     |
| prompt-roundtrip | "a prompt's round trip" (two proofs)            | `Supervisor` at `child` ↔ `ipc` at `M` ↔ `createChannel` at `sup`                                                                                                                                                                                                      |
| mcp-run          | "an assistant's host starts omkit mcp"          | `assistant` outside → `at("mcp host", typedMcp)` → `parseCli`, `mcpCommand` and `createMcpServer` at `sup` → `at("M", stdio)`                                                                                                                                          |
|                  | "an assistant drives omkit over MCP" (×3)       | `toolCall` = `assistant` → `at("M", stdio)` → `at("sup", createMcpServer)`; then `.in("sup")` edges to `discoverRegistrations`, `createOmkitClient` → `runOm` → `at("child", om)`, `createChannel` → `createMcpServer`, `createMcpServer` → `at("M", runFolderOnDisk)` |
| port-lifecycle   | "a server comes up on its port"                 | `.in("child")`: `command` → `createProc` → `at("M", spawnedProcesses)` → `at("M", tcpPort)`; `healthcheck` → `at("M", tcpPort)`                                                                                                                                        |
|                  | "teardown frees the port"                       | `.in("child")`: `ExecutionTree` → `procRegistry` → `at("M", spawnedProcesses)`; `portFree` → `at("M", tcpPort)`                                                                                                                                                        |
| engine-record    | "a called action becomes a node"                | `.in("child")`: `om` → `runRoot`, `action` → `launch`, `launch` → `ActionRun`, `ActionRun` → `ActionRun.prototype.arm`                                                                                                                                                 |
|                  | "an action's log streams to raw.jsonl"          | `.in("child")`: `ActionRun` → `LogStore` → `RawStream` → `at("M", runFolderOnDisk)`                                                                                                                                                                                    |
|                  | "a command's output lands on its node's log"    | `.in("child")`: `command` → `createProc` → `procRegistry`, `createProc` → `LogStore` → `writeNodeLogs`                                                                                                                                                                 |
|                  | "finalize writes the run folder" (1 + per file) | `.in("child")`: `runRoot` → `ExecutionTree`, `ExecutionTree` → `procRegistry`; loop `writer` → `at("M", runFolderOnDisk)`                                                                                                                                              |

Keep every assert, snapshot and intent as they are today. Only the trajectory calls and the imports change.

- [ ] **Step 1: Write** `map.ts`, rewrite the proofs, and delete `model/`.
- [ ] **Step 2: Check:**
  - `npm run build` in `packages/omkit`;
  - `npx tsc --noEmit --noUnusedLocals -p om/tsconfig.omkit.json`: clean;
  - `npx omkit run omkit:runtime` from `om/`: all asserts pass;
  - in `result.json`, `map.nodes` has `code` for every code node. Check with `node -e` that every `kind:"code"` node has `code.file`. Any node without it is a lookup bug to fix in Task 3's `codeAt`, not here.
- [ ] **Step 3: Screenshot check.** Adapt the scratchpad `shot6.mjs` (`.vw-t` → `.map-t`, `data-view="views"` → `"map"`).
  - Shoot the whole map, the "a prompt's round trip" trajectory and the "an assistant drives omkit over MCP" trajectory.
  - Check that:
    - `supervisor`, `om child` and `mcp host` are drawn raised inside `machine`;
    - `createChannel` appears once, in `supervisor`;
    - `tcpPort` appears once, in `machine`;
    - the edges join the right copies;
    - there are no console errors.
  - Save the full-map shot as `references/omkit/report-map.png`.

### Task 6: Docs and the no-leftovers sweep

**Files:**

- Create: `packages/omkit/MAPS.md`, rewritten from `VIEWS.md` with the same structure:
  - the pieces;
  - the map and boundaries;
  - non-code nodes;
  - trajectories (`.in` / `at`; code passed directly; the `node({ ref })` escape hatch for getters, constants and custom labels);
  - proving more than once;
  - proving in a run;
  - what the run records (`map`, the `@boundary` log line);
  - the report;
  - laying out a model (`map.ts` + `proofs/`);
  - writing good maps;
  - limits (code lookup by name: an ambiguous name gets no location, and anonymous functions get no location);
  - the full example (omkit-runtime).
- Delete:
  - `packages/omkit/VIEWS.md`;
  - `references/omkit/report-views.png`.
- Modify:
  - `packages/omkit/package.json`: in `files`, `VIEWS.md` becomes `MAPS.md`;
  - `packages/omkit/README.md`: "Views and proofs (beta)" becomes "Runtime maps and proofs (beta)", with the example rewritten to the spec's API section and the link pointing to `MAPS.md` / `report-map.png`;
  - `om/README.md`: the omkit-runtime section, with `map.ts` and the Map tab;
  - `README.md` (repo root), if it links to `VIEWS.md`.

- [ ] **Step 1: Write the docs.** Every code example must type-check. Put them in a temporary `om/models/_docs-check.ts`, run tsc as in Task 5, then delete the file.
- [ ] **Step 2: Run the no-leftovers sweep.** Run this from the repo root; it must print nothing:
      `git grep -nE "omkit/views|VIEWS\.md|report-views|ViewSpec|ViewNode|RunViewSpec|boundaryOf|allNodes|unbounded|viewKey|withViewCode|viewNodeSources|refSite|run\.views|OmkitLayers|OmkitProcesses|\bvw-" -- ':!docs/superpowers' ':!**/logs/**'`
- [ ] **Step 3: Run the full verification** from the repo root:
  - `npx vitest run packages/omkit`;
  - `npx tsc --noEmit -p packages/omkit`;
  - `npx eslint packages/omkit/src` (only the 2 errors already there, in `app.tsx` and `discovery.ts`);
  - `npx prettier --check` on the touched files;
  - `npm run build:docs`;
  - `omkit skill --check` from `om/` (up to date).
