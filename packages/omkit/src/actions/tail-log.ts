import { open, stat } from "node:fs/promises";
import { basename, dirname, resolve } from "node:path";
import { StringDecoder } from "node:string_decoder";
import { action } from "../core/action.ts";
import { isSameEntry, type EntryId } from "../system/fs/entryId.ts";
import { watchFolder } from "../system/fs/watchFolder.ts";
import { pathTag } from "./tags.ts";

export interface TailLogOptions {
  /** Replay the file's existing content first. Default false (start at the end). */
  fromStart?: boolean;
  /** Text encoding of the file. Default "utf8". */
  encoding?: BufferEncoding;
  /** Coalesce rapid writes within this window. Default 50ms. */
  debounceMs?: number;
  /**
   * Also re-check the file's size this often (ms), independent of watch events; 0 disables.
   * Needed on Windows, where appends through a handle another process keeps open often raise
   * no directory notification until that handle closes. Default 500ms.
   */
  pollMs?: number;
  /**
   * Log `[diag]` lines (watch events, filter decisions, pump/read activity, sizes and
   * offsets — never file contents) into this action's log. Default: on when
   * `OMKIT_DEBUG` is set.
   */
  diagnostics?: boolean;
}

/**
 * Tails a (possibly not-yet-existing) text file and streams each appended line
 * into the run's log — like `proc` streams a child's stdout, but for a file some
 * *other* process writes. A missing folder is waited for too, at the start or after it
 * was deleted, and the log says so. Tracks a byte offset and reads only the delta,
 * buffering a partial trailing line until its newline. Starts from the top again when the
 * file shrinks (truncation), is deleted, or is replaced by another. Daemon: runs until
 * torn down, then flushes any partial line.
 */
export const tailLog = action("tailLog")
  .describe({
    summary:
      "Follows a log file that another program is writing, and copies each new line into this run's log.",
  })
  .run(async ({ signal, tag }, target: string, opts: TailLogOptions = {}) => {
    tag(pathTag(target)); // which file, so two tailLogs read apart in the report
    const file = resolve(target);
    const dir = dirname(file);
    const name = basename(file);
    const {
      fromStart = false,
      encoding = "utf8",
      debounceMs = 50,
      pollMs = 500,
      diagnostics = Boolean(process.env.OMKIT_DEBUG),
    } = opts;
    const diag = diagnostics ? (msg: string): void => console.log(`[diag] ${msg}`) : undefined;

    let known: EntryId | undefined; // the file `pos` is about; another may take its path
    let hinted = false; // an event since the last look told of a file made, deleted or renamed
    let pos = 0; // bytes consumed so far
    let pending = ""; // partial trailing line, buffered until its newline
    let decoder = new StringDecoder(encoding);

    const feed = (text: string): void => {
      pending += text;
      let newline: number;
      while ((newline = pending.indexOf("\n")) !== -1) {
        const line = pending.slice(0, newline).replace(/\r$/, "");
        pending = pending.slice(newline + 1);
        if (line) console.log(line);
      }
    };

    /** Log a trailing line that never got its newline. */
    const flush = (): void => {
      const rest = pending.replace(/\r$/, "");
      pending = "";
      if (rest) console.log(rest);
    };

    /** Read from the top next, dropping stale buffers. */
    const restart = (): void => {
      pos = 0;
      pending = "";
      decoder = new StringDecoder(encoding);
    };

    /** The file's size, having restarted when it is not the file read so far. */
    const sizeNow = async (): Promise<number | undefined> => {
      const wasHinted = hinted;
      hinted = false;
      try {
        const stats = await stat(file, { bigint: true });
        if (known && !isSameEntry(known, stats, wasHinted)) {
          diag?.(`replaced by another file at pos=${pos}, restarting from 0`);
          flush();
          restart();
          known = undefined;
        }
        known ??= stats;
        return Number(stats.size);
      } catch (err) {
        const { code } = err as NodeJS.ErrnoException;
        diag?.(`stat failed: ${code ?? err}`);
        if (code === "ENOENT") {
          flush();
          restart(); // what appears here next is a new file, however long
          known = undefined;
        }
        return undefined;
      }
    };

    const readDelta = async (): Promise<void> => {
      const size = await sizeNow();
      if (size === undefined) return; // missing/unreadable — wait for the next event
      if (size !== pos) diag?.(`read size=${size} pos=${pos}`); // quiet on idle poll ticks

      if (size < pos) {
        diag?.(`truncated ${pos} -> ${size}, restarting from 0`);
        restart();
      }
      if (size <= pos) return;

      const handle = await open(file, "r");
      try {
        const CHUNK = 64 * 1024;
        const buffer = Buffer.allocUnsafe(CHUNK);
        while (pos < size) {
          const length = Math.min(CHUNK, size - pos);
          const { bytesRead } = await handle.read(buffer, 0, length, pos);
          if (bytesRead === 0) break;
          pos += bytesRead;
          diag?.(`read bytes=${bytesRead} pos=${pos}`);
          feed(decoder.write(buffer.subarray(0, bytesRead)));
        }
      } finally {
        await handle.close();
      }
    };

    // Serialize reads; coalesce extra triggers into a single follow-up pass.
    let reading = false;
    let again = false;
    let stopped = false;
    const pump = (): void => {
      if (stopped) return;
      if (reading) {
        again = true;
        diag?.("pump: read in flight, queued follow-up");
        return;
      }
      reading = true;
      void (async () => {
        try {
          do {
            again = false;
            await readDelta();
          } while (again);
        } catch (err) {
          diag?.(`read failed: ${(err as NodeJS.ErrnoException).code ?? err}`);
          throw err;
        } finally {
          reading = false;
        }
      })();
    };

    let timer: ReturnType<typeof setTimeout> | undefined;
    const schedule = (): void => {
      if (timer) clearTimeout(timer);
      diag?.(`schedule pump in ${debounceMs}ms${timer ? " (reset pending timer)" : ""}`);
      timer = setTimeout(() => {
        timer = undefined;
        pump();
      }, debounceMs);
    };

    if (!fromStart) {
      try {
        const stats = await stat(file, { bigint: true });
        pos = Number(stats.size);
        known = stats;
      } catch {
        pos = 0;
      }
    }

    console.log(`tailing ${file}${fromStart ? " (from start)" : ""}`);
    diag?.(`watching dir=${dir} name=${name} startPos=${pos}`);
    // Fallback for missed notifications. Goes through the serialized pump and reads are
    // offset-based, so a tick racing a watch-triggered read can't overlap or duplicate it.
    const poll = pollMs > 0 ? setInterval(pump, pollMs) : undefined;
    try {
      await watchFolder(
        dir,
        (event, filename) => {
          const accepted = filename === null || filename === name;
          diag?.(`watch ${event} filename=${filename} ${accepted ? "accepted" : "ignored"}`);
          if (!accepted) return;
          if (event === "rename") hinted = true;
          schedule();
        },
        {
          signal,
          onMissing: () => console.log(`waiting for folder ${dir}`),
          onWatching: pump, // also the first read, with `fromStart`
        }
      );
    } finally {
      diag?.(`stop: pos=${pos} pendingChars=${pending.length}`);
      stopped = true;
      if (timer) clearTimeout(timer);
      if (poll) clearInterval(poll);
      flush();
    }
  });
