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

export type RedactorOptions = Record<never, never>;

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

  // The options grow with the other layers; nothing is read from them yet.
  constructor(_opts: RedactorOptions = {}) {}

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

  /** Every layer, for one string. */
  text(text: string, _info: RedactInfo, _at?: RedactAt): string {
    return this.scrub(text);
  }

  /** Every registered value and encoded form as UTF-8 bytes, with its label, longest first. */
  forms(): ReadonlyArray<{ label: string; bytes: Buffer }> {
    this.formBytes ??= [...this.formLabels]
      .map(([form, label]) => ({ label, bytes: Buffer.from(form, "utf8") }))
      .sort((a, b) => b.bytes.length - a.bytes.length);
    return this.formBytes;
  }

  counts(): RedactionCounts {
    return { known: this.known, keys: 0, patterns: 0, plugins: {}, patternHits: [] };
  }
}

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
