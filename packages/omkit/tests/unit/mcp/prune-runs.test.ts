import { afterEach, beforeEach, describe, expect, test } from "vitest";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { InMemoryTransport } from "@modelcontextprotocol/sdk/inMemory.js";
import { createMcpServer } from "../../../src/mcp/server.ts";
import type { OmkitClient } from "../../../src/client/index.ts";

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
  root = fs.mkdtempSync(path.join(os.tmpdir(), "omkit-prune-mcp-"));
});
afterEach(async () => {
  await mcp?.close();
  mcp = undefined;
  fs.rmSync(root, { recursive: true, force: true });
});

async function connect(): Promise<Client> {
  const server = createMcpServer({ client: stubClient, root });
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

type Pruned = { summary: string; removed: { dir: string }[]; kept: number; dryRun: boolean };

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

  test("refuses an age it cannot read", async () => {
    const res = await (
      await connect()
    ).callTool({ name: "prune_runs", arguments: { olderThan: "eventually" } });
    expect(res.isError).toBe(true);
  });
});
