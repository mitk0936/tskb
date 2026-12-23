import { access } from "node:fs/promises";
import path from "node:path";
import { isArchive, isTextMime, mimeOf } from "../../foundation/mime.ts";
import type { Redactor } from "../../foundation/Redactor.ts";
import type { RedactionSummary } from "../writers/views.ts";
import { rewriteTextFile } from "./rewriteText.ts";
import { listFiles, scanFiles, searchFile, searchText, type FileScan } from "./scanRunFolder.ts";

/** A registered secret found in a file: the file (relative to the run folder) and its label. */
export interface SecretHit {
  readonly file: string;
  readonly label: string;
}

/**
 * The files of one run folder, as far as secrets go. Files an om writes (artifacts or not) are
 * redacted in place, or flagged when binary; omkit's own files are written redacted, so they
 * are only searched — the canary — and a hit there means a path omkit missed.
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
   * touched; inside it, the scan to run (by the caller, in turn with its other disk work)
   * is returned — `undefined` for omkit's own files, which the canary covers.
   */
  artifact(file: string): (() => Promise<void>) | undefined {
    if (!this.inside(file)) {
      this.outside.add(file);
      return undefined;
    }
    if (this.isOwn(file)) return undefined;
    return async () => {
      if (await exists(file)) this.note(await scanFiles([file], this.redactor));
    };
  }

  /**
   * After a late `ctx.secret`: the text files already in the folder. Binary files can't be
   * changed, so searching them waits for finalize.
   */
  async rescanText(): Promise<void> {
    const files = await listFiles(this.folder, (abs) => this.isOwn(abs));
    const text = files.filter((f) => !isArchive(f) && isTextMime(mimeOf(f)));
    this.note(await scanFiles(text, this.redactor));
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
    const texts = forms.map(({ label, bytes }) => ({ label, text: bytes.toString("utf8") }));
    for (const file of files) {
      const label = await searchText(file, texts).catch(() => undefined);
      if (label === undefined) continue;
      hits.push({ file: this.rel(file), label });
      await rewriteTextFile(file, (line) => this.redactor.scrub(line));
    }
    return hits;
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

const exists = (file: string): Promise<boolean> =>
  access(file).then(
    () => true,
    () => false
  );
