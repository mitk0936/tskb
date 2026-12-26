import { createReadStream } from "node:fs";
import { readFile, readdir, rename as fsRename, stat, unlink, writeFile } from "node:fs/promises";
import path from "node:path";
import { createInterface } from "node:readline";
import { newUuid, shortId } from "../../foundation/ids.ts";
import { isArchive, isTextMime, mimeOf } from "../../foundation/mime.ts";
import { PLACEHOLDER, type Redactor } from "../../foundation/Redactor.ts";
import { isPackedReport } from "./packedReport.ts";
import {
  isRewriteTemp,
  REWRITE_TMP_MARK,
  rewriteTextFile,
  type RewriteOutcome,
} from "./rewriteText.ts";

/** What a scan did to each file it was given (paths as given). */
export interface FileScan {
  /** Text files that held a secret and were rewritten without it. */
  redacted: string[];
  /** Binary files holding a registered value: never changed, so only reported. */
  flagged: Array<{ file: string; label: string }>;
  /** Compressed archives, and other runs' reports: a byte search can't see inside them. */
  unscanned: string[];
  /** Text files a rewrite could not replace (Windows: someone had them open). */
  skipped: Array<{ file: string; reason: string }>;
}

/** JSON files up to this size are parsed, so the key-name layer applies; bigger ones go line by line. */
export const JSON_CAP = 32 * 1024 * 1024;

/** How much of a binary file {@link searchFile} reads at a time. */
export const SEARCH_CHUNK = 64 * 1024;

type Rename = (from: string, to: string) => Promise<void>;

/**
 * Take every secret the redactor knows out of these files. Text is rewritten in place, through a
 * temporary file, and JSON (`.json`, `.har`) also gets the key-name layer; binary files are
 * searched for every registered value and its encoded forms, and only reported; archives and
 * other runs' reports are listed as unscanned. A file that can't be read or replaced is reported
 * as skipped.
 */
export async function scanFiles(
  files: readonly string[],
  redactor: Redactor,
  deps: { rename?: Rename } = {}
): Promise<FileScan> {
  const scan: FileScan = { redacted: [], flagged: [], unscanned: [], skipped: [] };
  for (const file of files) {
    if (isArchive(file) || (await isPackedReport(file))) {
      scan.unscanned.push(file);
      continue;
    }
    const mime = mimeOf(file);
    if (!isTextMime(mime)) {
      const label = await searchFile(file, redactor.forms()).catch(() => undefined);
      if (label !== undefined) scan.flagged.push({ file, label });
      continue;
    }
    const { outcome, reason } = await redactText(file, mime, redactor, deps.rename ?? fsRename);
    if (outcome === "rewritten") scan.redacted.push(file);
    else if (outcome === "skipped") scan.skipped.push({ file, reason: reason ?? "unknown" });
  }
  return scan;
}

async function redactText(
  file: string,
  mime: string,
  redactor: Redactor,
  rename: Rename
): Promise<{ outcome: RewriteOutcome; reason?: string }> {
  const info = { where: "file" } as const;
  if (mime === "application/json") {
    const done = await redactJson(file, redactor, rename);
    if (done) return done;
  }
  return rewriteTextFile(file, (line) => redactor.text(line, info), { rename });
}

/**
 * A JSON file small enough to parse, through the key-name layer and every other one; keys are
 * scrubbed of known values too, as the structured walk never rewrites them. `undefined` when
 * the file is too big or doesn't parse, so the caller falls back to lines.
 */
async function redactJson(
  file: string,
  redactor: Redactor,
  rename: Rename
): Promise<{ outcome: RewriteOutcome; reason?: string } | undefined> {
  try {
    if ((await stat(file)).size > JSON_CAP) return undefined;
    const text = await readFile(file, "utf8");
    const out = redactJsonText(text, redactor);
    if (out === undefined) return undefined;
    if (out === JSON.stringify(JSON.parse(text), null, indentOf(text))) {
      return { outcome: "unchanged" };
    }
    const tmp = `${file}${REWRITE_TMP_MARK}${shortId(newUuid())}`;
    await writeFile(tmp, text.endsWith("\n") ? `${out}\n` : out, "utf8");
    try {
      await rename(tmp, file);
    } catch (e) {
      await unlink(tmp).catch(() => {});
      return { outcome: "skipped", reason: codeOf(e) };
    }
    return { outcome: "rewritten" };
  } catch (e) {
    return { outcome: "skipped", reason: codeOf(e) };
  }
}

/**
 * JSON text through the key-name layer and every other one, laid out as it came (indented when
 * it had line breaks); keys are scrubbed of known values too. `undefined` when it doesn't parse.
 */
export function redactJsonText(text: string, redactor: Redactor): string | undefined {
  let parsed: unknown;
  try {
    parsed = JSON.parse(text);
  } catch {
    return undefined;
  }
  const clean = redactor.value(parsed, { where: "file" });
  return redactor.scrub(JSON.stringify(clean, null, indentOf(text)));
}

const indentOf = (text: string): number | undefined => (text.includes("\n") ? 2 : undefined);

/**
 * Search a file's bytes for any of `forms` (longest first, as `Redactor.forms` gives them),
 * reading it in chunks that overlap by the longest form, so a match across two chunks is found.
 * Returns the label of the first form found.
 */
export async function searchFile(
  file: string,
  forms: ReadonlyArray<{ label: string; bytes: Buffer }>
): Promise<string | undefined> {
  if (forms.length === 0) return undefined;
  const keep = Math.max(...forms.map((f) => f.bytes.length)) - 1;
  let tail: Buffer = Buffer.alloc(0);
  for await (const chunk of createReadStream(file, { highWaterMark: SEARCH_CHUNK })) {
    const window = tail.length > 0 ? Buffer.concat([tail, chunk as Buffer]) : (chunk as Buffer);
    for (const form of forms) if (window.includes(form.bytes)) return form.label;
    tail = window.subarray(Math.max(0, window.length - keep));
  }
  return undefined;
}

/**
 * Search a text file, line by line, for any of `forms`, with omkit's placeholders blanked out
 * first: a value that is a word in a placeholder (`secret`, `redacted`) is not found in one.
 * Returns the label of the first form found.
 */
export async function searchText(
  file: string,
  forms: ReadonlyArray<{ label: string; text: string }>
): Promise<string | undefined> {
  if (forms.length === 0) return undefined;
  const input = createReadStream(file, { encoding: "utf8" });
  const lines = createInterface({ input, crlfDelay: Infinity });
  try {
    for await (const line of lines) {
      const label = searchLine(line, forms);
      if (label !== undefined) return label;
    }
    return undefined;
  } finally {
    lines.close();
    input.destroy(); // let go of the file now: on Windows an open handle blocks its rewrite
  }
}

/** The label of the first of `forms` in `line`, outside omkit's placeholders. */
export function searchLine(
  line: string,
  forms: ReadonlyArray<{ label: string; text: string }>
): string | undefined {
  const bare = line.replace(new RegExp(PLACEHOLDER.source, "g"), "\u0000");
  return forms.find((form) => bare.includes(form.text))?.label;
}

/**
 * Every file under `folder`, as absolute paths, minus what `skip` names (a skipped directory is
 * not walked) and the temporary files a rewrite leaves while it runs. Symbolic links are not
 * followed: one could lead outside the run folder, and nothing outside it is ever changed.
 */
export async function listFiles(folder: string, skip: (abs: string) => boolean): Promise<string[]> {
  const out: string[] = [];
  const walk = async (dir: string): Promise<void> => {
    const entries = await readdir(dir, { withFileTypes: true }).catch(() => []);
    for (const entry of entries) {
      const abs = path.join(dir, entry.name);
      if (skip(abs) || isRewriteTemp(entry.name)) continue;
      if (entry.isDirectory()) await walk(abs);
      else if (entry.isFile()) out.push(abs);
    }
  };
  await walk(folder);
  return out;
}

const codeOf = (e: unknown): string =>
  (e as NodeJS.ErrnoException | undefined)?.code ?? (e instanceof Error ? e.message : String(e));
