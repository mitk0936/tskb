import { describe, expect, test } from "vitest";
import {
  ConfigError,
  defineConfig,
  validateProjectConfig,
} from "../../../src/foundation/projectConfig.ts";

const FILE = "/p/omkit.config.ts";

describe("validateProjectConfig", () => {
  test.each<[string, unknown, string]>([
    [
      "unknown top-level key",
      { redact: {} },
      'unknown key "redact" (expected: redaction, plugins)',
    ],
    [
      "unknown redaction key",
      { redaction: { pattern: true } },
      'unknown key "redaction.pattern" (expected: env, keys, patterns, strict)',
    ],
    [
      "unknown env key",
      { redaction: { env: { matches: [] } } },
      'unknown key "redaction.env.matches" (expected: match, allow)',
    ],
    [
      "keys not an array",
      { redaction: { keys: "x" } },
      "redaction.keys must be an array of strings",
    ],
    [
      "match not RegExps",
      { redaction: { env: { match: ["^A"] } } },
      "redaction.env.match must be an array of RegExp",
    ],
    [
      "allow not strings",
      { redaction: { env: { allow: [1] } } },
      "redaction.env.allow must be an array of strings",
    ],
    [
      "patterns of the wrong shape",
      { redaction: { patterns: [{ name: "x" }] } },
      "redaction.patterns must be true, false or an array of { name, pattern }",
    ],
    [
      "strict not a boolean",
      { redaction: { strict: "yes" } },
      "redaction.strict must be true or false",
    ],
    ["plugins not an array", { plugins: {} }, "plugins must be an array"],
    ["plugin without a name", { plugins: [{}] }, "plugins[0] has no name"],
    [
      "duplicate plugin names",
      { plugins: [{ name: "a" }, { name: "a" }] },
      'two plugins are named "a"',
    ],
    [
      "unknown hook",
      { plugins: [{ name: "a", onLog() {} }] },
      'plugin "a" has an unknown hook "onLog" — this omkit supports: redact',
    ],
    [
      "redact not a function",
      { plugins: [{ name: "a", redact: 1 }] },
      'plugin "a": redact must be a function',
    ],
    ["no default export", undefined, "has no default export"],
    ["a function", () => ({}), "default export must be an object"],
    ["a promise", Promise.resolve({}), "default export must be an object"],
    ["an array", [], "default export must be an object"],
  ])("%s", (_name, raw, message) => {
    let error: unknown;
    try {
      validateProjectConfig(raw, FILE);
    } catch (e) {
      error = e;
    }
    expect(error).toBeInstanceOf(ConfigError);
    expect((error as Error).message.startsWith(`omkit.config: ${FILE}: `)).toBe(true);
    expect((error as Error).message).toContain(message);
  });

  test("a full valid config comes back as given", () => {
    const plugin = { name: "acme-ids", redact: (t: string) => t };
    const config = {
      redaction: {
        env: { match: [/^ACME_/], allow: ["PUBLIC_KEY_ID"] },
        keys: ["sessionId"],
        patterns: [{ name: "acme", pattern: /ACME-\d+/ }],
        strict: false,
      },
      plugins: [plugin],
    };
    expect(validateProjectConfig(config, FILE)).toEqual(config);
    expect(validateProjectConfig({}, FILE)).toEqual({});
    expect(validateProjectConfig({ redaction: { patterns: false } }, FILE)).toEqual({
      redaction: { patterns: false },
    });
  });

  test("defineConfig returns its argument", () => {
    const config = { redaction: { strict: true } };
    expect(defineConfig(config)).toBe(config);
  });
});
