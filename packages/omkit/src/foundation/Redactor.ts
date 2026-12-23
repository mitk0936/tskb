import { DEFAULT_KEYS, DEFAULT_PATTERNS, type PatternRule } from "./redactionRules.ts";

/**
 * What a string being redacted is part of, and the node it belongs to when there is one.
 * Handed to plugins, so they can treat a log line differently from a file.
 */
export interface RedactInfo {
  where: "log" | "args" | "value" | "snapshot" | "file" | "source" | "failure";
  nodeId?: string;
}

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

  constructor(opts: RedactorOptions = {}) {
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
    this.matcher = new RegExp(alternatives.map(escapeRegExp).join("|"), "g");
    this.formBytes = undefined;
    return "registered";
  }

  /** The known-values layer alone. */
  scrub(text: string): string {
    const matcher = this.matcher;
    if (!matcher || text === "") return text;
    return text.replace(matcher, (form) => {
      this.known++;
      return `‹secret:${this.formLabels.get(form)}›`;
    });
  }

  /** Every layer, for one string: known values, then token formats. */
  text(text: string, _info: RedactInfo, at: RedactAt = {}): string {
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
   * A JSON-like value with every secret out: values under a matching key (or the `value` of a
   * `{ name, value }` pair whose name matches, the shape HAR headers use) are masked whole, and
   * every other string goes through {@link text}. Keys are never rewritten. Returns a new value.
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
    const record = value as Record<string, unknown>;
    const out: Record<string, unknown> = {};
    seen.set(value, out);
    const pair = keys && typeof record.name === "string" && this.isKey(record.name);
    for (const [key, item] of Object.entries(record)) {
      out[key] =
        keys && (this.isKey(key) || (pair && key === "value"))
          ? this.maskKey(item)
          : this.walk(item, info, keys, seen);
    }
    return out;
  }

  private isKey(name: string): boolean {
    return this.keys.has(normalizeKey(name));
  }

  private maskKey(value: unknown): string {
    if (value !== KEY_PLACEHOLDER) this.keyCount++;
    return KEY_PLACEHOLDER;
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
      plugins: {},
      patternHits: [...this.hits],
    };
  }
}

const normalizeKey = (key: string): string => key.toLowerCase().replace(/[-_]/g, "");

/**
 * The forms a secret travels in: itself, base64 and base64url (an `Authorization: Basic`
 * header, a data URL), URL-encoded (a query string), JSON-escaped (inside a JSON string),
 * and each line of a multi-line value (output is captured line by line).
 */
function formsOf(value: string): string[] {
  const bytes = Buffer.from(value, "utf8");
  return [
    value,
    bytes.toString("base64"),
    bytes.toString("base64url"),
    encodeURIComponent(value),
    JSON.stringify(value).slice(1, -1),
    ...value.split(/\r?\n/),
  ];
}
