# omkit maps Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Replace the maps POC with the `Map` / `Boundary` / `Code` / `Concept` / trajectory / proof API, carry trajectories and proofs through the run record, and show them in the report.

**Architecture:** `src/maps` builds frozen values (map, placed landmarks, trajectories). A proof hands a serializable `ProofInput` (map spec, trajectory spec, path, evidence) to the run through the evidence record's proof sink (`foundation/evidence.ts`), so `maps` never imports `core`. `ExecutionTree` merges map nodes, keeps trajectories, launches an instant `proof` node, and writes `result.json`; `mapCode` resolves code landmarks from their `Code<T>` type argument; `report.js` draws it.

**Tech Stack:** TypeScript 5.9 (strict, `const` generics), vitest, d3 (report), TypeScript compiler API (syntactic `refSource`).

**Spec:** `docs/superpowers/specs/2026-12-12-omkit-maps-design.md`

## Global Constraints

- No git commits or branches (user rule); work directly in the tree.
- Public names exactly: `Map`, `Boundary`, `Code`, `Concept`, `map.at`, `map.trajectory`, `.path`, `.from`, `.to`, `.returns`, `.emits`, `.proof`, `om(...).trajectories(...)`.
- Boundary options are `type`, `desc`, `meta`; landmark options `desc`, `meta` (+ `type` for `Concept`); trajectory options `desc`, `meta`.
- Examples in docs/READMEs use the online-shop example (browser, api, database, payment-provider; Checkout); never the desktop sample.
- `maps` must not import `core`; shared shapes live in `foundation/evidence.ts`.
- Finalize stays syntactic: no `ts.createProgram` in `mapCode`/`refSource`.
- Every `src/maps` export keeps the `@experimental` tag.

## Review Focus

- Same code landmark declared in two trajectory files with different labels → one node, first label, a finalize warning (Task 5 test `merges a code landmark declared twice and warns on label mismatch`).
- A trajectory listed on the om but never proven → drawn, every path "unproven" (Task 4 test `records listed trajectories without proofs`).
- `.proof()` called with an unknown path at runtime (cast past the types) → throws naming the trajectory and its paths (Task 3 test `proof rejects an unknown path`).
- Landmark placed on another map used in a trajectory → throws at `.path()` (Task 3 test `rejects a landmark from another map`).
- A run that proves two different maps → refused with both definition sites (existing behavior; Task 4 test `refuses a second map`).

---

### Task 1: `Map` and `Boundary`

**Files:**

- Modify (rewrite): `packages/omkit/src/maps/boundary.ts`, `packages/omkit/src/maps/map.ts`
- Test (rewrite): `packages/omkit/tests/unit/maps/map.test.ts`

**Interfaces:**

- Produces:
  - `type BoundaryType = "host" | "environment" | "process" | "application" | "service" | "database" | "container" | "runtime" | "worker" | "module" | (string & {})`
  - `interface BoundaryOptions { type?: BoundaryType; desc?: string; meta?: Readonly<Record<string, string>> }`
  - `interface Boundary<Ids extends string = string> { readonly id: string; readonly type?; readonly desc?; readonly meta?; readonly children: readonly Boundary[]; readonly definedAt?: string }`
  - `function Boundary<const I extends string, const C extends readonly Boundary[] = []>(id: I, options?: BoundaryOptions, children?: C & UniqueIds<I, C>): Boundary<I | IdsOf<C[number]>>` plus overload `Boundary(id, children)`.
  - `interface Map<Ids extends string = string> { boundaries; definedAt?; boundary(id: Ids); all(); parentOf(id: Ids): string | undefined; at(...) /* Task 2 */; trajectory(...) /* Task 3 */ }`
  - `function Map<const B extends readonly Boundary[]>(...boundaries: B & UniqueIds<never, B>): Map<IdsOf<B[number]>>`
  - internal `walkBoundaries(roots, visit(b, parentId))`, `assertUniqueIds(roots)`.

- [ ] **Step 1: Write failing tests** in `map.test.ts`:
  - `builds nested boundaries`: `Map(Boundary("cloud", {}, [Boundary("api")]), Boundary("browser"))` → `all().map(b=>b.id)` = `["cloud","api","browser"]`, `parentOf("api")` = `"cloud"`.
  - `accepts children without options`: `Boundary("cloud", [Boundary("api")]).children[0].id` = `"api"`.
  - `keeps type, desc and meta, and definition sites` (`definedAt` matches `/map\.test\.ts:\d+$/` for boundary and map).
  - `rejects duplicate ids at runtime naming both sites` (cast duplicates through `as never`; message matches `/boundary 'api' is defined twice \(at .*map\.test\.ts:\d+ and .*map\.test\.ts:\d+\)/`).
  - `types ids`: `expectTypeOf(map.boundary).parameter(0).toEqualTypeOf<"cloud"|"api"|"browser">()`; `// @ts-expect-error` on `Map(Boundary("a"), Boundary("a"))` and `map.boundary("nope")`.
- [ ] **Step 2:** `npx vitest run packages/omkit/tests/unit/maps/map.test.ts` → FAIL (no `Map` export).
- [ ] **Step 3:** Implement; reuse the POC's `UniqueNames`/`Clash` type trick renamed to `UniqueIds`/`IdsOf`, applied to the `children` tuple and `Map`'s rest tuple. Export from `src/maps/index.ts`: `Map`, `Boundary`, types.
- [ ] **Step 4:** Re-run → PASS.

### Task 2: Landmarks — `Code`, `Concept`, `map.at`

**Files:**

- Create: `packages/omkit/src/maps/landmark.ts`
- Delete: `packages/omkit/src/maps/node.ts`, `packages/omkit/tests/unit/maps/node.test.ts`
- Modify: `packages/omkit/src/maps/map.ts` (add `at`), `src/maps/index.ts`
- Test: `packages/omkit/tests/unit/maps/landmark.test.ts`

**Interfaces:**

- Produces:
  - `type CodeTarget = ((...a: never[]) => unknown) | (abstract new (...a: never[]) => unknown) | object` excluding primitives (constrain `T extends CodeTarget`).
  - `interface Landmark { readonly label: string; readonly id: string /* label key for concept, "code:<label key>" for code until finalize re-keys */; readonly kind: string /* "code" or concept type */; readonly desc?: string; readonly meta?: Readonly<Record<string,string>>; readonly definedAt?: string }`
  - `function Code<T extends CodeTarget>(label: string, options?: { desc?: string; meta?: Record<string,string> }): Landmark & { readonly type?: T }`
  - `type ConceptType = "actor" | "storage" | "external" | "event" | "message" | "ui" | "concept" | (string & {})`
  - `function Concept(label: string, options?: { type?: ConceptType; desc?: string; meta?: Record<string,string> }): Landmark`
  - `interface Placed<B extends string = string, K extends string = string> { readonly landmark: Landmark; readonly boundary: B; readonly key: K; readonly map: object }` (frozen, branded with a private symbol; `isPlaced(x)`).
  - `map.at<const B extends Ids, const G extends Record<string, Landmark>>(id: B, group: G): { readonly [K in keyof G & string]: Placed<B, K> }`
  - `labelKey(label: string): string` (POC `nodeKey`, internal).

- [ ] **Step 1: Failing tests** in `landmark.test.ts`:
  - `Code keeps label, desc, meta and its call site` (`kind` `"code"`, `definedAt` matches `landmark.test.ts:<line of Code call>`).
  - `Concept defaults type to concept`, and `Concept("Customer", {type:"actor"}).kind` = `"actor"`.
  - `at places a group in a boundary`: `ShopMap.at("api", { place: Code<() => void>("Place order") }).place` has `boundary` `"api"`, `key` `"place"`, `landmark.label` `"Place order"`, `isPlaced` true.
  - `at rejects an unknown boundary at runtime` (cast) → throws `/no boundary 'nope' in the map/`.
  - types: `// @ts-expect-error Code<string>("x")`; `// @ts-expect-error map.at("nope", {})`; `expectTypeOf(g.place).toEqualTypeOf<Placed<"api","place">>()`.
  - `rejects an empty label` → `/requires a non-empty label/`.
- [ ] **Step 2:** Run → FAIL.
- [ ] **Step 3:** Implement; `Code`/`Concept` record `callerSite()` in this module so the site is the user's `Code<…>(…)` line (the report reads `T` there).
- [ ] **Step 4:** Run → PASS.

### Task 3: Trajectories, paths, proofs (maps side)

**Files:**

- Modify (rewrite): `packages/omkit/src/maps/trajectory.ts`; Create `packages/omkit/src/maps/flow.ts`
- Modify: `packages/omkit/src/foundation/evidence.ts` (new spec shapes), `src/maps/map.ts` (add `trajectory`), `src/maps/index.ts`
- Test (rewrite): `packages/omkit/tests/unit/maps/trajectory.test.ts`

**Interfaces:**

- Consumes: Task 1 `Map`, Task 2 `Placed`, `Landmark`.
- Produces (in `foundation/evidence.ts`, replacing `ProofEndpoint`/`ProofEdge`/old `ProofInput`):
  - `type StepVerb = "to" | "returns" | "emits"`
  - `interface StepEnd { readonly id: string; readonly label: string; readonly kind: string; readonly boundary: string }`
  - `interface StepSpec { readonly no: number; readonly verb: StepVerb; readonly from: StepEnd; readonly to: StepEnd; readonly via?: string }`
  - `interface PathSpec { readonly no: number; readonly name: string; readonly steps: readonly StepSpec[] }`
  - `interface TrajectorySpec { readonly name: string; readonly desc?: string; readonly meta?: Readonly<Record<string,string>>; readonly definedAt?: string; readonly paths: readonly PathSpec[] }`
  - `interface MapBoundarySpec { id; type?; desc?; meta?; definedAt?; parent?; children: readonly string[] }`; `MapSpec { definedAt?; boundaries }`
  - `MapNodeSpec` unchanged except `description`→`desc`, add `meta?`; drop `codeName`, `declaredAt`, `outside` (code is always `Code<T>`, every landmark is placed).
  - `interface TrajectoryInput { readonly map: MapSpec; readonly mapRef: object; readonly nodes: readonly MapNodeSpec[]; readonly trajectory: TrajectorySpec }`
  - `interface ProofInput extends TrajectoryInput { readonly path: string; readonly provenAt?: string; readonly evidence: readonly EvidenceRecord[] }`
  - `const TRAJECTORY_INPUT: unique symbol`; `trajectoryInputOf(x: unknown): TrajectoryInput | undefined` (how `core` reads an om's listed trajectories without importing `maps`).
- Produces (in `maps`):
  - `interface Flow<Ids extends string, Seen extends Placed = never> { from<X extends ([Seen] extends [never] ? Placed<Ids> : Seen)>(x: X): Flow<Ids, Seen | X>; to<X extends Placed<Ids>>(x: X, via?: string): Flow<Ids, Seen | X>; returns(...same); emits(...same) }`
  - `interface Trajectory<Paths extends string = never> { readonly name; readonly desc?; readonly meta?; readonly map: Map; readonly definedAt?; readonly paths: readonly PathSpec[]; path<const N extends string>(name: N, flow: (p: Flow<Ids>) => Flow<Ids, Placed>): Trajectory<Paths | N>; proof(path: Paths, records: readonly [EvidenceRecord, ...EvidenceRecord[]]): Proof }`
  - `interface Proof { readonly trajectory: string; readonly path: string; readonly evidence; readonly ok: boolean; readonly provenAt? }`
  - `map.trajectory(name: string, options?: { desc?: string; meta?: Record<string,string> }): Trajectory<never>`

- [ ] **Step 1: Failing tests** in `trajectory.test.ts` (shop map + landmarks fixture at top of file):
  - `numbers paths and steps in reading order`: two paths; `t.paths.map(p=>p.no)` = `[1,2]`; steps of path 1 = `[{no:1,verb:"to",from:{label:"Customer",boundary:"browser"},to:{label:"Submit checkout"}}, …]`, a `.from(api.place).to(api.insert)` step has `no` = previous+1 and `from.label` `"Place order"`; `via` kept.
  - `records verbs`: `.returns(browser.submit, "201 Created")` → `verb:"returns"`, `.emits(...)` → `"emits"`.
  - `rejects a from that is not in the path` (cast) → `/trajectory 'Checkout', path 'card accepted', step 3: from\(Store order\) is not earlier in this path/`.
  - `rejects a landmark from another map` → `/is placed on another map/`.
  - `rejects duplicate path names` → `/path 'card accepted' is defined twice/`; `rejects a path with no steps` → `/needs at least one step/`.
  - `proof sends the path to the run's sink`: make records with `withProofSink({kind:"assert",message:"m",passed:true,nodeId:"n",path:"main",sequence:1}, sink)`; `t.proof("card accepted", [r])` → sink called once with `path` `"card accepted"`, `trajectory.paths.length` 2, `nodes` holding each landmark once with `placements`; returns `ok` true; failing assert → `ok` false.
  - `proof rejects an unknown path` (cast) → `/trajectory 'Checkout' has no path 'nope' \(paths: card accepted, card declined\)/`.
  - `proof rejects hand-made records` and `records from two runs` (POC messages kept).
  - types: `expectTypeOf(t.proof).parameter(0).toEqualTypeOf<"card accepted"|"card declined">()`; `// @ts-expect-error` on `.from(api.insert)` before `api.insert` appears; `trajectoryInputOf(t)?.trajectory.name` = `"Checkout"`.
- [ ] **Step 2:** Run → FAIL.
- [ ] **Step 3:** Implement. `.path()` runs the callback on a recording `Flow` immediately and validates; the trajectory value is frozen and immutable (`.path` returns a new trajectory). Step `from` for `.to/.returns/.emits` = current node; `.from(x)` sets current node (first `.from` any landmark; later ones must be seen). `nodes` built once per trajectory (id, label, kind, desc, meta, definedAt, sites:[trajectory.definedAt], placements).
- [ ] **Step 4:** Run → PASS. `cd packages/omkit && npx tsc --noEmit` → only errors in `core`/`output` consumers (fixed in Tasks 4–6).

### Task 4: Run record — trajectories, proofs, proof nodes, `om().trajectories()`

**Files:**

- Modify: `packages/omkit/src/core/ExecutionTree.ts` (`recordProof`, `recordMap`, `runMap`, new `addTrajectory`), `src/core/om.ts` (`trajectories(...)` on both builders, passed to the tree), `src/core/types.ts` (`OmBuilder.trajectories`, `LaunchMeta.proof?: { ok: boolean }`), `src/output/writers/views.ts` (`RunView.trajectories`, new `ProofView`, `NodeView.kind?: "intent" | "proof"`, `NodeView.proof?: { ok: boolean; trajectory: string; path: string; evidence: ProofEvidenceView[] }`)
- Test: `packages/omkit/tests/unit/core/execution/maps-run.test.ts`

**Interfaces:**

- Consumes: Task 3 `ProofInput`, `TrajectorySpec`, `trajectoryInputOf`.
- Produces: `RunView.trajectories: readonly TrajectorySpec[]` (listed first, then proven, each once by name+definedAt); `RunView.proofs: readonly ProofView[]` with `ProofView { trajectory; path; provenAt?; node: string /* path of the proof node */; ok; evidence }`; `RunView.map?: RunMap`.
- Proof node: `recordProof` launches a child of the current node via `this.launch({ name: "<trajectory> · <path>", args: [], tags: ["proof"], body: async () => {}, definedAt: provenAt, calledAt: provenAt, meta: { proof: { ok } } })`; it never throws, so it never adds a fault; `nodeView` sets `kind: "proof"` and `proof`. The proof is still logged (`proof` level) on that node.

- [ ] **Step 1: Failing tests** (run an om in-process the way `smoke.test.ts` does):
  - `records a proof as a node`: body asserts, calls `T.proof("card accepted", [r])`; `result.json` has `proofs[0].path` `"card accepted"`, a node with `kind:"proof"`, name `"Checkout · card accepted"`, `proof.ok` true, under the node that proved.
  - `a failed proof does not fail the run beyond its assert`: assert false → `failures.length` 1 (the assert), proof node `proof.ok` false, status not `"failed"`.
  - `records listed trajectories without proofs`: `om("x").trajectories(T).run(...)` with no proof → `trajectories[0].paths.length` 2, `proofs` `[]`, `map` present.
  - `refuses a second map` (POC message kept).
- [ ] **Step 2:** `npx vitest run packages/omkit/tests/unit/core/execution/maps-run.test.ts` → FAIL.
- [ ] **Step 3:** Implement as above; update `smoke.test.ts` / `report-output.test.ts` fixtures that build `RunView` by hand to the new shapes.
- [ ] **Step 4:** Run the file, then `npx vitest run packages/omkit` → PASS (report tests may still need Task 6; mark any failing report assertion and fix there).

### Task 5: Resolve code landmarks at finalize

**Files:**

- Modify: `packages/omkit/src/output/writers/mapCode.ts`, `src/output/writers/refSource.ts` (doc comments: `Code<T>` instead of `codeNode`; drop `codeAt`/`namespaceAt` if now unused)
- Test: `packages/omkit/tests/unit/output/map-code.test.ts` (rewrite map parts)

**Interfaces:**

- Consumes: `RunView` (Task 4).
- Produces: `withMapCode(run, warn)` — every node with `kind === "code"` resolves through `refTarget(src, node.definedAt)` (type argument), is re-keyed to `codeId(code)` in `map.nodes`, in every `trajectories[].paths[].steps[].from/to`; nodes landing on one id merge (union placements/sites); a label differing from the first → `warn("omkit: map landmark <id> is labelled '<a>' and '<b>'; using '<a>'")`. `desc` defaults to the declaration's JSDoc summary.

- [ ] **Step 1: Failing tests** (fixture source files written to a temp dir, as the existing test does):
  - `resolves Code<typeof fn> to its declaration and re-keys steps`.
  - `resolves Code<Cls["method"]> through import type`.
  - `merges a code landmark declared twice and warns on label mismatch`.
  - `leaves concepts as they are`.
- [ ] **Step 2:** Run → FAIL. **Step 3:** Implement. **Step 4:** Run → PASS.

### Task 6: Report — trajectory list and switcher, verb styles, proof nodes

**Files:**

- Modify: `packages/omkit/src/output/writers/report/report.js` (map section ~L1523–2700; node kinds ~L3505, ~L4210), `report.css`, `src/output/writers/ReportWriter.ts` (`mapNodeSites` reads `map.nodes[].code.site` / `definedAt`)
- Test: `packages/omkit/tests/unit/output/report-output.test.ts`

**Interfaces:**

- Consumes: `RunView.map`, `.trajectories`, `.proofs`, `NodeView.kind === "proof"`.
- Behavior:
  - At the top of the map section, adapt boundaries `{id,type,desc}` to the drawing code's internal `{name,kind,description}` in one place.
  - `trajectoriesOf()` returns one drawable unit per **path**: `{ name: "<trajectory> · <path>", trajectory, path, no, desc, edges /* steps in order, label = via, verb */, proofs /* matching proofs */, status: "proven" | "failed" | "unproven" }`.
  - Side panel: trajectories as headings (name + desc), paths beneath (`<no>  <path>  ✓/✗/○`), each path's numbered steps (`1  Customer → Submit checkout  via`). Clicking a path shows only that path (`state.trajFocus`); an "All" entry overlays every path.
  - Hops get class `verb-to` / `verb-returns` / `verb-emits` → CSS solid / dashed / dotted.
  - Proof nodes: `isProof(v)` → card subtitle `proof`, class `proof ok|failed` in the timeline and flow diagram; their detail panel lists the evidence (reuse `evidenceHtml`).
- [ ] **Step 1: Failing tests**: report html for a run with one listed trajectory (2 paths, one proven) contains each trajectory name, both path names, the `unproven` marker, `verb-returns`; a proof node renders with class `proof`.
- [ ] **Step 2:** Run → FAIL. **Step 3:** Implement. **Step 4:** Run → PASS; open a generated `report.html` from Task 8's run and check the Map tab by eye (switch paths, all, proof node in timeline + flow).

### Task 7: `omkit init` tsconfig

**Files:**

- Modify: `packages/omkit/src/cli/commands/init.ts`
- Test: existing init test under `packages/omkit/tests/unit/cli/` (find with `grep -rl scaffold packages/omkit/tests`)

- [ ] **Step 1: Failing test**: scaffolded `tsconfig.omkit.json` parses with `compilerOptions.baseUrl` `"../"` and `include` containing `"map.ts"` and `"**/*.trajectory.ts"`.
- [ ] **Step 2:** Run → FAIL. **Step 3:** Add both to `TSCONFIG`. **Step 4:** Run → PASS. Also add `"baseUrl": "../"` and the includes to `om/tsconfig.omkit.json`.

### Task 8: Migrate `om/models/omkit-runtime`

**Files:**

- Modify: `om/models/omkit-runtime/map.ts` (`OmkitMap = Map(Boundary("machine", {type:"host",…}, [...]))`, concepts only), each `proofs/*.ts`
- Create: one `proofs/<name>.trajectory.ts` per proof file, holding its landmarks (`OmkitMap.at(...)` with `Code<typeof parseCli>` etc. via `import type`) and its trajectory with named paths taken from the POC's trajectory sentences.

- [ ] **Step 1:** Rewrite; each proof replaces `OmkitMap.trajectory(...).proof(...)` with `<Traj>.proof("<path>", [...])`; the model om lists all trajectories with `.trajectories(...)`.
- [ ] **Step 2:** `npx tsc -p om/tsconfig.omkit.json` → no errors.
- [ ] **Step 3:** Run the model om (`mcp__omkit__run_om` / `omkit run`), read `result.json`: every trajectory present, proofs ok, no `map code not resolved` warnings; open `report.html` (Task 6 Step 4).

### Task 9: Docs

**Files:**

- Modify: `packages/omkit/MAPS.md` (rewrite with the shop example: map, landmarks, trajectory file, proofs, report), `packages/omkit/README.md` (maps section), `docs/src/omkit/*.tskb.tsx` that mention `RuntimeMap`/`node(`/`codeNode` (`grep -rln "RuntimeMap\|codeNode\|omkit/maps" docs/src`), `om/README.md`.
- [ ] **Step 1:** Rewrite. **Step 2:** `npm run build:docs` → succeeds. **Step 3:** `npx vitest run` (root) and `cd packages/omkit && npx tsc --noEmit && npm run lint` → clean.
