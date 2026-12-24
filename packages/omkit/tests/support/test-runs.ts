/**
 * Where the oms that tests run write their run folders: a folder in the system temp directory,
 * so test output never piles up in the repo.
 *
 * vitest.config.ts gives it to every test as `OMKIT_ROOT`, the root a run folder goes under
 * (`$OMKIT_ROOT/logs/<om>-<hash>/…`). A test that needs a root of its own sets it and puts it back.
 *
 * As a global setup it also clears what earlier test runs left there, keeping each om's newest
 * run so a failure can still be looked at afterwards. A run still being written, by another test
 * run going at the same time, is never removed.
 */
import os from "node:os";
import path from "node:path";
import { pruneRuns } from "../../src/output/folder/prune.ts";

export const TEST_RUNS_ROOT = path.join(os.tmpdir(), "omkit-test-runs");

export function setup(): void {
  pruneRuns(TEST_RUNS_ROOT, { keepLatest: true });
}
