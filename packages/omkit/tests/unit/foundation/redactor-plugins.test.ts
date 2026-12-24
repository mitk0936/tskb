import { describe, expect, test } from "vitest";
import { Redactor } from "../../../src/foundation/Redactor.ts";
import type { OmkitPlugin } from "../../../src/foundation/projectConfig.ts";

const log = { where: "log" } as const;

describe("Redactor — plugins", () => {
  test("run after the built-in layers, in order, each seeing the previous output", () => {
    const seen: string[] = [];
    const plugins: OmkitPlugin[] = [
      {
        name: "one",
        redact: (t) => {
          seen.push(t);
          return `${t}+1`;
        },
      },
      {
        name: "two",
        redact: (t) => {
          seen.push(t);
          return `${t}+2`;
        },
      },
    ];
    const r = new Redactor({ plugins });
    r.register("known-secret-x", "K");
    expect(r.text("known-secret-x", log)).toBe("‹secret:K›+1+2");
    expect(seen).toEqual(["‹secret:K›", "‹secret:K›+1"]);
  });

  test("receive the info for the string", () => {
    const infos: unknown[] = [];
    const r = new Redactor({ plugins: [{ name: "p", redact: (t, i) => (infos.push(i), t) }] });
    r.text("x", { where: "file", nodeId: "main" });
    expect(infos).toEqual([{ where: "file", nodeId: "main" }]);
  });

  test("see every string leaf of a value, never its keys", () => {
    const seen: string[] = [];
    const r = new Redactor({
      plugins: [{ name: "p", redact: (t) => (seen.push(t), t.toUpperCase()) }],
    });
    expect(r.value({ greeting: "hi", list: ["a", { inner: "b" }] }, log)).toEqual({
      greeting: "HI",
      list: ["A", { inner: "B" }],
    });
    expect(seen.sort()).toEqual(["a", "b", "hi"]);
  });

  test("a throwing plugin fails closed", () => {
    const failures: Array<[string, unknown]> = [];
    const r = new Redactor({
      plugins: [
        {
          name: "boom",
          redact: (t) => {
            throw new Error(`bad input: ${t}`);
          },
        },
      ],
      onPluginFailure: (name, error) => failures.push([name, error]),
    });
    expect(r.text("private-input-text", log)).toBe("‹redaction-failed:boom›");
    expect(failures).toHaveLength(1);
    const [name, error] = failures[0]!;
    expect(name).toBe("boom");
    // The error is recorded without the string the plugin was given.
    expect(String((error as Error).message)).not.toContain("private-input-text");
    expect(String((error as Error).stack ?? "")).not.toContain("private-input-text");
    expect(String((error as Error).message)).toContain("bad input");
  });

  test("a plugin returning a non-string fails closed", () => {
    const failures: string[] = [];
    const r = new Redactor({
      plugins: [{ name: "num", redact: () => 42 as unknown as string }],
      onPluginFailure: (name) => failures.push(name),
    });
    expect(r.text("anything", log)).toBe("‹redaction-failed:num›");
    expect(failures).toEqual(["num"]);
  });

  test("counts the strings each plugin changed", () => {
    const r = new Redactor({
      plugins: [
        { name: "acme-ids", redact: (t) => t.replace(/ACME-\d{6}/g, "‹acme-id›") },
        { name: "idle", redact: (t) => t },
      ],
    });
    r.text("ACME-123456 and ACME-654321", log);
    r.text("nothing here", log);
    r.text("ACME-000001", log);
    expect(r.counts().plugins).toEqual({ "acme-ids": 2, idle: 0 });
  });
});
