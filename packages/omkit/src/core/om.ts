import { ExecutionTree } from "./ExecutionTree.ts";
import { callerSite, siteFile } from "../foundation/callsite.ts";
import { describeSchema, isDiscovering, reportOm } from "./discovery-mode.ts";
import { activeSupervisor } from "./interaction.ts";
import { jsonAnswerComplete, resolveArgs, type AskSpec } from "./args.ts";
import { schemaSecretFields } from "./secretArg.ts";
import { OPAQUE } from "./schema-hint.ts";
import { normalizeDescription } from "./description.ts";
import { loadProjectConfig } from "./loadProjectConfig.ts";
import type { OmkitProjectConfig } from "../foundation/projectConfig.ts";
import { trajectoryInputOf, type TrajectoryInput } from "../foundation/evidence.ts";
import type {
  Awaitable,
  Exec,
  InferSchema,
  McpExposure,
  OmBuilder,
  OmBuilderArgs,
  OmContext,
  OmDescription,
  ResolvedMcpExposure,
  ZodTypeLike,
} from "./types.ts";

function assertName(name: string): void {
  if (typeof name !== "string" || name.trim() === "") {
    throw new Error("om(name) requires a non-empty name — it identifies the run in logs/");
  }
}

/**
 * `listed` plus each value's trajectory input. Anything that is not a `map.trajectory(...)` is
 * refused, and so are trajectories on two different maps — here, at `.trajectories(...)`, before
 * any run exists, rather than half-way through starting one.
 */
function withTrajectories(
  listed: readonly TrajectoryInput[],
  list: readonly object[]
): TrajectoryInput[] {
  const added = list.map((t, i) => {
    const input = trajectoryInputOf(t);
    if (!input) {
      throw new Error(`om(...).trajectories(): argument ${i + 1} is not a map.trajectory(...)`);
    }
    return input;
  });
  const all = [...listed, ...added];
  const first = all[0];
  const other = all.find((t) => t.mapRef !== first?.mapRef);
  if (first && other) {
    const site = (s: string | undefined): string => s ?? "an unknown site";
    throw new Error(
      `om(...).trajectories(): a run draws through one map, but '${other.trajectory.name}' is on ` +
        `the map defined at ${site(other.map.definedAt)} and '${first.trajectory.name}' on the ` +
        `one defined at ${site(first.map.definedAt)}`
    );
  }
  return all;
}

/** Start the run: build the tree with the captured site and drive the body as the root. */
function launch(
  name: string,
  site: string | undefined,
  description: OmDescription | undefined,
  exposure: ResolvedMcpExposure | undefined,
  trajectories: readonly TrajectoryInput[],
  body: (ctx: OmContext) => Awaitable<unknown>,
  schema?: unknown
): Promise<void> {
  // Discovery: report what this om declares and start nothing.
  //
  // The guard belongs *here*, at the single choke point both `run()` methods funnel
  // through, for two reasons. `OmBuilderArgs.run` resolves args inside the run body, so a
  // guard one level up would reach `resolveArgs` first and prompt into a child nobody can
  // answer (or throw MissingArgsError) — neither is a discovery outcome. And
  // `new ExecutionTree(...)` creates the run's log folder in its constructor, so the
  // guard has to precede it or discovery litters `logs/` with empty runs.
  if (isDiscovering()) {
    const { inputSchema, schemaError } = describeSchema(schema);
    reportOm({
      kind: "om-registration",
      name,
      file: siteFile(site),
      description,
      mcp: exposure,
      inputSchema,
      schemaError,
    });
    return Promise.resolve();
  }

  if (ExecutionTree.current || starting) {
    throw new Error("an om() run is already active in this process");
  }
  // The config is read before the tree exists: the tree's redactor is built from it, and the
  // tree's constructor makes the run folder, so a config that fails leaves nothing behind.
  starting = true;
  return loadProjectConfig().then(
    ({ config }) => {
      starting = false;
      return start(name, site, description, exposure, trajectories, body, schema, config);
    },
    (error: unknown) => {
      starting = false;
      // Fail closed, before the body: a run must not start on a config it could not read.
      // Bare, this is the terminal; supervised, the supervisor keeps the child's last output
      // and shows it as the reason the run ended without reporting.
      process.stderr.write(`omkit: ${error instanceof Error ? error.message : String(error)}\n`);
      process.exitCode = 1;
    }
  );
}

/** Set while a run's config loads, so a second run can't start in that window. */
let starting = false;

/** Build the tree with the loaded config and drive the body as its root. */
function start(
  name: string,
  site: string | undefined,
  description: OmDescription | undefined,
  exposure: ResolvedMcpExposure | undefined,
  trajectories: readonly TrajectoryInput[],
  body: (ctx: OmContext) => Awaitable<unknown>,
  schema: unknown,
  config: OmkitProjectConfig
): Promise<void> {
  const tree = new ExecutionTree(name, site, description, exposure, config);
  ExecutionTree.current = tree;
  for (const t of trajectories) tree.addTrajectory(t);
  // The root's description and exposure live on the tree; its schema rides on the node.
  if (schema !== undefined) tree.root.meta = { describeArgs: () => describeSchema(schema) };

  const rootBody: Exec<object, unknown, unknown> = (ctx) =>
    body({
      signal: ctx.signal,
      untilAborted: ctx.untilAborted,
      logs: ctx.logs,
      tag: ctx.tag,
      cancel: () => tree.cancel(),
      assert: ctx.assert,
      snapshot: ctx.snapshot,
      artifact: ctx.artifact,
      artifactsFolder: ctx.artifactsFolder,
      secret: ctx.secret,
    });

  return tree.runRoot(rootBody);
}

class Builder implements OmBuilder {
  /** Carried into `ArgsBuilder` by `.args()`, which otherwise rebuilds the builder. */
  private description: OmDescription | undefined;
  /** Carried the same way, for the same reason — `.args()` returns a new object. */
  private exposure: ResolvedMcpExposure | undefined;
  /** The trajectories the run draws, listed with `.trajectories(...)`. */
  private listed: TrajectoryInput[] = [];

  constructor(
    private readonly name: string,
    /** Captured in `om()`, not here — the defining file must be the caller's, not om.ts. */
    private readonly site: string | undefined
  ) {}

  describe(description: OmDescription): OmBuilder {
    this.description = normalizeDescription(description);
    return this;
  }

  mcp(exposure: McpExposure = {}): OmBuilder {
    // The default is filled here, not at the reader, so every consumer sees one shape.
    this.exposure = { mode: exposure.mode ?? "settling" };
    return this;
  }

  trajectories(...trajectories: readonly object[]): OmBuilder {
    this.listed = withTrajectories(this.listed, trajectories);
    return this;
  }

  args<S extends ZodTypeLike>(schema: S): OmBuilderArgs<S> {
    return new ArgsBuilder<S>(
      this.name,
      this.site,
      schema,
      this.description,
      this.exposure,
      this.listed
    );
  }

  run(body: (ctx: OmContext) => Awaitable<unknown>): Promise<void> {
    // Carried onto the run for `omkit ls` and the MCP server; not read by the runtime yet.
    return launch(this.name, this.site, this.description, this.exposure, this.listed, body);
  }
}

/**
 * The builder after `.args(schema)`. Unlike an action's, the schema here is live: `.run`
 * resolves it before calling the body, so an om declares what it needs and omkit fills it
 * in. The site is the one `om()` captured — threaded through, never re-taken.
 */
class ArgsBuilder<S extends ZodTypeLike> implements OmBuilderArgs<S> {
  constructor(
    private readonly name: string,
    private readonly site: string | undefined,
    private readonly schema: S,
    private description: OmDescription | undefined,
    private exposure: ResolvedMcpExposure | undefined,
    private listed: TrajectoryInput[]
  ) {}

  describe(description: OmDescription): OmBuilderArgs<S> {
    this.description = normalizeDescription(description);
    return this;
  }

  mcp(exposure: McpExposure = {}): OmBuilderArgs<S> {
    this.exposure = { mode: exposure.mode ?? "settling" };
    return this;
  }

  trajectories(...trajectories: readonly object[]): OmBuilderArgs<S> {
    this.listed = withTrajectories(this.listed, trajectories);
    return this;
  }

  run(body: (ctx: OmContext, args: InferSchema<S>) => Awaitable<unknown>): Promise<void> {
    // Resolution happens inside the run, not before it: prompting is async, and the run
    // must already exist for the prompt and its answer to land on the timeline. A failure
    // to resolve is therefore an ordinary failure of the root node — logged, and the run
    // is marked failed — rather than a throw out of `om(...)`.
    return launch(
      this.name,
      this.site,
      this.description,
      this.exposure,
      this.listed,
      async (ctx) => {
        const args = (await resolveArgs(this.schema, {
          supplied: parseSuppliedArgs(),
          interactive: isInteractive(),
          ask: askForArg,
        })) as InferSchema<S>;
        await registerSecretArgs(this.schema, args);
        ExecutionTree.current?.setRootArgs(args);
        return body(ctx, args);
      },
      // Handed to `launch` for discovery only: in a real run the schema is resolved above,
      // inside the body. Discovery never reaches that body, so it converts the schema here.
      this.schema
    );
  }
}

/**
 * Register every `secret()` field's value before the args are recorded or the body sees them.
 * Only a string can be a secret value; any other value is named in a warning and left as is.
 */
async function registerSecretArgs(schema: ZodTypeLike, args: unknown): Promise<void> {
  const tree = ExecutionTree.current;
  if (!tree || typeof args !== "object" || args === null) return;
  for (const field of schemaSecretFields(schema)) {
    const value = (args as Record<string, unknown>)[field];
    if (value === undefined) continue;
    if (typeof value === "string") await tree.registerSecret(value, field);
    else tree.redactionWarning(`secret arg "${field}" is not a string and was not registered`);
  }
}

/** `OMKIT_ARGS` carries JSON — the only channel readable synchronously at `.run()`. */
function parseSuppliedArgs(): unknown {
  const raw = process.env.OMKIT_ARGS;
  // Read it once, then clear it from the environment so any subprocess this run spawns
  // (`command("npx omkit run other-om")`, a nested npm script, …) does not inherit this
  // run's args and resolve them against a completely different schema. Whoever launches an
  // omkit child sets that child's args explicitly.
  delete process.env.OMKIT_ARGS;
  if (!raw) return {};
  try {
    return JSON.parse(raw);
  } catch {
    throw new Error("OMKIT_ARGS is not valid JSON");
  }
}

/**
 * Supervised, or a real terminal. Otherwise nobody can answer a prompt and resolution must
 * fail fast instead of blocking on a question no one will see.
 */
function isInteractive(): boolean {
  return activeSupervisor() !== null || process.stdin.isTTY === true;
}

/**
 * Ask the user for one arg, via the `prompt` battery.
 *
 * The import is dynamic so that `import { om }` does not pull readline in, and because
 * `core` is otherwise not allowed to import `actions`. Be clear about what that costs: this
 * is a **deliberate, unenforced** runtime edge, not a permitted one. ESLint's
 * `no-restricted-imports` has no `ImportExpression` visitor, so a dynamic import is
 * *invisible* to the rule rather than allowed by it — the linter will not catch the next one
 * either, and nothing but this comment stands between here and a real dependency cycle.
 */
async function askForArg(spec: AskSpec): Promise<string> {
  const { prompt } = await import("../actions/prompt.ts");
  if (spec.kind === "json") {
    return prompt({
      kind: "multiline",
      message: `${spec.path} — JSON`,
      secret: spec.secret,
      // No sketch means `shapeHint` could not express the shape; a placeholder would tell
      // the user nothing about what to type, so the schema itself goes in its place.
      hint: spec.hint ?? JSON.stringify(spec.jsonSchema),
      // Not `"json"`: a JSON-kind arg may also be answered with the path to a JSON file, and
      // a path is not JSON, so a JSON-only terminator would never end the read. At a bare
      // terminal there is no EOF to fall back on, so the user would wait out the timeout —
      // three times. This is the same rule `coerce` reads the answer back with.
      until: jsonAnswerComplete,
      timeoutMs: 120_000,
    }).result;
  }
  // One line has no room for a raw schema, so an unsketchable scalar shows the placeholder.
  return prompt({
    message: `${spec.path} (${spec.hint ?? OPAQUE})`,
    secret: spec.secret,
    timeoutMs: 120_000,
  }).result;
}

/**
 * Define a run. `om(name)` returns a builder — chain `.describe(…)` and/or `.args(schema)`
 * and finish with `.run(body)`, which launches it as the root of a fresh
 * {@link ExecutionTree}. The name plus the absolute path of the calling file identify the
 * run; its log folder is `logs/<name>-<hash8>/…`, so same-named oms in different files
 * never share a folder.
 *
 * The call site is captured **here**, not in `.run()` (nor in `.args()`): `om(name)` is
 * where a run is defined, so a builder handed to (and run from) another file still hashes
 * to the file that defined it — see the run-folder-identity constraint doc.
 */
export function om(name: string): OmBuilder {
  assertName(name);
  // The removed two-argument form: JS callers would otherwise silently lose their body
  // to a builder nobody runs. TypeScript callers get a compile error before this.
  if (arguments.length > 1) {
    throw new Error(
      "om(name, body) was removed — use om(name).run(body). See the omkit CHANGELOG."
    );
  }
  return new Builder(name, callerSite()); // the om() call site — the run's defining script
}
