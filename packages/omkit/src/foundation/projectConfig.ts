import type { PatternRule } from "./redactionRules.ts";

export type { PatternRule } from "./redactionRules.ts";

/**
 * What a string being redacted is part of, and the node it belongs to when there is one.
 * Handed to plugins, so they can treat a log line differently from a file.
 */
export interface RedactInfo {
  where: "log" | "args" | "value" | "snapshot" | "file" | "source" | "failure";
  nodeId?: string;
}

/**
 * A project-level extension, listed in `omkit.config.ts`. `name` shows in placeholders, errors
 * and the redaction summary, and is unique per config. Every hook is optional; `redact` is the
 * only one so far, and later hooks will be new optional fields.
 */
export interface OmkitPlugin {
  name: string;
  /** Rewrites one string on its way into the record. Synchronous; runs after the built-ins. */
  redact?: (text: string, info: RedactInfo) => string;
}

/** The `redaction` section of `omkit.config.ts`. Every built-in layer is on without it. */
export interface RedactionConfig {
  /** More env var names whose values are secrets (`match`), and names that are not (`allow`). */
  env?: { match?: RegExp[]; allow?: string[] };
  /** Object keys whose values are masked, added to the defaults. */
  keys?: string[];
  /** `false` turns the token-format layer off; a list of rules replaces the defaults. */
  patterns?: boolean | PatternRule[];
  /** Fail the run when a token format matched or a binary file holds a secret. */
  strict?: boolean;
}

/** What `omkit.config.ts` exports by default. */
export interface OmkitProjectConfig {
  redaction?: RedactionConfig;
  plugins?: OmkitPlugin[];
}

/** The plugin hooks this version of omkit calls. */
export const SUPPORTED_HOOKS = ["redact"] as const;

/** Types an `omkit.config.ts` default export. Returns its argument unchanged. */
export function defineConfig(config: OmkitProjectConfig): OmkitProjectConfig {
  return config;
}

/** A config file that could not be loaded or is not valid. The message names the file. */
export class ConfigError extends Error {
  override name = "ConfigError";
}

type Raw = Record<string, unknown>;

const isRecord = (v: unknown): v is Raw =>
  typeof v === "object" && v !== null && !Array.isArray(v) && typeof (v as Raw).then !== "function";

const isStrings = (v: unknown): boolean =>
  Array.isArray(v) && v.every((s) => typeof s === "string");

/**
 * Check a config file's default export. Anything unexpected is an error rather than ignored:
 * a misspelled key or hook would otherwise switch something off without a word.
 */
export function validateProjectConfig(raw: unknown, file: string): OmkitProjectConfig {
  const fail = (problem: string): never => {
    throw new ConfigError(`omkit.config: ${file}: ${problem}`);
  };
  if (raw === undefined) fail("has no default export");
  if (!isRecord(raw)) return fail("default export must be an object");
  onlyKeys(raw, "", ["redaction", "plugins"], fail);
  if (raw.redaction !== undefined) checkRedaction(raw.redaction, fail);
  if (raw.plugins !== undefined) checkPlugins(raw.plugins, fail);
  return raw as OmkitProjectConfig;
}

function onlyKeys(
  record: Raw,
  prefix: string,
  allowed: readonly string[],
  fail: (problem: string) => never
): void {
  for (const key of Object.keys(record)) {
    if (!allowed.includes(key)) {
      fail(`unknown key "${prefix}${key}" (expected: ${allowed.join(", ")})`);
    }
  }
}

function checkRedaction(redaction: unknown, fail: (problem: string) => never): void {
  if (!isRecord(redaction)) fail("redaction must be an object");
  const r = redaction as Raw;
  onlyKeys(r, "redaction.", ["env", "keys", "patterns", "strict"], fail);
  if (r.env !== undefined) checkEnv(r.env, fail);
  if (r.keys !== undefined && !isStrings(r.keys)) {
    fail("redaction.keys must be an array of strings");
  }
  if (r.patterns !== undefined && typeof r.patterns !== "boolean" && !isRules(r.patterns)) {
    fail("redaction.patterns must be true, false or an array of { name, pattern }");
  }
  if (r.strict !== undefined && typeof r.strict !== "boolean") {
    fail("redaction.strict must be true or false");
  }
}

function checkEnv(raw: unknown, fail: (problem: string) => never): void {
  if (!isRecord(raw)) fail("redaction.env must be an object");
  const env = raw as Raw;
  onlyKeys(env, "redaction.env.", ["match", "allow"], fail);
  const regexps = Array.isArray(env.match) && env.match.every((m) => m instanceof RegExp);
  if (env.match !== undefined && !regexps) fail("redaction.env.match must be an array of RegExp");
  if (env.allow !== undefined && !isStrings(env.allow)) {
    fail("redaction.env.allow must be an array of strings");
  }
}

const isRules = (v: unknown): boolean =>
  Array.isArray(v) &&
  v.every(
    (rule) => isRecord(rule) && typeof rule.name === "string" && rule.pattern instanceof RegExp
  );

function checkPlugins(plugins: unknown, fail: (problem: string) => never): void {
  if (!Array.isArray(plugins)) fail("plugins must be an array");
  const names = new Set<string>();
  (plugins as unknown[]).forEach((plugin, i) => {
    if (!isRecord(plugin) || typeof plugin.name !== "string" || plugin.name === "") {
      fail(`plugins[${i}] has no name`);
    }
    const p = plugin as Raw & { name: string };
    if (names.has(p.name)) fail(`two plugins are named "${p.name}"`);
    names.add(p.name);
    for (const key of Object.keys(p)) {
      if (key === "name") continue;
      if (!(SUPPORTED_HOOKS as readonly string[]).includes(key)) {
        fail(
          `plugin "${p.name}" has an unknown hook "${key}" — this omkit supports: ${SUPPORTED_HOOKS.join(", ")}`
        );
      }
      if (typeof p[key] !== "function") fail(`plugin "${p.name}": ${key} must be a function`);
    }
  });
}
