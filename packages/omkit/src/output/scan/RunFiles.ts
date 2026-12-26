import path from "node:path";
import type { Redactor } from "../../foundation/Redactor.ts";
import type { RedactionSummary } from "../writers/views.ts";
import { rewriteTextFile } from "./rewriteText.ts";
import {
  listFiles,
  scanFiles,
  searchFile,
  searchLine,
  searchText,
  type FileScan,
} from "./scanRunFolder.ts";

/** A registered secret found in a file: the file (relative to the run folder) and its label. */
export interface SecretHit {
  readonly file: string;
  readonly label: string;
}

/**
 * The files of one run folder, as far as secrets go. Files an om writes (artifacts or not) are
 * redacted in place at finalize, once the run's processes have stopped, or flagged when binary;
 * omkit's own files are written redacted, so they are only searched — the canary — and a hit
 * there means a path omkit missed.
 *
 * Never earlier: a rewrite replaces the file with a new one, and a process still writing to it
 * (a server's output redirected into the run folder) would go on writing to the old one, which
 * on Linux and macOS is gone — everything it wrote afterwards would be lost.
 *
 * What it found becomes `result.json`'s `redactions.files`, relative paths with `/`.
 */
export class RunFiles {
  private readonly redacted = new Set<string>();
  private readonly flagged = new Map<string, string>();
  private readonly unscanned = new Set<string>();
  private readonly outside = new Set<string>();

  constructor(
    private readonly folder: string,
    private readonly redactor: Redactor
  ) {}

  /**
   * A file registered with `ctx.artifact`. Outside the run folder it is listed and never
   * touched; inside it, finalize scans it with every other file the om left.
   */
  artifact(file: string): void {
    if (!this.inside(file)) this.outside.add(file);
  }

  /**
   * At finalize, before omkit writes its own files: every file the om left in the folder.
   * Returns them, so the canary can tell them from omkit's. A text file that still can't be
   * rewritten, but holds a secret, is flagged like a binary.
   */
  async scanOmFiles(): Promise<Set<string>> {
    const files = await listFiles(this.folder, (abs) => this.isOwn(abs));
    const scan = await scanFiles(files, this.redactor);
    this.note(scan);
    for (const { file } of scan.skipped) {
      const label = await searchFile(file, this.redactor.forms()).catch(() => undefined);
      if (label !== undefined) this.flagged.set(file, label);
    }
    return new Set(files);
  }

  /**
   * The canary: search omkit's own files — everything but `omFiles` — for `forms`, every
   * registered value and its encoded forms unless the caller narrowed them. Each hit is taken
   * out (known values only) and returned.
   */
  async canary(
    omFiles: ReadonlySet<string>,
    forms: ReturnType<Redactor["forms"]> = this.redactor.forms()
  ): Promise<SecretHit[]> {
    const own = await listFiles(this.folder, (abs) => omFiles.has(abs));
    return this.search(own, forms);
  }

  /**
   * Search the given text files (absolute) for `forms`, outside omkit's placeholders; take each
   * hit out and return them all.
   */
  async search(
    files: readonly string[],
    forms: ReturnType<Redactor["forms"]>
  ): Promise<SecretHit[]> {
    const hits: SecretHit[] = [];
    const texts = asText(forms);
    for (const file of files) {
      const label = await searchText(file, texts).catch(() => undefined);
      if (label === undefined) continue;
      hits.push({ file: this.rel(file), label });
      await rewriteTextFile(file, (line) => this.redactor.scrub(line));
    }
    return hits;
  }

  /**
   * The same for text on its way into `file`, which will hold it compressed: once it is written,
   * a search of the file finds nothing. Returns the text without the hit.
   */
  searchUnwritten(
    file: string,
    text: string,
    forms: ReturnType<Redactor["forms"]>
  ): { text: string; hit?: SecretHit } {
    const label = searchLine(text, asText(forms));
    if (label === undefined) return { text };
    return { text: this.redactor.scrub(text), hit: { file: this.rel(file), label } };
  }

  /** Binary files holding a registered value, relative to the folder. */
  flaggedFiles(): SecretHit[] {
    return [...this.flagged].map(([file, label]) => ({ file: this.rel(file), label }));
  }

  summary(): RedactionSummary["files"] {
    return {
      redacted: [...this.redacted].map((f) => this.rel(f)),
      flagged: this.flaggedFiles(),
      unscanned: [...this.unscanned].map((f) => this.rel(f)),
      outside: [...this.outside],
    };
  }

  private note(scan: FileScan): void {
    for (const file of scan.redacted) this.redacted.add(file);
    for (const { file, label } of scan.flagged) this.flagged.set(file, label);
    for (const file of scan.unscanned) this.unscanned.add(file);
  }

  /** omkit's own record while the run is live: `raw.jsonl` and the snapshots. */
  private isOwn(abs: string): boolean {
    const rel = path.relative(this.folder, abs);
    return rel === "raw.jsonl" || rel === "snapshots" || rel.startsWith(`snapshots${path.sep}`);
  }

  private inside(abs: string): boolean {
    const rel = path.relative(this.folder, abs);
    return rel !== "" && !rel.startsWith("..") && !path.isAbsolute(rel);
  }

  private rel(abs: string): string {
    return path.relative(this.folder, abs).split(path.sep).join("/");
  }
}

const asText = (forms: ReturnType<Redactor["forms"]>): Array<{ label: string; text: string }> =>
  forms.map(({ label, bytes }) => ({ label, text: bytes.toString("utf8") }));
