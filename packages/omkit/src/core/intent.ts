import { callerSite } from "../foundation/callsite.ts";
import { ExecutionTree } from "./ExecutionTree.ts";
import type { ActionContext, Awaitable, Exec, LaunchSpec } from "./types.ts";

/**
 * Mark the intent of a group of one-off calls. `intent("seed the catalog", async (ctx) => …)`
 * wraps calls that are not worth a reusable `action(...)` definition under a name saying *why*
 * they run together, so the run's log, flow and timeline read as what the workflow meant to do
 * rather than as a flat list of calls.
 *
 * Mechanically it is an inline anonymous action: a child node under the ambient current action,
 * running `fn` with its own id/path/log, tags and error boundary. It resolves `fn`'s result and
 * throws on failure/cancel. For reusable, typed, event/handle-bearing units use `action(...)`.
 */
export function intent<Result>(
  name: string,
  fn: (ctx: ActionContext) => Awaitable<Result>
): Promise<Result> {
  // An intent is defined where it is written — the `intent(...)` call — so that is its site,
  // not this file (which is what routing through `action(name).run(fn)` would record).
  const site = callerSite();
  const spec: LaunchSpec = {
    name,
    args: [],
    tags: [],
    body: fn as unknown as Exec<object, unknown, unknown>,
    definedAt: site,
    calledAt: site,
    meta: { inline: true },
  };
  // `.result` already resolves the value and rejects on failure/cancel — exactly intent's contract.
  return ExecutionTree.require().launch(spec).result as Promise<Result>;
}

/**
 * @deprecated Renamed to {@link intent} — same signature, same behavior. `step` stays exported
 * so existing oms keep working; new code should say `intent(...)`.
 */
export const step: typeof intent = intent;
