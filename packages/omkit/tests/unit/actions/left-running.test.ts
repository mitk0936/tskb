import { spawn, type ChildProcess } from "node:child_process";
import { mkdtemp, rm } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { afterEach, beforeEach, describe, expect, test } from "vitest";
import { tsxLoader } from "../../../src/client/runner.ts";

const fixture = path.resolve(import.meta.dirname, "../../fixtures/left-running/om.ts");
/** How long a process gets to exit after its om returned, before it counts as hanging. */
const EXIT_WITHIN_MS = 3_000;

let dir: string;
let child: ChildProcess | undefined;

beforeEach(async () => {
  dir = await mkdtemp(path.join(os.tmpdir(), "omkit-left-running-"));
});

afterEach(async () => {
  child?.kill();
  await rm(dir, { recursive: true, force: true, maxRetries: 5 });
});

/**
 * Run one case of the fixture in a process of its own: only there does something left running
 * show, as a process that never exits. Says how it ended, and the exit code if it exited by itself.
 */
function runCase(name: string): Promise<{ ended: string; exitCode: number | "never exited" }> {
  const env: NodeJS.ProcessEnv = { ...process.env, LEFT_RUNNING: name };
  delete env.OMKIT_SUPERVISED;
  const started = spawn(process.execPath, ["--import", tsxLoader, fixture], {
    cwd: dir,
    env,
    stdio: ["ignore", "pipe", "ignore"],
  });
  child = started;
  return new Promise((resolve) => {
    let output = "";
    let hung = false;
    let limit: ReturnType<typeof setTimeout> | undefined;
    started.stdout.on("data", (chunk) => {
      output += String(chunk);
      if (limit || !output.includes("om returned")) return;
      limit = setTimeout(() => {
        hung = true;
        started.kill();
      }, EXIT_WITHIN_MS);
    });
    started.on("close", (code) => {
      clearTimeout(limit);
      const ended = /om returned.*/.exec(output)?.[0] ?? output;
      resolve({ ended, exitCode: hung || code === null ? "never exited" : code });
    });
  });
}

describe("a battery leaves nothing running, so the process exits once its om returned", () => {
  test.each([
    ["tailLog: missing folder", "none", 0],
    ["tailLog: missing folder, fromStart", "none", 0],
    ["tailLog: the watch throws", "no watchers left", 0], // the om caught it
    ["watch: missing folder", "none", 0],
    ["tailLog: folder deleted while followed", "none", 0],
    ["watch: folder deleted while followed", "none", 0],
    ["watchDir: folder deleted while watched", "none", 0],
    ["watchDir: folder wiped as it stops", "none", 0],
    ["watchDir: a listener throws as it stops", "none", 1], // nobody could catch it: the run fails
  ])("%s", async (name, failure, exitCode) => {
    expect(await runCase(name)).toEqual({
      ended: `om returned · failure: ${failure} · watchers: 0`,
      exitCode,
    });
  });
});
