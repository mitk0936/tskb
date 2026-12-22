import http from "node:http";
import { mkdtemp, rm } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { afterEach, describe, expect, test } from "vitest";
import { om } from "../../../src/index.ts";
import { chromePage } from "../../../src/actions/chrome-page.ts";
import { command } from "../../../src/actions/command.ts";
import { healthcheck } from "../../../src/actions/healthcheck.ts";
import { portFree } from "../../../src/actions/port-free.ts";
import { tailLog } from "../../../src/actions/tail-log.ts";
import { watch } from "../../../src/actions/watch.ts";
import { watchDir } from "../../../src/actions/watch-dir.ts";
import { matchTag, pageTag, pathTag, urlTag } from "../../../src/actions/tags.ts";
import { ExecutionTree } from "../../../src/core/ExecutionTree.ts";

afterEach(() => {
  ExecutionTree.reset();
  process.exitCode = 0;
});

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

/** The tags each direct child of the last run ended with, in launch order. */
const childTags = (): string[][] =>
  ExecutionTree.last!.runViewForTest().root.children.map((c) => [...c.tags]);

describe("tag text", () => {
  test("urlTag drops the scheme and a lone trailing slash", () => {
    expect(urlTag("http://localhost:3000/")).toBe("localhost:3000");
    expect(urlTag("https://app.test/health")).toBe("app.test/health");
    expect(urlTag("localhost:9222")).toBe("localhost:9222");
    expect(urlTag("about:blank")).toBe("about:blank");
  });

  test("pathTag is relative to the working folder, with forward slashes", () => {
    expect(pathTag(path.join(process.cwd(), "a", "b.log"))).toBe("a/b.log");
    expect(pathTag(process.cwd())).toBe(".");
  });

  test("pageTag prefers the url, then the match, then a CDP address", () => {
    expect(pageTag({ url: "http://x.test/", match: "y", endpoint: "z:1" })).toBe("x.test");
    expect(pageTag({ match: /app/, endpoint: "z:1" })).toBe("/app/");
    expect(pageTag({ endpoint: "http://localhost:9222" })).toBe("localhost:9222");
    expect(pageTag({ endpoint: {} })).toBeUndefined();
    expect(matchTag({ js: "document.title" })).toBe("document.title");
  });
});

// Two calls of one battery must read apart in the report without the author tagging them.
describe("batteries tag their own run with what tells calls apart", () => {
  test("healthcheck: the address, after the author's own tag", async () => {
    const server = http.createServer((_req, res) => res.end("ok"));
    await new Promise<void>((r) => void server.listen(0, "127.0.0.1", r));
    const { port } = server.address() as { port: number };
    try {
      await om("tags-healthcheck").run(async () => {
        await healthcheck({ host: "127.0.0.1", port, path: "/health" }).tag("Wait for the API");
        await healthcheck({ url: `http://127.0.0.1:${port}/` });
      });
    } finally {
      await new Promise<void>((r) => void server.close(() => r()));
    }
    expect(childTags()).toEqual([
      ["Wait for the API", `127.0.0.1:${port}/health`],
      [`127.0.0.1:${port}`],
    ]);
  });

  test("portFree: the port, and the host only when it is not the default", async () => {
    await om("tags-port-free").run(async () => {
      await portFree(1, { timeoutMs: 2000 });
      await portFree(1, { host: "localhost", timeoutMs: 2000 });
    });
    expect(childTags()).toEqual([["port 1"], ["localhost:1"]]);
  });

  test("command: the folder it runs in, when one was given", async () => {
    await om("tags-command").run(async () => {
      await command("node -e 0", { cwd: "src" });
      await command(process.execPath, { args: ["-e", "0"], cwd: "src" });
      await command("node -e 0");
    });
    expect(childTags()).toEqual([["in src"], ["in src"], []]);
  });

  test("watch, watchDir and tailLog: the path they follow", async () => {
    const dir = await mkdtemp(path.join(os.tmpdir(), "omkit-tags-"));
    try {
      await om("tags-files").run(async () => {
        const runs = [
          watch(path.join(dir, "a.json")),
          watchDir(dir),
          tailLog(path.join(dir, "app.log")),
        ];
        await sleep(50);
        for (const r of runs) r.cancel();
      });
    } finally {
      await rm(dir, { recursive: true, force: true, maxRetries: 5 });
    }
    expect(childTags()).toEqual([
      [pathTag(path.join(dir, "a.json"))],
      [pathTag(dir)],
      [pathTag(path.join(dir, "app.log"))],
    ]);
  });

  test("chromePage: its label, then the page it goes to or the one it found", async () => {
    const page = (url: string) => {
      const context = { addInitScript: async () => {}, pages: () => [p] };
      const p = {
        mainFrame: () => p,
        on: () => {},
        url: () => url,
        goto: async () => {},
        evaluate: async () => {},
        context: () => context,
      };
      return p;
    };
    await om("tags-chrome-page").run(async ({ cancel }) => {
      await chromePage("Explorer", page("about:blank") as never, { url: "http://localhost:5173/" })
        .ref;
      await chromePage("Docs", page("https://docs.test/start") as never).ref;
      await chromePage("Blank", page("about:blank") as never).ref;
      cancel();
    });
    expect(childTags()).toEqual([
      ["Explorer", "localhost:5173"],
      ["Docs", "docs.test/start"],
      ["Blank"],
    ]);
  });
});
