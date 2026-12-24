import { createReadStream, createWriteStream, type WriteStream } from "node:fs";
import { rename as fsRename, unlink } from "node:fs/promises";
import { once } from "node:events";
import { newUuid, shortId } from "../../foundation/ids.ts";

/** What {@link rewriteTextFile} did. */
export type RewriteOutcome = "unchanged" | "rewritten" | "skipped";

/** Temporary files a rewrite writes next to the file it replaces; scans skip them. */
export const REWRITE_TMP_MARK = ".omkit-tmp-";

/** A temporary file omkit writes while it replaces another (`raw.jsonl.omkit-tmp` included). */
export const isRewriteTemp = (name: string): boolean => name.includes(".omkit-tmp");

/**
 * Pass a text file through `line`, one line at a time, so a large file never has to fit in
 * memory. A changed file is written to a temporary file beside it and renamed over it; a file
 * `line` leaves alone is not touched at all. Line endings (`\n` or `\r\n`) are kept, and
 * `line` never sees them.
 *
 * A rename that fails — on Windows, another process holding the file — leaves the original in
 * place and reports `skipped` with the error code, so the caller can try again later.
 */
export async function rewriteTextFile(
  file: string,
  line: (line: string) => string,
  deps: { rename?: (from: string, to: string) => Promise<void> } = {}
): Promise<{ outcome: RewriteOutcome; reason?: string }> {
  const rename = deps.rename ?? fsRename;
  const tmp = `${file}${REWRITE_TMP_MARK}${shortId(newUuid())}`;
  const out = createWriteStream(tmp);
  let changed = false;
  try {
    let rest = "";
    const emit = async (raw: string, newline: boolean): Promise<void> => {
      const cr = raw.endsWith("\r");
      const body = cr ? raw.slice(0, -1) : raw;
      const next = line(body);
      if (next !== body) changed = true;
      await write(out, `${next}${cr ? "\r" : ""}${newline ? "\n" : ""}`);
    };
    // `encoding` decodes across chunk boundaries, so a multi-byte character is never split.
    for await (const chunk of createReadStream(file, { encoding: "utf8" })) {
      const parts = (rest + (chunk as string)).split("\n");
      rest = parts.pop() ?? "";
      for (const part of parts) await emit(part, true);
    }
    if (rest !== "") await emit(rest, false);
    out.end();
    await once(out, "close");
  } catch (e) {
    out.destroy();
    await unlink(tmp).catch(() => {});
    return { outcome: "skipped", reason: codeOf(e) };
  }
  if (!changed) {
    await unlink(tmp).catch(() => {});
    return { outcome: "unchanged" };
  }
  try {
    await rename(tmp, file);
    return { outcome: "rewritten" };
  } catch (e) {
    await unlink(tmp).catch(() => {});
    return { outcome: "skipped", reason: codeOf(e) };
  }
}

async function write(stream: WriteStream, text: string): Promise<void> {
  if (!stream.write(text)) await once(stream, "drain");
}

const codeOf = (e: unknown): string =>
  (e as NodeJS.ErrnoException | undefined)?.code ?? (e instanceof Error ? e.message : String(e));
