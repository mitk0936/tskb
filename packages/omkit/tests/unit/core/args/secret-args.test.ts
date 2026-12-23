import { afterEach, describe, expect, test } from "vitest";
import fs from "node:fs";
import path from "node:path";
import { randomUUID } from "node:crypto";
import { z } from "zod";
import { om, secret as exported } from "../../../../src/index.ts";
import { SECRET_FLAG, secret, secretFields } from "../../../../src/core/secretArg.ts";
import { toJsonSchema, type JsonSchema } from "../../../../src/core/schema-json.ts";
import { resolveArgs, type AskSpec } from "../../../../src/core/args.ts";
import { ExecutionTree } from "../../../../src/core/ExecutionTree.ts";
import {
  createSupervisor,
  installSupervisor,
  type ChildMessage,
  type SupervisorMessage,
} from "../../../../src/core/interaction.ts";
import type { RunView } from "../../../../src/output/writers/views.ts";
import { filesContaining, withEnv } from "../redaction/helpers.ts";

let restore: (() => void) | undefined;
afterEach(() => {
  restore?.();
  restore = undefined;
  installSupervisor(null);
  ExecutionTree.reset();
  process.exitCode = 0;
});

const property = (schema: JsonSchema, key: string): JsonSchema =>
  (schema.properties as Record<string, JsonSchema>)[key]!;
const lastFolder = (): string => ExecutionTree.last!.folder.path();
const readResult = (): RunView =>
  JSON.parse(fs.readFileSync(path.join(lastFolder(), "result.json"), "utf8")) as RunView;

describe("secret()", () => {
  test("flags the field in the JSON schema", () => {
    const schema = toJsonSchema(z.object({ key: secret(z.string()) }));
    expect(property(schema, "key")[SECRET_FLAG]).toBe(true);
  });

  test("the flag survives .optional()", () => {
    const schema = toJsonSchema(z.object({ key: secret(z.string()).optional() }));
    expect(property(schema, "key")[SECRET_FLAG]).toBe(true);
  });

  test("a description given before it is kept", () => {
    const schema = toJsonSchema(z.object({ key: secret(z.string().describe("the API key")) }));
    expect(property(schema, "key")).toMatchObject({
      description: "the API key",
      [SECRET_FLAG]: true,
    });
  });

  test("secretFields names the flagged top-level fields", () => {
    const schema = toJsonSchema(z.object({ key: secret(z.string()), region: z.string() }));
    expect(secretFields(schema)).toEqual(["key"]);
    expect(secretFields(undefined)).toEqual([]);
  });

  test("is exported from the package", () => {
    expect(exported).toBe(secret);
  });
});

describe("secret args in a run", () => {
  test("a supplied secret arg is masked in main.log and result.json, and in no file", async () => {
    const v = `arg-secret-${randomUUID()}`;
    // Not `apiKey`: that is a default key name, so the key layer would mask it first, as
    // `‹redacted:key›` — safe, but not what this test is about.
    restore = withEnv({ OMKIT_ARGS: JSON.stringify({ deployKey: v, region: "eu" }) });
    let seen: string | undefined;
    await om("secret-args")
      .args(z.object({ deployKey: secret(z.string()), region: z.string() }))
      .run(async (_ctx, args) => {
        seen = args.deployKey;
        console.log(`calling with ${args.deployKey}`);
      });
    expect(seen).toBe(v);
    const folder = lastFolder();
    expect(filesContaining(folder, v)).toEqual([]);
    expect(fs.readFileSync(path.join(folder, "main.log"), "utf8")).toContain(
      '"deployKey":"‹secret:deployKey›"'
    );
    expect(JSON.stringify(readResult().root.args)).toContain("‹secret:deployKey›");
    expect(JSON.stringify(readResult().root.args)).toContain('"region":"eu"');
  });

  test("a secret field that isn't a string adds a warning and nothing else", async () => {
    restore = withEnv({ OMKIT_ARGS: JSON.stringify({ pin: 4242 }) });
    await om("secret-arg-number")
      .args(z.object({ pin: secret(z.number()) }))
      .run(async () => {});
    const warning = ExecutionTree.last!.store.entries().find((e) => e.source === "redaction");
    expect(warning?.message).toContain('"pin"');
    expect(warning?.message).not.toContain("4242");
    expect(readResult().ok).toBe(true);
  });

  test("a secret arg that has to be asked for is asked with a secret prompt", async () => {
    const typed = `typed-secret-${randomUUID()}`;
    const sent: ChildMessage[] = [];
    let deliver: ((m: SupervisorMessage) => void) | undefined;
    installSupervisor(
      createSupervisor(
        (m) => {
          sent.push(m);
          if (m.kind === "prompt")
            deliver?.({ kind: "answer", id: m.id, value: typed, via: "input" });
        },
        (cb) => void (deliver = cb)
      )
    );
    let seen: string | undefined;
    await om("secret-arg-asked")
      .args(z.object({ apiKey: secret(z.string()) }))
      .run(async (_ctx, args) => {
        seen = args.apiKey;
      });
    expect(seen).toBe(typed);
    const request = sent.find((m) => m.kind === "prompt");
    expect(request?.kind === "prompt" && request.spec.secret).toBe(true);
    expect(JSON.stringify(ExecutionTree.last!.store.entries())).not.toContain(typed);
    expect(JSON.stringify(sent)).not.toContain(typed);
  });
});

describe("resolveArgs", () => {
  test("tells the asker which fields are secret", async () => {
    const specs: AskSpec[] = [];
    await resolveArgs(z.object({ apiKey: secret(z.string()), region: z.string() }), {
      supplied: {},
      interactive: true,
      ask: async (spec) => {
        specs.push(spec);
        return "some-answer";
      },
    });
    expect(specs.map((s) => [s.path, s.secret])).toEqual([
      ["apiKey", true],
      ["region", false],
    ]);
  });
});
