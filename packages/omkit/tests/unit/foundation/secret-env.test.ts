import { describe, expect, test } from "vitest";
import { secretEnv } from "../../../src/foundation/secretEnv.ts";

const names = (found: Array<{ name: string }>): string[] => found.map((f) => f.name).sort();

describe("secretEnv", () => {
  test("matches the default suffixes, ignoring case", () => {
    const env = {
      MY_TOKEN: "v1-aaaaaa",
      db_password: "v2-aaaaaa",
      X_CONNECTION_STRING: "v3-aaaaaa",
      SERVICE_API_KEY: "v4-aaaaaa",
    };
    expect(names(secretEnv(env))).toEqual([
      "MY_TOKEN",
      "SERVICE_API_KEY",
      "X_CONNECTION_STRING",
      "db_password",
    ]);
  });

  test("matches the exact names", () => {
    expect(names(secretEnv({ GITHUB_TOKEN: "x-aaaaaa", OPENAI_API_KEY: "y-aaaaaa" }))).toEqual([
      "GITHUB_TOKEN",
      "OPENAI_API_KEY",
    ]);
  });

  test("leaves other names alone", () => {
    expect(secretEnv({ PATH: "/usr/bin", TOKENIZER_HOME: "/opt/t", HOME: "/home/x" })).toEqual([]);
  });

  test("match adds names and allow removes them", () => {
    const env = { ACME_ID: "acme-aaaaaa", MY_TOKEN: "tok-aaaaaa" };
    expect(names(secretEnv(env, { match: [/^ACME_/], allow: ["MY_TOKEN"] }))).toEqual(["ACME_ID"]);
  });

  test("a global-flag match regex matches every name, not every other one", () => {
    const env = { ACME_A: "a-aaaaaa", ACME_B: "b-aaaaaa", ACME_C: "c-aaaaaa" };
    expect(names(secretEnv(env, { match: [/^ACME_/g] }))).toEqual(["ACME_A", "ACME_B", "ACME_C"]);
  });

  test("skips empty values and keeps the value", () => {
    expect(secretEnv({ EMPTY_TOKEN: "", NONE_TOKEN: undefined, A_TOKEN: "abc-123456" })).toEqual([
      { name: "A_TOKEN", value: "abc-123456" },
    ]);
  });
});
