import { afterEach, beforeEach, describe, expect, test } from "vitest";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { InMemoryTransport } from "@modelcontextprotocol/sdk/inMemory.js";
import { createMcpServer } from "../../../src/mcp/server.ts";
import type { OmkitClient, RunSession } from "../../../src/client/index.ts";
import { fakeSession } from "../../support/fake-session.ts";

const stubClient: OmkitClient = {
  tsconfig: "tsconfig.omkit.json",
  discover: async () => ({ oms: [], actions: [], warnings: [] }),
  discoverRegistrations: async () => ({ oms: [], actions: [], warnings: [] }),
  run: () => {
    throw new Error("not used in this test");
  },
  runBare: async () => 0,
  check: async () => [],
};

let root: string;
let mcp: Client | undefined;

beforeEach(() => {
  // The real path: the temp dir can be a short 8.3 name on Windows, or a symlink on macOS.
  root = fs.realpathSync.native(fs.mkdtempSync(path.join(os.tmpdir(), "omkit-prune-mcp-")));
});
afterEach(async () => {
  await mcp?.close();
  mcp = undefined;
  fs.rmSync(root, { recursive: true, force: true });
});

async function connect(client = stubClient): Promise<Client> {
  const server = createMcpServer({ client, root });
  const [clientSide, serverSide] = InMemoryTransport.createLinkedPair();
  mcp = new Client({ name: "test", version: "0" });
  await Promise.all([mcp.connect(clientSide), server.connect(serverSide)]);
  return mcp;
}

/** A settled run folder named for a day long past, so any age cut reaches it. */
function oldRun(om: string, date: string, time = "10-00-00"): string {
  const dir = path.join(root, "logs", om, date, time);
  fs.mkdirSync(dir, { recursive: true });
  fs.writeFileSync(path.join(dir, "result.json"), "{}");
  return dir;
}

/** A run folder with no verdict, last written to too long ago for prune itself to call it live. */
function quietRun(om: string, date: string): string {
  const dir = path.join(root, "logs", om, date, "10-00-00");
  fs.mkdirSync(dir, { recursive: true });
  const log = path.join(dir, "main.log");
  fs.writeFileSync(log, "up\n");
  fs.utimesSync(log, new Date(date), new Date(date));
  return dir;
}

/** A client with one om, `dev`, whose runs are the given sessions, in order. */
function clientRunning(...sessions: RunSession[]): OmkitClient {
  const dev = {
    name: "dev",
    file: "dev.ts",
    folderName: "dev-a1b2c3d4",
    mcp: { mode: "long-lived" as const },
  };
  return {
    ...stubClient,
    discoverRegistrations: async () => ({ oms: [dev], actions: [], warnings: [] }),
    run: () => sessions.shift()!,
  };
}

type Pruned = {
  summary: string;
  removed: { dir: string }[];
  skipped: { dir: string; reason: string }[];
  kept: number;
  dryRun: boolean;
};

describe("prune_runs", () => {
  test("is listed as a destructive tool", async () => {
    const { tools } = await (await connect()).listTools();
    const tool = tools.find((t) => t.name === "prune_runs");
    expect(tool?.annotations?.destructiveHint).toBe(true);
  });

  test("dry run lists, then a real run removes, runs older than the default week", async () => {
    const dir = oldRun("smoke-a1b2c3d4", "2020-01-01");
    const client = await connect();
    const dry = await client.callTool({ name: "prune_runs", arguments: { dryRun: true } });
    expect((dry.structuredContent as Pruned).removed.map((r) => r.dir)).toEqual([dir]);
    expect(fs.existsSync(dir)).toBe(true);

    const real = await client.callTool({ name: "prune_runs", arguments: {} });
    const out = real.structuredContent as Pruned;
    expect(out.summary).toMatch(/^removed 1 run/);
    expect(fs.existsSync(dir)).toBe(false);
  });

  test("keepLatest keeps each om's newest", async () => {
    const older = oldRun("smoke-a1b2c3d4", "2020-01-01");
    const newest = oldRun("smoke-a1b2c3d4", "2020-01-02");
    const res = await (
      await connect()
    ).callTool({ name: "prune_runs", arguments: { keepLatest: true } });
    expect((res.structuredContent as Pruned).removed.map((r) => r.dir)).toEqual([older]);
    expect(fs.existsSync(newest)).toBe(true);
  });

  test("leaves every live run of an om alone, not only its newest", async () => {
    const [first, second] = [fakeSession(), fakeSession()];
    const client = await connect(clientRunning(first.session, second.session));
    await client.callTool({ name: "start_om", arguments: { name: "dev" } });
    await client.callTool({ name: "start_om", arguments: { name: "dev" } });
    const older = quietRun("dev-a1b2c3d4", "2020-01-01");
    const newer = quietRun("dev-a1b2c3d4", "2020-01-02");
    first.fire("started", { folder: older });
    second.fire("started", { folder: newer });

    const res = await client.callTool({ name: "prune_runs", arguments: { all: true } });
    const out = res.structuredContent as Pruned;
    expect(out.removed.map((r) => r.dir)).toEqual([]);
    expect(out.skipped).toEqual([
      { dir: older, reason: "running" },
      { dir: newer, reason: "running" },
    ]);
    expect(fs.existsSync(older)).toBe(true);
  });

  test("leaves the om's newest run alone while a live run has not named its folder", async () => {
    const client = await connect(clientRunning(fakeSession().session));
    await client.callTool({ name: "start_om", arguments: { name: "dev" } });
    const older = quietRun("dev-a1b2c3d4", "2020-01-01");
    const newest = quietRun("dev-a1b2c3d4", "2020-01-02");

    const res = await client.callTool({ name: "prune_runs", arguments: { all: true } });
    expect((res.structuredContent as Pruned).removed.map((r) => r.dir)).toEqual([older]);
    expect(fs.existsSync(newest)).toBe(true);
  });

  test("refuses an age it cannot read", async () => {
    const res = await (
      await connect()
    ).callTool({ name: "prune_runs", arguments: { olderThan: "eventually" } });
    expect(res.isError).toBe(true);
  });
});
