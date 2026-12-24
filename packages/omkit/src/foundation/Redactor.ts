import { DEFAULT_KEYS, DEFAULT_PATTERNS, type PatternRule } from "./redactionRules.ts";
import type { OmkitPlugin, RedactInfo } from "./projectConfig.ts";

export type { RedactInfo } from "./projectConfig.ts";

/** Where a string sits on the timeline — recorded with a pattern hit, so it can be found. */
export interface RedactAt {
  node?: string;
  sequence?: number;
}

/** What {@link Redactor.register} did with a value. */
export type RegisterOutcome = "registered" | "known" | "too-short" | "empty";

/** A token format that matched a string nobody registered. */
export interface PatternHit {
  rule: string;
  node?: string;
  sequence?: number;
}

/** How much the redactor replaced, by layer. Counts only — never values. */
export interface RedactionCounts {
  known: number;
  keys: number;
  patterns: number;
  plugins: Record<string, number>;
  patternHits: PatternHit[];
}

export interface RedactorOptions {
  /** Key names added to {@link DEFAULT_KEYS}. */
  keys?: readonly string[];
  /** `false` turns the token-format layer off; a list replaces {@link DEFAULT_PATTERNS}. */
  patterns?: boolean | readonly PatternRule[];
  /** Run after the built-in layers, in order, on every string. */
  plugins?: readonly OmkitPlugin[];
  /**
   * A plugin threw or returned something that is not a string. The string it was given has
   * already been replaced with `‹redaction-failed:NAME›`, and is not in `error`.
   */
  onPluginFailure?: (plugin: string, error: Error) => void;
}

/** Pattern hits kept for the summary; past this they are still counted, not listed. */
export const PATTERN_HITS_CAP = 100;

const KEY_PLACEHOLDER = "‹redacted:key›";

/** Shorter values are not registered: masking them would mask ordinary text. */
export const MIN_SECRET_LENGTH = 6;

const escapeRegExp = (s: string): string => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

/** A label as it appears inside a placeholder — it must not close the placeholder early. */
const cleanLabel = (label: string): string => label.replace(/[‹›]/g, "");

/**
 * omkit's own placeholders: `‹secret:LABEL›`, `‹redacted:key›`, `‹redacted:pattern:NAME›` and
 * `‹redaction-failed:NAME›`. The known-values layer leaves them as they are, so a value that is
 * a word in one (`secret`, `redacted`) can't mask the placeholder it was just replaced with.
 * Narrow on purpose: only these shapes, on one line, so text that merely uses the brackets is
 * still masked.
 */
export const PLACEHOLDER = /‹(?:secret|redacted|redaction-failed):[^‹›\r\n]{1,200}›/;

/**
 * Keeps secrets out of the run record. A pure string transformer: callers decide what passes
 * through it. Known values — registered from env vars, secret args and prompts, and
 * `ctx.secret` — are replaced with `‹secret:LABEL›`, in their plain and encoded forms. The
 * result never contains anything the redactor would replace again.
 */
export class Redactor {
  /** Registered value → its label. */
  private readonly values = new Map<string, string>();
  /** Every form of every registered value → the label it masks as. */
  private readonly formLabels = new Map<string, string>();
  private matcher: RegExp | undefined;
  private formBytes: ReadonlyArray<{ label: string; bytes: Buffer }> | undefined;
  private known = 0;
  private keyCount = 0;
  private patternCount = 0;
  private readonly hits: PatternHit[] = [];
  private readonly keys: ReadonlySet<string>;
  private readonly patterns: readonly PatternRule[];
  private readonly plugins: ReadonlyArray<{
    name: string;
    redact: NonNullable<OmkitPlugin["redact"]>;
  }>;
  private readonly pluginCounts: Record<string, number> = {};
  private readonly onPluginFailure: NonNullable<RedactorOptions["onPluginFailure"]>;

  constructor(opts: RedactorOptions = {}) {
    this.plugins = (opts.plugins ?? []).flatMap((p) =>
      p.redact ? [{ name: p.name, redact: p.redact }] : []
    );
    for (const p of opts.plugins ?? []) this.pluginCounts[p.name] = 0;
    this.onPluginFailure = opts.onPluginFailure ?? (() => {});
    this.keys = new Set([...DEFAULT_KEYS, ...(opts.keys ?? [])].map(normalizeKey));
    const rules =
      opts.patterns === false
        ? []
        : opts.patterns === true || !opts.patterns
          ? DEFAULT_PATTERNS
          : opts.patterns;
    // Every rule replaces all its matches, whatever flags it was written with.
    this.patterns = rules.map(({ name, pattern }) => ({
      name,
      pattern: pattern.flags.includes("g")
        ? pattern
        : new RegExp(pattern.source, `${pattern.flags}g`),
    }));
  }

  /** Register a value as secret. The first label a value is registered under is kept. */
  register(value: string, label: string): RegisterOutcome {
    if (value === "") return "empty";
    if (value.length < MIN_SECRET_LENGTH) return "too-short";
    if (this.values.has(value)) return "known";
    const name = cleanLabel(label);
    this.values.set(value, name);
    for (const form of formsOf(value)) {
      if (form.length >= MIN_SECRET_LENGTH && !this.formLabels.has(form)) {
        this.formLabels.set(form, name);
      }
    }
    const alternatives = [...this.formLabels.keys()].sort((a, b) => b.length - a.length);
    // Placeholders come first, so one is matched whole and kept rather than searched inside.
    this.matcher = new RegExp(
      [PLACEHOLDER.source, ...alternatives.map(escapeRegExp)].join("|"),
      "g"
    );
    this.formBytes = undefined;
    return "registered";
  }

  /** The known-values layer alone. */
  scrub(text: string): string {
    const matcher = this.matcher;
    if (!matcher || text === "") return text;
    return text.replace(matcher, (form) => {
      const label = this.formLabels.get(form);
      if (label === undefined) return form; // a placeholder, kept as it is
      this.known++;
      return `‹secret:${label}›`;
    });
  }

  /** Every layer, for one string: known values, then token formats, then the plugins. */
  text(text: string, info: RedactInfo, at: RedactAt = {}): string {
    return this.runPlugins(this.builtIn(text, at), info);
  }

  private builtIn(text: string, at: RedactAt): string {
    let out = this.scrub(text);
    for (const { name, pattern } of this.patterns) {
      out = out.replace(pattern, () => {
        this.patternCount++;
        if (this.hits.length < PATTERN_HITS_CAP) {
          this.hits.push({
            rule: name,
            ...(at.node === undefined ? {} : { node: at.node }),
            ...(at.sequence === undefined ? {} : { sequence: at.sequence }),
          });
        }
        return `‹redacted:pattern:${name}›`;
      });
    }
    return out;
  }

  /**
   * Each plugin in turn. One that throws, or returns anything but a string, fails closed: the
   * whole string becomes `‹redaction-failed:NAME›`, and the failure is reported without it.
   */
  private runPlugins(text: string, info: RedactInfo): string {
    let out = text;
    for (const { name, redact } of this.plugins) {
      let next: unknown;
      try {
        next = redact(out, info);
      } catch (e) {
        this.onPluginFailure(name, withoutInput(e, out));
        return `‹redaction-failed:${name}›`;
      }
      if (typeof next !== "string") {
        this.onPluginFailure(name, new TypeError(`returned ${typeof next}, not a string`));
        return `‹redaction-failed:${name}›`;
      }
      if (next !== out) this.pluginCounts[name] = (this.pluginCounts[name] ?? 0) + 1;
      out = next;
    }
    return out;
  }

  /**
   * A JSON-like value with every secret out: values under a matching key (or the `value` of a
   * `{ name, value }` pair whose name matches, the shape HAR headers use) are masked — every
   * string and number in them, keeping the shape, so a HAR's `cookies` list stays a list — and
   * every other string goes through {@link text}. Keys go through the known-values layer only, so
   * a secret used as a key is masked too. Returns a new value.
   */
  value<T>(value: T, info: RedactInfo): T {
    return this.walk(value, info, true, new Map()) as T;
  }

  /** {@link value} without the key-name layer — for records whose keys are omkit's own. */
  leaves<T>(value: T, info: RedactInfo): T {
    return this.walk(value, info, false, new Map()) as T;
  }

  private walk(
    value: unknown,
    info: RedactInfo,
    keys: boolean,
    seen: Map<object, unknown>
  ): unknown {
    if (typeof value === "string") return this.text(value, info);
    if (value === null || typeof value !== "object") return value;
    if (seen.has(value)) return seen.get(value);
    if (Array.isArray(value)) {
      const out: unknown[] = [];
      seen.set(value, out);
      for (const item of value) out.push(this.walk(item, info, keys, seen));
      return out;
    }
    const proto = Object.getPrototypeOf(value) as object | null;
    if (proto !== null && proto !== Object.prototype) return value; // not plain data: left as is
    return this.walkRecord(value as Record<string, unknown>, info, keys, seen);
  }

  private walkRecord(
    record: Record<string, unknown>,
    info: RedactInfo,
    keys: boolean,
    seen: Map<object, unknown>
  ): Record<string, unknown> {
    const out: Record<string, unknown> = {};
    seen.set(record, out);
    // `{ name: "authorization", value: "…" }` — how HAR files and cookie lists carry headers.
    const pair = keys && typeof record.name === "string" && this.isKey(record.name);
    for (const [key, item] of Object.entries(record)) {
      const masked = keys && (this.isKey(key) || (pair && key === "value"));
      out[this.scrub(key)] = masked ? this.maskKey(item, seen) : this.walk(item, info, keys, seen);
    }
    return out;
  }

  private isKey(name: string): boolean {
    return this.keys.has(normalizeKey(name));
  }

  /**
   * A value under a matching key: each string and number becomes the placeholder; lists and
   * plain objects keep their shape; `true`, `false` and `null` hold nothing to hide and stay.
   */
  private maskKey(value: unknown, seen: Map<object, unknown>): unknown {
    if (value === null || typeof value === "boolean" || value === undefined) return value;
    if (typeof value !== "object") {
      if (value !== KEY_PLACEHOLDER) this.keyCount++;
      return KEY_PLACEHOLDER;
    }
    if (seen.has(value)) return seen.get(value);
    const proto = Object.getPrototypeOf(value) as object | null;
    if (Array.isArray(value)) {
      const out: unknown[] = [];
      seen.set(value, out);
      for (const item of value) out.push(this.maskKey(item, seen));
      return out;
    }
    if (proto !== null && proto !== Object.prototype) return this.maskKey("", seen); // a Buffer, a Date
    const out: Record<string, unknown> = {};
    seen.set(value, out);
    for (const [key, item] of Object.entries(value))
      out[this.scrub(key)] = this.maskKey(item, seen);
    return out;
  }

  /** Every registered value and encoded form as UTF-8 bytes, with its label, longest first. */
  forms(): ReadonlyArray<{ label: string; bytes: Buffer }> {
    this.formBytes ??= [...this.formLabels]
      .map(([form, label]) => ({ label, bytes: Buffer.from(form, "utf8") }))
      .sort((a, b) => b.bytes.length - a.bytes.length);
    return this.formBytes;
  }

  counts(): RedactionCounts {
    return {
      known: this.known,
      keys: this.keyCount,
      patterns: this.patternCount,
      plugins: { ...this.pluginCounts },
      patternHits: [...this.hits],
    };
  }
}

/**
 * A plugin's error, minus the string the plugin was given — the message (and so the stack,
 * which repeats it) could quote a secret the plugin was meant to mask.
 */
function withoutInput(e: unknown, input: string): Error {
  const message = e instanceof Error ? e.message : String(e);
  const error = new Error(input ? message.split(input).join("‹input›") : message);
  error.name = e instanceof Error ? e.name : "Error";
  error.stack = `${error.name}: ${error.message}`;
  return error;
}

/** A PEM block's first or last line: `-----BEGIN RSA PRIVATE KEY-----`, `-----END CERTIFICATE-----`. */
const PEM_ARMOR = /^-----(?:BEGIN|END) [A-Z0-9 ]+-----$/;

const normalizeKey = (key: string): string => key.toLowerCase().replace(/[-_]/g, "");

/**
 * The forms a secret travels in: itself, base64 and base64url (an `Authorization: Basic`
 * header, a data URL), URL-encoded (a query string), JSON-escaped (inside a JSON string),
 * and each line of a multi-line value (output is captured line by line) — except PEM armor
 * lines (`-----BEGIN … KEY-----`), which every key shares: masking them in another, unregistered
 * key would break the block the PEM pattern needs, and leave that key's body readable.
 */
function formsOf(value: string): string[] {
  const bytes = Buffer.from(value, "utf8");
  return [
    value,
    bytes.toString("base64"),
    bytes.toString("base64url"),
    encodeURIComponent(value),
    JSON.stringify(value).slice(1, -1),
    ...value.split(/\r?\n/).filter((line) => !PEM_ARMOR.test(line.trim())),
  ];
}
