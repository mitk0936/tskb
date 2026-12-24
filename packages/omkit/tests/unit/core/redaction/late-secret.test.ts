import { afterEach, describe, expect, test } from "vitest";
import fs from "node:fs";
import path from "node:path";
import { randomUUID } from "node:crypto";
import { om, action } from "../../../../src/index.ts";
import { ExecutionTree } from "../../../../src/core/ExecutionTree.ts";
import { RawStream } from "../../../../src/output/log/RawStream.ts";
import {
  createSupervisor,
  installSupervisor,
  type ChildMessage,
} from "../../../../src/core/interaction.ts";
import type { LogEntry } from "../../../../src/foundation/LogEntry.ts";
import { filesContaining } from "./helpers.ts";

const realRename = RawStream.rename;
afterEach(() => {
  RawStream.rename = realRename;
  installSupervisor(null);
  ExecutionTree.reset();
  process.exitCode = 0;
});

const sleep = (ms: number): Promise<void> => new Promise((r) => setTimeout(r, ms));
const secretValue = (): string => `late-${randomUUID()}`;
const rawOf = (folder: string): string => fs.readFileSync(path.join(folder, "raw.jsonl"), "utf8");

describe("ctx.secret", () => {
  test("masks earlier entries, in memory and in raw.jsonl, before it resolves", async () => {
    const v = secretValue();
    let entries = "";
    let raw = "";
    await om("late-memory").run(async (ctx) => {
      console.log(`got ${v}`);
      await sleep(30); // let the raw stream write the line
      await ctx.secret(v, "late");
      const tree = ExecutionTree.last!;
      entries = JSON.stringify(tree.store.entries());
      raw = rawOf(tree.folder.path());
    });
    expect(entries).not.toContain(v);
    expect(entries).toContain("got ‹secret:late›");
    expect(raw).not.toContain(v);
    expect(raw).toContain("got ‹secret:late›");
    expect(filesContaining(ExecutionTree.last!.folder.path(), v)).toEqual([]);
  });

  test("rewrites earlier snapshot files before it resolves", async () => {
    const v = secretValue();
    let content = "";
    await om("late-snapshot").run(async (ctx) => {
      const record = await ctx.snapshot("s", { v });
      await ctx.secret(v);
      content = fs.readFileSync(record.file, "utf8");
    });
    expect(content).not.toContain(v);
    expect(content).toContain("‹secret:secret›");
  });

  test("is on the action context too", async () => {
    const v = secretValue();
    await om("late-action").run(async () => {
      const login = action("login").run(async (ctx) => {
        console.log(`token ${v}`);
        await ctx.secret(v, "session");
      });
      await login().result;
    });
    const folder = ExecutionTree.last!.folder.path();
    expect(filesContaining(folder, v)).toEqual([]);
    expect(rawOf(folder)).toContain("token ‹secret:session›");
  });

  test("keeps raw.jsonl whole and in order while it rewrites", async () => {
    const v = secretValue();
    await om("late-order").run(async (ctx) => {
      const pending: Promise<void>[] = [];
      for (let i = 0; i < 500; i++) {
        console.log(`line ${i}${i % 50 === 0 ? ` ${v}` : ""}`);
        if (i === 250) pending.push(ctx.secret(v));
        if (i % 100 === 0) await sleep(1);
      }
      await Promise.all(pending);
      for (let i = 0; i < 200; i++) console.log(`after ${i}`);
    });
    const tree = ExecutionTree.last!;
    const raw = rawOf(tree.folder.path());
    expect(raw).not.toContain(v);
    const sequences = raw
      .trim()
      .split("\n")
      .map((l) => (JSON.parse(l) as LogEntry).sequence);
    expect(sequences).toEqual(Array.from({ length: sequences.length }, (_, i) => i + 1));
    expect(sequences.length).toBe(tree.store.entries().length);
  });

  test("serializes concurrent calls", async () => {
    const a = secretValue();
    const b = secretValue();
    await om("late-concurrent").run(async (ctx) => {
      console.log(`${a} ${b}`);
      await sleep(10);
      await Promise.all([ctx.secret(a), ctx.secret(b), ctx.secret(a)]);
    });
    const folder = ExecutionTree.last!.folder.path();
    expect(filesContaining(folder, a)).toEqual([]);
    expect(filesContaining(folder, b)).toEqual([]);
  });

  test("works while the run tears down", async () => {
    const v = secretValue();
    const daemon = action("daemon").run(async (ctx) => {
      await ctx.untilAborted();
      console.log(`bye ${v}`);
      await ctx.secret(v, "late");
    });
    await om("late-teardown").run(async ({ cancel }) => {
      daemon();
      await sleep(20);
      cancel();
    });
    expect(filesContaining(ExecutionTree.last!.folder.path(), v)).toEqual([]);
  });

  test("rejects a non-string, ignores an empty one, and warns on a short one", async () => {
    let rejected: unknown;
    await om("late-arguments").run(async (ctx) => {
      rejected = await ctx.secret(42 as unknown as string).catch((e: unknown) => e);
      await ctx.secret("");
      await ctx.secret("abq", "pin");
    });
    expect(rejected).toBeInstanceOf(TypeError);
    const warning = ExecutionTree.last!.store.entries().find(
      (e) => e.source === "redaction" && e.message.includes('"pin"')
    );
    expect(warning?.message).toContain("shorter than 6 characters");
    expect(warning?.message).not.toContain("abq");
  });

  test("finalize rewrites raw.jsonl when a live rewrite could not", async () => {
    const v = secretValue();
    let calls = 0;
    RawStream.rename = async (from, to) => {
      calls++;
      if (calls === 1) throw Object.assign(new Error("busy"), { code: "EBUSY" });
      return realRename(from, to);
    };
    await om("late-rename-fails").run(async (ctx) => {
      console.log(`got ${v}`);
      await sleep(30);
      await ctx.secret(v, "late");
    });
    expect(calls).toBeGreaterThan(1);
    expect(rawOf(ExecutionTree.last!.folder.path())).not.toContain(v);
  });
});

/** Whether a `logs` message carried a line with exactly this text. */
function sentLine(sent: readonly ChildMessage[], message: string): boolean {
  return sent.some((m) => m.kind === "logs" && m.entries.some((e) => e.message === message));
}

describe("ctx.secret under a supervisor", () => {
  function recording(): ChildMessage[] {
    const sent: ChildMessage[] = [];
    installSupervisor(
      createSupervisor(
        (m) => sent.push(m),
        () => {}
      )
    );
    return sent;
  }

  test("sends the already-sent entries again, scrubbed, as one rewrite", async () => {
    const v = secretValue();
    const sent = recording();
    await om("late-supervised").run(async (ctx) => {
      console.log(`got ${v}`);
      await sleep(60); // the batch holding the line goes up first
      await ctx.secret(v, "late");
    });
    const logged = sent
      .flatMap((m) => (m.kind === "logs" ? m.entries : []))
      .find((e) => e.message === `got ${v}`);
    expect(logged).toBeDefined();
    const rewrite = sent.find((m) => m.kind === "rewrite");
    expect(rewrite?.kind).toBe("rewrite");
    if (rewrite?.kind !== "rewrite") return;
    expect(rewrite.entries.find((e) => e.sequence === logged!.sequence)?.message).toBe(
      "got ‹secret:late›"
    );
    expect(JSON.stringify(rewrite)).not.toContain(v);
  });

  test("never sends a line still waiting to go up", async () => {
    const queued = secretValue();
    const batched = secretValue();
    const sent = recording();
    await om("late-batched").run(async (ctx) => {
      console.log(`queued ${queued}`);
      await ctx.secret(queued, "q"); // the line is still in the subscription queue
      // The batch holding the lines so far goes up first, so the next line starts a batch of its
      // own: its 25 ms timer then can't fall due before the 2 ms sleep below, however loaded the
      // event loop is. A batch started earlier could, and send the line before ctx.secret runs.
      while (!sentLine(sent, "queued ‹secret:q›")) await sleep(5);
      console.log(`batched ${batched}`);
      await sleep(2); // forwarded into the batch, which goes up after 25 ms
      await ctx.secret(batched, "b");
    });
    const all = JSON.stringify(sent);
    expect(all).not.toContain(queued);
    expect(all).not.toContain(batched);
    expect(all).toContain("batched ‹secret:b›");
  });
});
