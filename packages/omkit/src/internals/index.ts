/**
 * omkit/internals — the engine's own parts: the execution tree, the output pipeline, and the
 * process layer. Exported so code can *refer* to them (a view of omkit's runtime, a tool that
 * inspects it), not to replace `om(...)` / `action(...)`. Not a stable API: these move as the
 * engine does.
 *
 * Re-exports only. These are the very module instances a run uses — importing them starts,
 * patches, or registers nothing.
 *
 * @internal
 */
export { ExecutionTree } from "../core/ExecutionTree.ts";
export { ActionRun } from "../core/ActionRun.ts";
export { Supervisor } from "../core/interaction.ts";

export { LogStore } from "../output/log/LogStore.ts";
export { RawStream } from "../output/log/RawStream.ts";
export { LiveRenderer } from "../output/LiveRenderer.ts";
export { RunFolder } from "../output/folder/RunFolder.ts";
export { SnapshotStore } from "../output/snapshot/SnapshotStore.ts";
export { ArtifactStore } from "../output/artifact/ArtifactStore.ts";
export { writeNodeLogs } from "../output/writers/NodeLogWriter.ts";
export { writeRollup } from "../output/writers/RollupWriter.ts";
export { writeResult } from "../output/writers/ResultWriter.ts";
export { writeReport } from "../output/writers/ReportWriter.ts";

export type { LogEntry, LogLink } from "../foundation/LogEntry.ts";

export { createProc, procRegistry } from "../system/proc.ts";
export { ProcRegistry } from "../system/procRegistry.ts";
