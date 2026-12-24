/**
 * omkit (refactored core) — the ExecutionTree model.
 *
 * A curated public surface. `om(name).run(body)` runs a linear orchestration as the root of
 * one run; `action(...)` defines typed units you launch by **calling** them;
 * `intent(name, fn)` marks the intent of a group of one-off calls (an inline anonymous
 * action; `step` is its deprecated alias). The run's introspectable output
 * is the on-disk `result.json` / `raw.jsonl` / `.log` files — the ExecutionTree
 * engine itself is internal and intentionally not exported.
 */
export { om } from "./core/om.ts";
export { action } from "./core/action.ts";
export { intent, step } from "./core/intent.ts";
export { CancelledError, isCancelled } from "./foundation/CancelledError.ts";
export { untilAborted } from "./foundation/untilAborted.ts";
export { defineConfig } from "./foundation/projectConfig.ts";
export { secret } from "./core/secretArg.ts";
export type {
  OmkitPlugin,
  OmkitProjectConfig,
  PatternRule,
  RedactInfo,
  RedactionConfig,
} from "./foundation/projectConfig.ts";

export type {
  Action,
  Activity,
  ActionContext,
  OmBuilder,
  OmBuilderArgs,
  OmContext,
  OmDescription,
} from "./core/types.ts";
export type { AssertRecord, SnapshotRecord, EvidenceRecord } from "./foundation/evidence.ts";
