import path from "node:path";
import { z } from "zod";
import type { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { checkArgs } from "./validate.ts";
import { readVerdict, readVerdictAt } from "./verdict.ts";
import { latestRun, resolveRunFolder, runFileLinks } from "./resources.ts";
// Exception to the mcp boundary: prune_runs deletes run folders, which only the output layer knows
// how to lay out. Move pruning below the client to lift this.
// eslint-disable-next-line no-restricted-imports
import { describePrune, parseAge, pruneRuns } from "../output/folder/prune.ts";
import { hostFile, hostFolderName } from "./action-identity.ts";
import { publicEntry, tailFile, tailLive } from "./tail.ts";
import { attachElicitation, attachProgress } from "./progress.ts";
import type { LiveRun, RunRegistry } from "./runs.ts";
import type { OmkitClient } from "../client/index.ts";
import type { RegistrationSet } from "../client/registry.ts";
import type { RunSession, Verdict } from "../client/types.ts";

/**
 * How long a "settling" run gets before the server gives up on it. Generous: a real smoke
 * suite can take minutes, and a backstop that fires early is worse than none.
 *
 * This is a server-side safety net, not a promise the call will be awaited — MCP client
 * timeouts are client-side and typically far shorter. Anything routinely over about a
 * minute belongs in `start_om`.
 */
const SETTLE_TIMEOUT_MS = 10 * 60 * 1000;

/** How long teardown gets to finish writing the run folder after a backstop cancel. */
const TEARDOWN_GRACE_MS = 10_000;

/**
 * How long `start_om` waits for a run to come up when asked to. A dev stack that cold-starts
 * a bundler and a browser can take a minute; past this the handle comes back with
 * `up: false` and the run carries on — the wait is a convenience, not a gate.
 */
const UP_TIMEOUT_MS = 2 * 60 * 1000;

/** The longest delay `setTimeout` can hold; anything above it fires at once. */
const MAX_WAIT_MS = 2_147_483_647;

/**
 * `promise`, but only for so long: resolves undefined once `ms` have passed, or as soon as
 * `signal` aborts. Only the wait ends — whatever `promise` stands for goes on.
 */
export async function within<T>(
  promise: Promise<T>,
  ms: number,
  signal?: AbortSignal
): Promise<T | undefined> {
  if (signal?.aborted) return undefined;
  let giveUp!: () => void;
  const gaveUp = new Promise<undefined>((resolve) => (giveUp = () => resolve(undefined)));
  const timer = setTimeout(giveUp, ms);
  signal?.addEventListener("abort", giveUp);
  try {
    return await Promise.race([promise, gaveUp]);
  } finally {
    clearTimeout(timer);
    signal?.removeEventListener("abort", giveUp);
  }
}

/**
 * Wait for a run to settle, or cancel it and report that it did not.
 *
 * `mode` is the author's claim, and a wrong claim would otherwise hang the tool call until
 * the *client* times out — which surfaces as a transport error with no run folder and
 * nothing to read. Cancelling instead turns the mistake into a message that names it, and
 * the run still writes its folder on the way down, so there is something to inspect.
 */
async function settleWithin(session: RunSession, ms: number): Promise<Verdict | undefined> {
  let timer: NodeJS.Timeout | undefined;
  const expired = new Promise<undefined>((resolve) => {
    timer = setTimeout(() => resolve(undefined), ms);
  });
  try {
    const winner = await Promise.race([session.result, expired]);
    if (winner) return winner;
    session.cancel();
    // Give teardown a chance to finish writing before reporting; the run is already lost
    // either way, so a slow teardown must not extend the wait indefinitely.
    await Promise.race([
      session.result,
      new Promise((resolve) => setTimeout(resolve, TEARDOWN_GRACE_MS)),
    ]);
    return undefined;
  } finally {
    clearTimeout(timer);
  }
}

/** Everything the tools need. Passed in so the server stays assembly and these stay logic. */
export interface ToolContext {
  readonly client: OmkitClient;
  /** Project root — run folders resolve under `<root>/logs`. */
  readonly root: string;
  /** Every run this server started, live or settled. */
  readonly runs: RunRegistry;
}

/**
 * One entry in `list_oms`: an om or an exposed action, flattened into a single list so a
 * client has one place to look for "what can I call". `kind` says which it is, because an
 * action's caveats differ — see the action-host notes in the spec.
 */
export interface ToolEntry {
  readonly kind: "om" | "action";
  readonly name: string;
  readonly mode: "settling" | "long-lived";
  readonly file: string;
  readonly summary?: string;
  /** `<name>-<hash8>` — where this entry's runs land under `logs/`. Oms only. */
  readonly folderName?: string;
  /** The exported binding an action-backed tool is invoked through. Actions only. */
  readonly exportName?: string;
  readonly inputSchema?: Record<string, unknown>;
  /** Set when the entry cannot be called, with the reason. */
  readonly unavailable?: string;
}

const entryShape = {
  kind: z.enum(["om", "action"]),
  name: z.string(),
  mode: z.enum(["settling", "long-lived"]),
  file: z.string(),
  summary: z.string().optional(),
  folderName: z.string().optional(),
  exportName: z.string().optional(),
  inputSchema: z.record(z.string(), z.unknown()).optional(),
  unavailable: z.string().optional(),
};

/**
 * The process-lifetime registry cache. Discovery forks a child and imports user code, so
 * it is far too expensive to repeat per tool call; a client that has changed a file asks
 * for `refresh: true`. (Watching for changes and emitting `tools/list_changed` is
 * deferred — the tool list itself never changes, only what `list_oms` returns.)
 */
function createRegistryCache(client: OmkitClient): (refresh?: boolean) => Promise<RegistrationSet> {
  let cached: Promise<RegistrationSet> | undefined;
  return (refresh = false) => {
    if (refresh || !cached) cached = client.discoverRegistrations();
    return cached;
  };
}

/** Flatten a registration set into the entries a client may call, dropping the rest. */
export function toEntries(set: RegistrationSet): ToolEntry[] {
  const entries: ToolEntry[] = [];
  for (const om of set.oms) {
    if (!om.mcp) continue; // exposure is opt-in
    entries.push({
      kind: "om",
      name: om.name,
      mode: om.mcp.mode,
      file: om.file,
      folderName: om.folderName,
      ...(om.summary ? { summary: om.summary } : {}),
      ...(om.inputSchema ? { inputSchema: om.inputSchema } : {}),
      ...(om.unavailable ? { unavailable: om.unavailable } : {}),
    });
  }
  for (const a of set.actions) {
    if (!a.mcp) continue;
    entries.push({
      kind: "action",
      name: a.name,
      mode: a.mcp.mode,
      file: a.file,
      exportName: a.exportName,
      ...(a.summary ? { summary: a.summary } : {}),
      ...(a.inputSchema ? { inputSchema: a.inputSchema } : {}),
      ...(a.unavailable ? { unavailable: a.unavailable } : {}),
    });
  }
  return entries;
}

/**
 * Every tool result carries a text block as well as `structuredContent`: a client that
 * ignores structured output still sees the answer. Return types are inferred so they stay
 * assignable to the SDK's `CallToolResult` union — annotating them as tuples does not.
 */
export function both<T>(structuredContent: T) {
  return {
    content: [{ type: "text" as const, text: JSON.stringify(structuredContent, null, 2) }],
    structuredContent,
  };
}

/** A tool failure, in MCP's shape: a message the model can act on, not a thrown stack. */
export function toolError(message: string) {
  return { content: [{ type: "text" as const, text: message }], isError: true as const };
}

/**
 * What `get_run` says about a run that has not settled. The dated folder is stamped inside
 * the child, which reports it just before the body runs; `folder` is empty only in the moment
 * between the fork and that report.
 */
function runningReport(live: LiveRun) {
  return {
    status: "running" as const,
    name: live.name,
    up: live.up !== undefined,
    folder: live.folder ?? "",
  };
}

export function registerTools(server: McpServer, ctx: ToolContext): void {
  const registry = createRegistryCache(ctx.client);

  server.registerTool(
    "list_oms",
    {
      title: "List runnable omkit oms and actions",
      description:
        "Lists everything this project exposes over MCP: its name, what it does, whether " +
        "it settles on its own, and the JSON Schema for its arguments. Call this before " +
        "run_om or start_om — their `args` are not described by their own input schemas. The " +
        "full list can be long; pass `match` to get only the entries you are looking for.",
      inputSchema: {
        match: z
          .string()
          .optional()
          .describe("Only entries whose name or summary contains this text, in any case."),
        refresh: z
          .boolean()
          .optional()
          .describe("Re-import the project's files. Use after editing an om or action."),
      },
      outputSchema: {
        entries: z.array(z.object(entryShape)),
        warnings: z.array(z.string()),
      },
      annotations: { readOnlyHint: true, openWorldHint: false },
    },
    async ({ match, refresh }) => {
      const set = await registry(refresh);
      const wanted = match?.toLowerCase() ?? "";
      const entries = toEntries(set).filter((e) =>
        [e.name, e.summary ?? ""].some((text) => text.toLowerCase().includes(wanted))
      );
      return both({ entries, warnings: set.warnings });
    }
  );

  /** Find an exposed entry by name. Oms win a collision — they are the primary surface. */
  const findEntry = async (name: string): Promise<ToolEntry | undefined> => {
    const entries = toEntries(await registry());
    return (
      entries.find((e) => e.kind === "om" && e.name === name) ??
      entries.find((e) => e.name === name)
    );
  };

  const notRunnable = (name: string, entry: ToolEntry | undefined): string | undefined => {
    if (!entry) return `no om or action named "${name}" is exposed. Call list_oms.`;
    if (entry.unavailable) return `"${name}" is unavailable: ${entry.unavailable}`;
    return undefined;
  };

  /**
   * The gate both launching tools pass through: the entry must exist, be callable, be of a
   * mode the tool accepts, and be handed arguments that at least look right — all before
   * anything is forked. Mode is checked ahead of arguments on purpose: "use start_om" is
   * the answer a caller needs first, and a missing argument would only bury it.
   */
  const admit = async (
    name: string,
    args: Record<string, unknown>,
    accepts: { settlingOnly?: boolean } = {}
  ): Promise<{ ok: true; entry: ToolEntry } | { ok: false; refusal: string }> => {
    const entry = await findEntry(name);
    const refusal = notRunnable(name, entry);
    if (refusal || !entry) return { ok: false, refusal: refusal! };
    if (accepts.settlingOnly && entry.mode === "long-lived") {
      return {
        ok: false,
        refusal: `"${name}" is long-lived — start it with start_om, not run_om.`,
      };
    }
    const problems = checkArgs(entry.inputSchema, args);
    if (problems.length) return { ok: false, refusal: problems.join("\n") };
    return { ok: true, entry };
  };

  /**
   * Launch an entry as a supervised run.
   *
   * `OMKIT_ROOT` is this server's own root, stated rather than inherited: resources here
   * resolve under `<root>/logs`, so a run that writes its folder anywhere else is a run this
   * same server cannot serve, and `get_run`'s resource links would point at nothing. The
   * client would default it to the project owning the tsconfig — the same directory in
   * practice — but "the server serves what it writes" should not rest on the two agreeing.
   *
   * The working directory is another matter. An om starts in its own file's folder, the
   * client's default, so a relative path in it means the same here as from a terminal. An
   * action has no om of its own and the host's folder is inside omkit, so it gets the root.
   */
  const launch = (entry: ToolEntry, args: Record<string, unknown>): LiveRun => {
    // An action cannot run standalone, so an action-backed tool forks omkit's shipped host
    // om instead of the action's own file — which defines no om at all.
    const isAction = entry.kind === "action";
    const file = isAction ? hostFile() : entry.file;
    const env: Record<string, string> = {
      OMKIT_ROOT: ctx.root,
      ...(isAction
        ? {
            OMKIT_ACTION_FILE: entry.file,
            OMKIT_ACTION_NAME: entry.name,
            OMKIT_ACTION_EXPORT: entry.exportName!,
            OMKIT_ACTION_ARGS: JSON.stringify(args),
          }
        : { OMKIT_ARGS: JSON.stringify(args) }),
    };
    const folderName = isAction
      ? hostFolderName(entry.name, entry.file)
      : (entry.folderName ?? entry.name);
    const session = ctx.client.run(file, { env, ...(isAction && { cwd: ctx.root }) });
    return ctx.runs.start(entry.name, folderName, session);
  };

  server.registerTool(
    "run_om",
    {
      title: "Run an om and wait for its verdict",
      description:
        "Runs a settling om (or an exposed action) to completion and returns whether it " +
        "passed, where its run folder is, its assert tally, any failures, and — as `value` — " +
        "what it returned (an action's result travels back here). Call list_oms first to " +
        "learn what `args` to pass. A long-lived entry is refused — use start_om for those. " +
        "Use start_om too for anything that takes more than about a minute, or to run several " +
        "oms at once (a client may queue run_om calls), then wait with get_run's `waitMs`.",
      inputSchema: {
        name: z.string().describe("The om or action name, as reported by list_oms."),
        args: z
          .record(z.string(), z.unknown())
          .optional()
          .describe("Arguments matching the entry's inputSchema from list_oms."),
        settleTimeoutMs: z
          .number()
          .int()
          .positive()
          .max(MAX_WAIT_MS)
          .optional()
          .describe("How long to wait for the run to settle before giving up. Default 10 minutes."),
      },
      outputSchema: {
        ok: z.boolean(),
        folder: z.string(),
        assertions: z.object({ passed: z.number(), failed: z.number() }),
        failures: z.array(z.object({ action: z.string(), error: z.string() })),
        summary: z.array(z.string()),
        value: z
          .unknown()
          .optional()
          .describe(
            "What the om body (or the hosted action) returned, when it returned something."
          ),
      },
      annotations: { readOnlyHint: false, destructiveHint: true, openWorldHint: true },
    },
    async ({ name, args, settleTimeoutMs }, extra) => {
      const admitted = await admit(name, args ?? {}, { settlingOnly: true });
      if (!admitted.ok) return toolError(admitted.refusal);
      const { entry } = admitted;

      const run = launch(entry, args ?? {});
      // This request lives for the whole run, so it can carry progress and it owns the
      // run's cancellation: `extra.signal` aborting means the client withdrew the call.
      attachProgress(run.session, extra);
      attachElicitation(server, run.session);
      const timeout = settleTimeoutMs ?? SETTLE_TIMEOUT_MS;
      const settled = await settleWithin(run.session, timeout);
      if (!settled) {
        return toolError(
          `"${name}" is declared settling but did not settle within ${timeout}ms, so it ` +
            `was cancelled. If it is meant to stay up, declare ` +
            `.mcp({ mode: "long-lived" }) and start it with start_om.`
        );
      }
      return both(await readVerdict(settled));
    }
  );

  server.registerTool(
    "start_om",
    {
      title: "Start an om without waiting for it",
      description:
        "Starts an om or exposed action and returns a handle. Use this for a long-lived " +
        "entry (a server, a watcher), or for a long suite you want to check on later. Pass " +
        "`waitUntilUp: true` to return only once the om's body has returned — for a dev " +
        "stack, once it is up and can be driven — rather than as soon as it is forked. " +
        "Follow up with get_run, tail_run and cancel_run. To wait for the run to finish, pass " +
        "`waitMs` to get_run; for several oms at once, start each one, then wait for each.",
      inputSchema: {
        name: z.string().describe("The om or action name, as reported by list_oms."),
        args: z.record(z.string(), z.unknown()).optional(),
        waitUntilUp: z
          .boolean()
          .optional()
          .describe(
            "Wait for the body to return before answering. The result then says `up: true` " +
              "and names the run folder; if it takes longer than upTimeoutMs the handle comes " +
              "back anyway with `up: false` and the run keeps going."
          ),
        upTimeoutMs: z
          .number()
          .int()
          .positive()
          .max(MAX_WAIT_MS)
          .optional()
          .describe("How long waitUntilUp waits. Default 2 minutes."),
      },
      outputSchema: {
        runId: z.string(),
        name: z.string(),
        // The dated run folder does not exist yet — this is the folder *family*.
        folderName: z.string(),
        mode: z.enum(["settling", "long-lived"]),
        up: z.boolean().describe("Whether the om's body had returned when this answered."),
        folder: z
          .string()
          .describe("The dated run folder — empty if the run had not reported it yet."),
      },
      annotations: { readOnlyHint: false, destructiveHint: true, openWorldHint: true },
    },
    async ({ name, args, waitUntilUp, upTimeoutMs }) => {
      const admitted = await admit(name, args ?? {});
      if (!admitted.ok) return toolError(admitted.refusal);
      const { entry } = admitted;

      const run = launch(entry, args ?? {});
      // Elicitation only — deliberately no `attachProgress`. This request ends as soon as
      // the handle is returned, so its `extra.signal` aborts immediately, and wiring that
      // to `session.cancel()` would kill the run this tool exists to keep alive. A client
      // that wants progress from a started run polls `tail_run`.
      attachElicitation(server, run.session);
      // Optionally hold the answer until the body has returned. Bounded, and never an
      // error: the run is not at fault for a client that would not wait long enough.
      const up = waitUntilUp ? await within(run.whenUp, upTimeoutMs ?? UP_TIMEOUT_MS) : undefined;
      return both({
        runId: run.id,
        name: entry.name,
        folderName: run.folderName,
        mode: entry.mode,
        up: up !== undefined,
        folder: run.folder ?? "",
      });
    }
  );

  server.registerTool(
    "get_run",
    {
      title: "Check on a run",
      description:
        "Reports whether a run is still going — and, for one still going, whether its body " +
        "has returned yet (`up`, the moment a long-lived stack can be driven) — and, once it " +
        "has settled, its verdict and links to the files it produced. `run` is a runId from " +
        "start_om, or a run folder path under logs/. Pass `waitMs` to wait for the run to " +
        "settle instead of polling. Your client may have its own limit for one call, so make a " +
        "long wait several calls.",
      inputSchema: {
        run: z.string(),
        waitMs: z
          .number()
          .int()
          .positive()
          .max(MAX_WAIT_MS)
          .optional()
          .describe(
            "Answer when the run settles, or after this many milliseconds if it is still " +
              "going — then with `running`, as without it. The run itself is never affected."
          ),
      },
      outputSchema: {
        status: z.enum(["running", "settled"]),
        name: z.string(),
        folder: z.string(),
        up: z
          .boolean()
          .optional()
          .describe("While running: whether the om's body has returned. Absent once settled."),
        ok: z.boolean().optional(),
        assertions: z.object({ passed: z.number(), failed: z.number() }).optional(),
        failures: z.array(z.object({ action: z.string(), error: z.string() })).optional(),
        summary: z.array(z.string()).optional(),
        value: z.unknown().optional(),
      },
      annotations: { readOnlyHint: true, openWorldHint: false },
    },
    async ({ run, waitMs }, extra) => {
      const live = ctx.runs.get(run);
      // The signal ends the wait and nothing else: a client that drops this call has stopped
      // asking about the run, not asked for it to stop.
      if (live && waitMs !== undefined) await within(live.whenSettled, waitMs, extra.signal);
      if (live?.status === "running") return both(runningReport(live));

      // A run this server started, or a folder already on disk — confined either way. A run
      // that died before it had a folder is still a run: its folder is "", and it failed.
      const folder = live?.verdict?.folder ?? resolveRunFolder(ctx.root, run);
      if (folder === undefined) {
        return toolError(`no run "${run}" — pass a runId from start_om, or a folder under logs/.`);
      }
      const name = live?.name ?? path.basename(path.resolve(folder, "../.."));
      const verdict = live?.verdict ? await readVerdict(live.verdict) : await readVerdictAt(folder);

      // Links, not inlined content: `raw.jsonl` on a long run is megabytes, and a model
      // should read only what it turns out to need.
      const structuredContent = { status: "settled" as const, name, ...verdict };
      return {
        content: [
          { type: "text" as const, text: JSON.stringify(structuredContent, null, 2) },
          ...(folder ? runFileLinks(ctx.root, folder) : []),
        ],
        structuredContent,
      };
    }
  );

  server.registerTool(
    "cancel_run",
    {
      title: "Cancel a running om",
      description:
        "Tears a run down gracefully. It still finishes writing its run folder, so the " +
        "logs and verdict of a cancelled run stay readable afterwards.",
      inputSchema: { runId: z.string() },
      outputSchema: { runId: z.string(), cancelled: z.boolean() },
      annotations: { readOnlyHint: false, destructiveHint: true, idempotentHint: true },
    },
    async ({ runId }) => {
      const live = ctx.runs.get(runId);
      if (!live) return toolError(`no run "${runId}".`);
      // Already settled is not an error — cancelling twice, or cancelling something that
      // finished on its own, is a reasonable thing for a client to do.
      if (live.status === "settled") return both({ runId, cancelled: false });
      live.session.cancel();
      return both({ runId, cancelled: true });
    }
  );

  server.registerTool(
    "tail_run",
    {
      title: "Read a run's log from a cursor",
      description:
        "Returns log lines after `cursor`, from the live run while it is going and from " +
        "its raw.jsonl once it has settled. Pass the returned nextCursor back to continue. " +
        "`run` is a runId from start_om, or a run folder path under logs/.",
      inputSchema: {
        run: z.string(),
        cursor: z.number().int().nonnegative().optional().describe("0, or the last nextCursor."),
        limit: z.number().int().positive().max(1000).optional().describe("Default 200."),
      },
      outputSchema: {
        entries: z.array(
          z.object({
            sequence: z.number(),
            ts: z.number(),
            path: z.string(),
            level: z.string(),
            source: z.string(),
            message: z.string(),
          })
        ),
        nextCursor: z.number(),
        dropped: z.number(),
        status: z.enum(["running", "settled"]),
      },
      annotations: { readOnlyHint: true, openWorldHint: false },
    },
    async ({ run, cursor = 0, limit = 200 }) => {
      const live = ctx.runs.get(run);
      // Still going, or over without ever having had a folder: the buffer is all there is.
      if (live && !live.verdict?.folder) {
        const tail = tailLive(live, cursor, limit);
        return both({ ...tail, entries: tail.entries.map(publicEntry), status: live.status });
      }
      const folder = live?.verdict?.folder ?? resolveRunFolder(ctx.root, run);
      if (folder === undefined) {
        return toolError(`no run "${run}" — pass a runId from start_om, or a folder under logs/.`);
      }
      const tail = tailFile(folder, cursor, limit);
      return both({ ...tail, entries: tail.entries.map(publicEntry), status: "settled" as const });
    }
  );

  server.registerTool(
    "prune_runs",
    {
      title: "Delete old run folders from logs/",
      description:
        "Deletes run folders under logs/. With no options it removes runs older than a week. " +
        "`olderThan` takes an age like 7d, 12h or 2w; `all` removes every run; `keepLatest` " +
        "never removes an om's newest run (on its own: remove all but those). Runs still in " +
        "progress are skipped. Pass `dryRun: true` to see what would go first.",
      inputSchema: {
        olderThan: z.string().optional().describe("An age: 7d, 12h, 2w, 30m. Default 7d."),
        all: z.boolean().optional().describe("Remove every run."),
        keepLatest: z.boolean().optional().describe("Keep each om's newest run."),
        dryRun: z.boolean().optional().describe("List what would be removed; delete nothing."),
      },
      outputSchema: {
        summary: z.string(),
        dryRun: z.boolean(),
        removed: z.array(z.object({ om: z.string(), dir: z.string(), bytes: z.number() })),
        skipped: z.array(z.object({ dir: z.string(), reason: z.string() })),
        kept: z.number(),
        bytes: z.number(),
      },
      annotations: { readOnlyHint: false, destructiveHint: true, openWorldHint: false },
    },
    async ({ olderThan, all, keepLatest, dryRun }) => {
      let olderThanMs: number | undefined;
      if (olderThan !== undefined) {
        olderThanMs = parseAge(olderThan);
        if (olderThanMs === undefined)
          return toolError(`olderThan takes an age like 7d, 12h, 2w or 30m, not "${olderThan}".`);
      }
      // A run this server started and is still going. Until it reports its folder, the om's
      // newest one is the best guess at where it writes.
      const protect = ctx.runs
        .all()
        .filter((r) => r.status === "running")
        .map((r) => r.folder ?? latestRun(ctx.root, r.folderName))
        .filter((d): d is string => d !== undefined);
      const result = pruneRuns(ctx.root, {
        ...(olderThanMs === undefined ? {} : { olderThanMs }),
        all: all ?? false,
        keepLatest: keepLatest ?? false,
        dryRun: dryRun ?? false,
        protect,
      });
      return both({
        summary: describePrune(result),
        dryRun: result.dryRun,
        removed: [...result.removed],
        skipped: [...result.skipped],
        kept: result.kept,
        bytes: result.bytes,
      });
    }
  );
}
