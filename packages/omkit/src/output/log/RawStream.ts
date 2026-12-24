import { createWriteStream, type WriteStream } from "node:fs";
import { rename, unlink, writeFile } from "node:fs/promises";
import type { LogEntry } from "../../foundation/LogEntry.ts";
import type { LogStore } from "./LogStore.ts";

const line = (entry: LogEntry): string => `${JSON.stringify(entry)}\n`;

/**
 * Streams every entry to `raw.jsonl` as one JSON object per line, live, for the
 * whole run — the crash-insurance / machine-merge record. `run(store)` subscribes
 * (replay + live) and resolves once the store closes and the file is flushed.
 *
 * {@link rewrite} replaces what is already on disk, for a secret registered late.
 */
export class RawStream {
  /** Test seam: the rename a rewrite uses, so a test can make it fail as Windows can. */
  static rename: (from: string, to: string) => Promise<void> = rename;

  private file: WriteStream;
  /** Entries written so far — the lines a rewrite must replace. */
  private written = 0;
  /** Set while a rewrite runs; the live loop waits on it before writing the next entry. */
  private paused: Promise<void> | undefined;
  /** Resolves once the live loop has ended the file for good. */
  private closed: Promise<void> | undefined;

  constructor(private readonly absPath: string) {
    this.file = createWriteStream(absPath, { flags: "w" });
  }

  async run(store: LogStore): Promise<void> {
    for await (const entry of store.subscribe({ replay: true })) {
      if (this.paused) await this.paused;
      this.file.write(line(entry));
      this.written++;
    }
    if (this.paused) await this.paused;
    const file = this.file;
    this.closed = new Promise<void>((resolve) => file.end(resolve));
    await this.closed;
  }

  /**
   * Replace the file's contents with the first lines of `history` (the store's, already
   * scrubbed): the entries written so far while the run is live, all of them once it is over.
   * The live loop holds its next write until the file is reopened, so no entry is lost or
   * written twice. Resolves `false` when the rename failed and the old file is still there.
   */
  async rewrite(history: readonly LogEntry[]): Promise<boolean> {
    if (this.closed) {
      await this.closed;
      return this.replace(history);
    }
    let release!: () => void;
    this.paused = new Promise<void>((resolve) => (release = resolve));
    try {
      const count = this.written;
      const old = this.file;
      await new Promise<void>((resolve) => old.end(resolve));
      const ok = await this.replace(history.slice(0, count));
      this.file = createWriteStream(this.absPath, { flags: "a" });
      return ok;
    } finally {
      this.paused = undefined;
      release();
    }
  }

  private async replace(entries: readonly LogEntry[]): Promise<boolean> {
    const tmp = `${this.absPath}.omkit-tmp`;
    try {
      await writeFile(tmp, entries.map(line).join(""), "utf8");
      await RawStream.rename(tmp, this.absPath);
      return true;
    } catch {
      await unlink(tmp).catch(() => {});
      return false;
    }
  }
}
