import { afterAll, afterEach, beforeAll, describe, expect, test } from "vitest";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import type { Client } from "@modelcontextprotocol/sdk/client/index.js";
import {
  connectServer,
  fixtureClient,
  fixtureDir,
  textOf,
  waitForSettled,
} from "../../support/mcp-harness.ts";
import { fakeSession } from "../../support/fake-session.ts";
import type { OmkitClient } from "../../../src/client/index.ts";

const workdir = fs.mkdtempSync(path.join(os.tmpdir(), "omkit-mcp-runs-"));

// One discovery fork for the file; each test still gets its own server and transport.
let client: OmkitClient;
beforeAll(async () => {
  client = await fixtureClient();
}, 40_000);

afterAll(() => {
  try {
    fs.rmSync(workdir, { recursive: true, force: true, maxRetries: 3, retryDelay: 100 });
  } catch {
    /* leave the temp dir for the OS to reap */
  }
});

let open: Client | undefined;
afterEach(async () => {
  await open?.close();
  open = undefined;
});

interface Seen {
  status: string;
  name: string;
  folder: string;
  up?: boolean;
  ok?: boolean;
  summary?: string[];
}

/** Start `name` and return its handle. */
async function start(mcp: Client, name: string, args = {}): Promise<{ runId: string }> {
  const result = await mcp.callTool({ name: "start_om", arguments: { name, args } });
  return result.structuredContent as { runId: string };
}

/** What `get_run` answers about a run. */
async function getRun(mcp: Client, run: string, more = {}): Promise<Seen> {
  const result = await mcp.callTool({ name: "get_run", arguments: { run, ...more } });
  expect(result.isError, textOf(result)).toBeFalsy();
  return result.structuredContent as unknown as Seen;
}

/** `client` with one more om, whose import does not resolve: its process ends while loading. */
async function clientWithBroken(): Promise<OmkitClient> {
  const broken = {
    name: "broken",
    file: path.join(fixtureDir, "../run/broken.ts"),
    folderName: "broken-00000000",
    mcp: { mode: "settling" as const },
  };
  const set = await client.discoverRegistrations();
  return { ...client, discoverRegistrations: async () => ({ ...set, oms: [...set.oms, broken] }) };
}

describe("start_om", () => {
  test("returns a handle immediately for a long-lived om", async () => {
    open = await connectServer(client, workdir);
    const started = Date.now();
    const result = await open.callTool({ name: "start_om", arguments: { name: "waits" } });
    const handle = result.structuredContent as {
      runId: string;
      folderName: string;
      mode: string;
    };

    expect(handle.runId).toMatch(/^[0-9a-f]{8}$/);
    expect(handle.folderName).toMatch(/^waits-[0-9a-f]{8}$/);
    expect(handle.mode).toBe("long-lived");
    // "Immediately" means it did not wait for the run: `waits` never settles on its own.
    expect(Date.now() - started).toBeLessThan(20_000);

    await open.callTool({ name: "cancel_run", arguments: { runId: handle.runId } });
  }, 60_000);

  test("waitUntilUp returns once the body has returned, with the run's folder", async () => {
    // `stack` has the dev-stack shape: its body launches a daemon and returns, and the run
    // stays up on that daemon until cancelled. A client that wants to drive such a stack
    // needs to know when the body has returned, not just that the child was forked.
    open = await connectServer(client, workdir);
    const result = await open.callTool({
      name: "start_om",
      arguments: { name: "stack", waitUntilUp: true },
    });
    expect(result.isError).toBeFalsy();
    const handle = result.structuredContent as { runId: string; up: boolean; folder: string };
    expect(handle.up).toBe(true);
    // The dated folder exists by then — the body ran inside it.
    expect(handle.folder).not.toBe("");
    expect(fs.existsSync(handle.folder)).toBe(true);

    // And get_run agrees: still running, but up, and it knows the folder now.
    const seen = (await open.callTool({ name: "get_run", arguments: { run: handle.runId } }))
      .structuredContent as { status: string; up: boolean; folder: string };
    expect(seen.status).toBe("running");
    expect(seen.up).toBe(true);
    expect(seen.folder).toBe(handle.folder);

    await open.callTool({ name: "cancel_run", arguments: { runId: handle.runId } });
  }, 60_000);

  test("waitUntilUp gives up after upTimeoutMs and still hands back the handle", async () => {
    // `waits` holds inside its body, so it is never "up" in this sense — the same outcome
    // as a stack that is simply slow: the handle comes back, and the run is left running.
    open = await connectServer(client, workdir);
    const result = await open.callTool({
      name: "start_om",
      arguments: { name: "waits", waitUntilUp: true, upTimeoutMs: 1 },
    });
    // Not an error: the run is fine, the client just did not wait long enough for it.
    expect(result.isError).toBeFalsy();
    const handle = result.structuredContent as { runId: string; up: boolean };
    expect(handle.up).toBe(false);
    await open.callTool({ name: "cancel_run", arguments: { runId: handle.runId } });
  }, 60_000);

  test("waitUntilUp that gives up still names the folder of a run that has started", async () => {
    const { session, fire } = fakeSession();
    const run = () => {
      queueMicrotask(() => fire("started", { folder: "/logs/waits/2026-01-01/10-00-00" }));
      return session;
    };
    open = await connectServer({ ...client, run }, workdir);
    const result = await open.callTool({
      name: "start_om",
      arguments: { name: "waits", waitUntilUp: true, upTimeoutMs: 50 },
    });
    expect(result.structuredContent).toMatchObject({
      up: false,
      folder: "/logs/waits/2026-01-01/10-00-00",
    });
  }, 60_000);

  test("refuses an upTimeoutMs longer than a timer can hold, before starting anything", async () => {
    // Such a timer fires at once, so the call would answer `up: false` without having waited.
    let forks = 0;
    const run = () => {
      forks += 1;
      return fakeSession().session;
    };
    open = await connectServer({ ...client, run }, workdir);
    const result = await open.callTool({
      name: "start_om",
      arguments: { name: "waits", waitUntilUp: true, upTimeoutMs: 2 ** 31 },
    });
    expect(result.isError, textOf(result)).toBe(true);
    expect(textOf(result)).toMatch(/upTimeoutMs/);
    expect(forks).toBe(0);
  }, 60_000);

  test("accepts a settling om too — 'start this and come back' is a valid use", async () => {
    open = await connectServer(client, workdir);
    const result = await open.callTool({
      name: "start_om",
      arguments: { name: "settles", args: { rows: 1 } },
    });
    expect(result.isError).toBeFalsy();
    expect((result.structuredContent as { mode: string }).mode).toBe("settling");
  }, 60_000);

  test("rejects bad args before starting anything", async () => {
    open = await connectServer(client, workdir);
    const result = await open.callTool({ name: "start_om", arguments: { name: "settles" } });
    expect(result.isError).toBe(true);
    expect(textOf(result)).toMatch(/missing required argument "rows"/);
  }, 60_000);
});

describe("get_run", () => {
  test("reports a live run as running, then its verdict once settled", async () => {
    open = await connectServer(client, workdir);
    const started = (
      await open.callTool({ name: "start_om", arguments: { name: "settles", args: { rows: 1 } } })
    ).structuredContent as { runId: string };

    const settled = await waitForSettled(open, started.runId);
    expect(settled.ok).toBe(true);
    expect(fs.existsSync(path.join(settled.folder, "result.json"))).toBe(true);
  }, 60_000);

  test("names the folder of a run whose body is still going", async () => {
    open = await connectServer(client, workdir);
    const { runId } = await start(open, "waits");

    // Empty until the child has reported; then the folder it is writing into. `waits` holds
    // inside its body, so it is never up.
    let seen = await getRun(open, runId);
    for (let i = 0; i < 100 && seen.folder === ""; i += 1) {
      await new Promise((resolve) => setTimeout(resolve, 250));
      seen = await getRun(open, runId);
    }
    expect(seen).toMatchObject({ status: "running", up: false });
    expect(fs.existsSync(seen.folder)).toBe(true);

    await open.callTool({ name: "cancel_run", arguments: { runId } });
    expect((await waitForSettled(open, runId)).folder).toBe(seen.folder);
  }, 60_000);

  test("an unknown handle is a tool error, not a crash", async () => {
    open = await connectServer(client, workdir);
    const result = await open.callTool({ name: "get_run", arguments: { run: "deadbeef" } });
    expect(result.isError).toBe(true);
    expect(textOf(result)).toMatch(/no run/);
  }, 60_000);
});

describe("get_run with waitMs", () => {
  // Far longer than any run here takes, and shorter than the test's own limit: an answer that
  // comes back well before it was not the timer's.
  const LONG = 50_000;

  test("answers when the run settles, with the verdict and the file links", async () => {
    open = await connectServer(client, workdir);
    const { runId } = await start(open, "settles", { rows: 1 });

    const asked = Date.now();
    const result = await open.callTool({
      name: "get_run",
      arguments: { run: runId, waitMs: LONG },
    });
    expect(Date.now() - asked).toBeLessThan(LONG / 2);
    expect(result.structuredContent).toMatchObject({ status: "settled", ok: true });
    const links = (result.content as Array<{ type: string }>).filter(
      (c) => c.type === "resource_link"
    );
    expect(links.length).toBeGreaterThan(0);
  }, 60_000);

  test("answers `running` when the time is up, and leaves the run alone", async () => {
    open = await connectServer(client, workdir);
    const { runId } = await start(open, "waits");

    expect(await getRun(open, runId, { waitMs: 50 })).toMatchObject({ status: "running" });
    // `waits` ends only when cancelled, so a wait that cancelled it would show here.
    expect(await getRun(open, runId, { waitMs: 1500 })).toMatchObject({ status: "running" });

    await open.callTool({ name: "cancel_run", arguments: { runId } });
    expect(await getRun(open, runId, { waitMs: LONG })).toMatchObject({ status: "settled" });
  }, 60_000);

  test("answers at once for a settled run, by id and by folder", async () => {
    open = await connectServer(client, workdir);
    const { runId } = await start(open, "settles", { rows: 1 });
    const { folder } = await waitForSettled(open, runId);

    const asked = Date.now();
    const byId = await getRun(open, runId, { waitMs: LONG });
    const byFolder = await getRun(open, folder, { waitMs: LONG });
    expect(Date.now() - asked).toBeLessThan(LONG / 2);
    expect(byId).toMatchObject({ status: "settled", ok: true });
    expect(byFolder).toMatchObject({ status: "settled", ok: true });
  }, 60_000);

  test("a dropped call ends the wait, not the run", async () => {
    open = await connectServer(client, workdir);
    const { runId } = await start(open, "waits");

    const call = new AbortController();
    const dropped = open.callTool(
      { name: "get_run", arguments: { run: runId, waitMs: LONG } },
      undefined,
      { signal: call.signal }
    );
    setTimeout(() => call.abort(), 200);
    await expect(dropped).rejects.toThrow();

    expect(await getRun(open, runId, { waitMs: 1500 })).toMatchObject({ status: "running" });
    await open.callTool({ name: "cancel_run", arguments: { runId } });
  }, 60_000);

  test("waits on two runs at the same time, each answering for its own", async () => {
    open = await connectServer(client, workdir);
    const slow = await start(open, "waits");
    const quick = await start(open, "settles", { rows: 1 });

    let slowDone = false;
    const slowSeen = getRun(open, slow.runId, { waitMs: LONG }).finally(() => (slowDone = true));
    const quickSeen = await getRun(open, quick.runId, { waitMs: LONG });
    expect(quickSeen).toMatchObject({ status: "settled", name: "settles", ok: true });
    expect(slowDone).toBe(false);

    await open.callTool({ name: "cancel_run", arguments: { runId: slow.runId } });
    expect(await slowSeen).toMatchObject({ status: "settled", name: "waits" });
  }, 60_000);

  test("refuses a wait longer than a timer can hold", async () => {
    open = await connectServer(client, workdir);
    const { runId } = await start(open, "settles", { rows: 1 });
    const result = await open.callTool({
      name: "get_run",
      arguments: { run: runId, waitMs: 2 ** 31 },
    });
    expect(result.isError).toBe(true);
    expect(textOf(result)).toMatch(/waitMs/);
  }, 60_000);

  test("stays a read-only tool", async () => {
    open = await connectServer(client, workdir);
    const { tools } = await open.listTools();
    expect(tools.find((t) => t.name === "get_run")!.annotations?.readOnlyHint).toBe(true);
  });
});

describe("get_run, for a run that died before its verdict", () => {
  test("reports a failed run, with the folder it had started writing", async () => {
    open = await connectServer(client, workdir);
    const { runId } = await start(open, "dies");
    await waitForSettled(open, runId);

    const seen = await getRun(open, runId);
    expect(seen).toMatchObject({ status: "settled", name: "dies", ok: false });
    expect(fs.existsSync(path.join(seen.folder, "raw.jsonl"))).toBe(true);
    // The child printed nothing, so omkit has to say it itself.
    expect(seen.summary!.join("\n")).toMatch(/ended before it could report/);
  }, 60_000);

  test("reports a failed run with no folder when the om never got to start", async () => {
    open = await connectServer(await clientWithBroken(), workdir);
    const { runId } = await start(open, "broken");
    await waitForSettled(open, runId);

    const seen = await getRun(open, runId);
    expect(seen).toMatchObject({ status: "settled", name: "broken", ok: false, folder: "" });
    expect(seen.summary!.join("\n")).toMatch(/no-such-module/);
  }, 60_000);
});

describe("resources", () => {
  test("get_run returns resource links, and the latest template reads one back", async () => {
    open = await connectServer(client, workdir);
    const handle = (
      await open.callTool({ name: "start_om", arguments: { name: "settles", args: { rows: 1 } } })
    ).structuredContent as { runId: string; folderName: string };
    await waitForSettled(open, handle.runId);

    const settled = await open.callTool({ name: "get_run", arguments: { run: handle.runId } });
    const links = (settled.content as Array<{ type: string; uri?: string; name?: string }>).filter(
      (c) => c.type === "resource_link"
    );
    expect(links.map((l) => l.name)).toContain("main.log");
    expect(links.every((l) => l.uri!.startsWith("omkit://runs/"))).toBe(true);

    // The payoff of the run-folder-identity contract: `latest` resolves without anyone
    // having to know the dated path.
    const read = await open.readResource({
      uri: `omkit://runs/${handle.folderName}/latest/main.log`,
    });
    const contents = read.contents as Array<{ text?: string; mimeType?: string }>;
    expect(contents[0]!.mimeType).toBe("text/plain");
    expect(contents[0]!.text).toContain("main");
  }, 60_000);

  test("both URI templates are advertised", async () => {
    open = await connectServer(client, workdir);
    const { resourceTemplates } = await open.listResourceTemplates();
    expect(resourceTemplates.map((t) => t.uriTemplate).sort()).toEqual([
      "omkit://runs/{run}/latest/{+file}",
      "omkit://runs/{run}/{date}/{time}/{+file}",
    ]);
  }, 60_000);

  test("reading outside logs/ is refused rather than served", async () => {
    open = await connectServer(client, workdir);
    // `{run}` cannot contain a slash per the URI template, so the traversal is attempted
    // in the one place it could reach — and confinement still refuses it.
    await expect(
      open.readResource({ uri: "omkit://runs/..%2F..%2Fetc/latest/passwd" })
    ).rejects.toThrow();
  }, 60_000);
});

describe("tail_run", () => {
  test("pages a settled run's log from a cursor", async () => {
    open = await connectServer(client, workdir);
    const handle = (
      await open.callTool({ name: "start_om", arguments: { name: "settles", args: { rows: 1 } } })
    ).structuredContent as { runId: string };
    await waitForSettled(open, handle.runId);

    const first = (
      await open.callTool({ name: "tail_run", arguments: { run: handle.runId, limit: 2 } })
    ).structuredContent as {
      entries: Array<{ sequence: number; message: string }>;
      nextCursor: number;
      status: string;
    };
    expect(first.status).toBe("settled");
    expect(first.entries).toHaveLength(2);
    expect(first.nextCursor).toBe(first.entries[1]!.sequence);

    // Resuming from nextCursor never repeats a line already returned.
    const second = (
      await open.callTool({
        name: "tail_run",
        arguments: { run: handle.runId, cursor: first.nextCursor, limit: 100 },
      })
    ).structuredContent as { entries: Array<{ sequence: number }> };
    expect(second.entries.every((e) => e.sequence > first.nextCursor)).toBe(true);
  }, 60_000);

  test("reads from the live buffer while the run is still going", async () => {
    open = await connectServer(client, workdir);
    const handle = (await open.callTool({ name: "start_om", arguments: { name: "waits" } }))
      .structuredContent as { runId: string };

    // `waits` logs "up" and then blocks, so entries exist well before it settles.
    let seen: { entries: unknown[]; status: string } = { entries: [], status: "running" };
    for (let i = 0; i < 40 && seen.entries.length === 0; i += 1) {
      await new Promise((resolve) => setTimeout(resolve, 250));
      seen = (await open.callTool({ name: "tail_run", arguments: { run: handle.runId } }))
        .structuredContent as { entries: unknown[]; status: string };
    }
    expect(seen.status).toBe("running");
    expect(seen.entries.length).toBeGreaterThan(0);

    await open.callTool({ name: "cancel_run", arguments: { runId: handle.runId } });
  }, 60_000);

  test("answers for a run whose om never got to start", async () => {
    open = await connectServer(await clientWithBroken(), workdir);
    const { runId } = await start(open, "broken");
    await waitForSettled(open, runId);

    const result = await open.callTool({ name: "tail_run", arguments: { run: runId } });
    expect(result.isError, textOf(result)).toBeFalsy();
    expect(result.structuredContent).toMatchObject({ status: "settled", entries: [] });
  }, 60_000);

  test("reads the live buffer of a settled run that never had a folder", async () => {
    const { session, fire, settle } = fakeSession();
    open = await connectServer({ ...client, run: () => session }, workdir);
    const { runId } = await start(open, "waits");
    const line = { ts: 0, nodeId: "main", path: "main", level: "info", source: "run" } as const;
    fire("log", { ...line, sequence: 1, message: "one" });
    fire("log", { ...line, sequence: 2, message: "two" });
    settle({ ok: false, folder: "", summary: [] });
    await waitForSettled(open, runId);

    const result = await open.callTool({ name: "tail_run", arguments: { run: runId, cursor: 1 } });
    expect(result.isError, textOf(result)).toBeFalsy();
    expect(result.structuredContent).toEqual({
      entries: [{ sequence: 2, ts: 0, path: "main", level: "info", source: "run", message: "two" }],
      nextCursor: 2,
      dropped: 0,
      status: "settled",
    });
  }, 60_000);

  test("an unknown handle is a tool error", async () => {
    open = await connectServer(client, workdir);
    const result = await open.callTool({ name: "tail_run", arguments: { run: "deadbeef" } });
    expect(result.isError).toBe(true);
  }, 60_000);
});

describe("cancel_run", () => {
  test("tears a long-lived run down and it still writes its folder", async () => {
    open = await connectServer(client, workdir);
    const handle = (await open.callTool({ name: "start_om", arguments: { name: "waits" } }))
      .structuredContent as { runId: string };

    const cancelled = await open.callTool({
      name: "cancel_run",
      arguments: { runId: handle.runId },
    });
    expect(cancelled.isError).toBeFalsy();
    expect((cancelled.structuredContent as { cancelled: boolean }).cancelled).toBe(true);

    // Cancellation is a teardown, not a kill: the run still narrates itself to disk.
    const settled = await waitForSettled(open, handle.runId);
    expect(fs.existsSync(path.join(settled.folder, "main.log"))).toBe(true);
  }, 60_000);

  test("cancelling an already-settled run reports false rather than erroring", async () => {
    open = await connectServer(client, workdir);
    const handle = (
      await open.callTool({ name: "start_om", arguments: { name: "settles", args: { rows: 1 } } })
    ).structuredContent as { runId: string };
    await waitForSettled(open, handle.runId);

    const result = await open.callTool({ name: "cancel_run", arguments: { runId: handle.runId } });
    expect(result.isError).toBeFalsy();
    expect((result.structuredContent as { cancelled: boolean }).cancelled).toBe(false);
  }, 60_000);

  test("an unknown handle is a tool error", async () => {
    open = await connectServer(client, workdir);
    const result = await open.callTool({ name: "cancel_run", arguments: { runId: "deadbeef" } });
    expect(result.isError).toBe(true);
  }, 60_000);
});
