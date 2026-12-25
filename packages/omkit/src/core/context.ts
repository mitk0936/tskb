import { AsyncLocalStorage } from "node:async_hooks";
import type { ActionRun } from "./ActionRun.ts";

/**
 * Holds the **current node** for the duration of an exec. Read when an action is
 * launched (to find its parent) and by console capture (to attribute a `console.*`
 * line) — the single ambient mechanism that replaces `nod` and makes scoping
 * compose without threading anything by hand.
 */
export const currentNode = new AsyncLocalStorage<ActionRun>();

/**
 * The node whose `on(...)` handler is running, as well as {@link currentNode}. A handler is meant
 * to run later, so a step it starts once that node has finished was not left behind by mistake.
 */
export const handlerOf = new AsyncLocalStorage<ActionRun | undefined>();
