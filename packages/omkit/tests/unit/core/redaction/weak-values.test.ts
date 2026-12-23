import { afterEach, describe, expect, test } from "vitest";
import fs from "node:fs";
import path from "node:path";
import { randomUUID } from "node:crypto";
import { om } from "../../../../src/index.ts";
import { ExecutionTree } from "../../../../src/core/ExecutionTree.ts";
import type { NodeView, RunView } from "../../../../src/output/writers/views.ts";
import { filesContaining, withEnv } from "./helpers.ts";

/**
 * Real secrets are often common words: a dev database's password is `secret`, `password` or
 * `postgres`. Masking them everywhere is the point; failing a run that did nothing wrong, or
 * pointing its record at files that don't exist, is not.
 */

let restore: (() => void) | undefined;

afterEach(() => {
  restore?.();
  restore = undefined;
  ExecutionTree.reset();
  process.exitCode = 0;
});

const lastFolder = (): string => ExecutionTree.last!.folder.path();
const readResult = (): RunView =>
  JSON.parse(fs.readFileSync(path.join(lastFolder(), "result.json"), "utf8")) as RunView;
const read = (name: string): string => fs.readFileSync(path.join(lastFolder(), name), "utf8");
const nodes = (n: NodeView): NodeView[] => [n, ...n.children.flatMap(nodes)];

describe("a secret that is a common word", () => {
  test("`secret` is masked once, and doesn't fail the run", async () => {
    restore = withEnv({ OMKIT_TEST_DB_PASSWORD: "secret" });
    const late = `late-${randomUUID()}`;
    await om("weak-secret").run(async (ctx) => {
      console.log("the secret is secret");
      console.log(`late ${late}`);
      await ctx.secret(late, "late"); // goes over the history again
    });

    const run = readResult();
    expect(run.failures).toEqual([]);
    expect(run.ok).toBe(true);
    const placeholder = "‹secret:OMKIT_TEST_DB_PASSWORD›";
    expect(read("raw.jsonl")).toContain(`the ${placeholder} is ${placeholder}`);
    expect(read("raw.jsonl")).not.toContain("‹‹");
    expect(read("main.log")).not.toContain("‹‹");
    expect(filesContaining(lastFolder(), late)).toEqual([]);
  });

  test("a secret that is part of the om's name doesn't fail the run or break its paths", async () => {
    restore = withEnv({ OMKIT_TEST_PG_PASSWORD: "postgres" });
    await om("postgres-check").run(async () => 1);

    const run = readResult();
    expect(run.failures).toEqual([]);
    expect(run.ok).toBe(true);
    for (const node of nodes(run.root)) {
      if (node.logFile) expect(fs.existsSync(node.logFile)).toBe(true);
    }
    expect(fs.existsSync(run.rawStream)).toBe(true);
  });

  test("`password` as a value and as a key doesn't fail the run", async () => {
    restore = withEnv({ OMKIT_TEST_LOGIN_PASSWORD: "password" });
    await om("weak-key").run(async ({ snapshot }) => {
      await snapshot("login-form", { password: "hunter22", user: "ada" });
    });

    const run = readResult();
    expect(run.failures).toEqual([]);
    expect(run.ok).toBe(true);
  });

  test("a registered value used as a key is masked in the record", async () => {
    const v = `key-secret-${randomUUID()}`;
    restore = withEnv({ OMKIT_TEST_KEY_TOKEN: v });
    await om("secret-key").run(async ({ snapshot }) => {
      await snapshot("by-token", { [v]: "session" });
      return { [v]: true };
    });

    const run = readResult();
    expect(run.ok).toBe(true);
    expect(run.value).toEqual({ "‹secret:OMKIT_TEST_KEY_TOKEN›": true });
    expect(filesContaining(lastFolder(), v)).toEqual([]);
  });
});
