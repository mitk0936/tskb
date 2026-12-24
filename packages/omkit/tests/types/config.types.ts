// Compiled by tests/unit/types/types.test.ts, never run. Each `@ts-expect-error` must still be
// an error: an unused one is itself a compile error, so a type that loosens fails the test.
import { defineConfig, type OmkitPlugin } from "../../src/index.ts";
import { prompt } from "../../src/actions/prompt.ts";

export const full = defineConfig({
  redaction: {
    env: { match: [/^ACME_/], allow: ["PUBLIC_KEY_ID"] },
    keys: ["sessionId"],
    patterns: [{ name: "acme", pattern: /ACME-\d+/g }],
    strict: false,
  },
  plugins: [{ name: "acme-ids", redact: (text, info) => `${info.where}:${text}` }],
});

export const empty = defineConfig({});
export const patternsOff = defineConfig({ redaction: { patterns: false } });
export const plugin: OmkitPlugin = { name: "bare" };

// @ts-expect-error — not a config key
export const unknownKey = defineConfig({ redact: {} });

// @ts-expect-error — keys is a list of names
export const keysString = defineConfig({ redaction: { keys: "sessionId" } });

// @ts-expect-error — redact must return a string
export const badReturn = defineConfig({ plugins: [{ name: "n", redact: () => 42 }] });

// Secret prompts: free text and multiline can be secret; a choice can't, as its answer is one of
// the listed values.
export function secretPrompts(): void {
  void prompt({ message: "Password?", secret: true });
  void prompt({ kind: "multiline", message: "Paste the key", secret: true });
  // @ts-expect-error — a choice is never secret
  void prompt({ kind: "choice", choices: ["a"], secret: true });
}
