import { watch as fsWatch, type FSWatcher, type WatchEventType } from "node:fs";
import { stat } from "node:fs/promises";
import { basename, isAbsolute } from "node:path";
import { setTimeout as sleep } from "node:timers/promises";
import { isSameEntry, type EntryId } from "./entryId.ts";

/** How often a missing folder is looked for, and a watched one is checked to be the same still. */
const CHECK_MS = 200;

export interface WatchFolderOptions {
  /** Ends the watch. */
  readonly signal: AbortSignal;
  /** The folder is missing, from the start or since it was taken away: the wait for it begins. */
  readonly onMissing: () => void;
  /** The folder is watched from here on. No event told of what is in it already: look for that. */
  readonly onWatching: () => void;
}

/**
 * Watch `dir` until `signal` aborts, through the folder being missing, deleted or replaced.
 * `fs.watch` alone does neither: it throws on a missing folder, and one that is deleted leaves it
 * watching nothing, on Windows repeating one event without end. Any other failure to watch throws.
 */
export async function watchFolder(
  dir: string,
  listener: (event: WatchEventType, filename: string | null) => void,
  { signal, onMissing, onWatching }: WatchFolderOptions
): Promise<void> {
  const pause = (): Promise<void> => sleep(CHECK_MS, undefined, { signal }).catch(() => {});
  for (let missing = false; !signal.aborted; ) {
    let failure: Error | undefined;
    let ended = false;
    const watcher = open(dir, (event, filename) => {
      listener(event, filename);
      if (!isFolderItself(dir, event, filename)) return;
      ended = true;
      watcher?.close(); // now, not at the next check: see the endless event above
    });
    if (!watcher) {
      if (!missing) onMissing();
      missing = true;
      await pause();
      continue;
    }
    missing = false;
    try {
      watcher.on("error", (error) => {
        failure = error;
        ended = true;
      });
      onWatching();
      // Events don't tell of every loss: on Windows a renamed folder raises none.
      const id = await idOf(dir);
      while (!signal.aborted && !ended && isSameEntry(id, await idOf(dir), false)) await pause();
      // Older Node versions report a deleted folder as a failure: only one still there is real.
      if (failure && id && isSameEntry(id, await idOf(dir), true)) throw failure;
    } finally {
      watcher.close();
    }
  }
}

/** A watcher on `dir`, or `undefined` when it is missing. */
function open(dir: string, listener: Parameters<typeof watchFolder>[1]): FSWatcher | undefined {
  try {
    return fsWatch(dir, listener);
  } catch (err) {
    if ((err as NodeJS.ErrnoException).code === "ENOENT") return undefined;
    throw err;
  }
}

/**
 * Whether an event is about the watched folder, not something in it: it is gone. Windows names
 * the full path then, other systems the folder's own name. An entry of that same name looks no
 * different, which only costs opening the watcher again.
 */
export const isFolderItself = (
  dir: string,
  event: WatchEventType,
  filename: string | null
): boolean =>
  event === "rename" && filename !== null && (isAbsolute(filename) || filename === basename(dir));

const idOf = (dir: string): Promise<EntryId | undefined> =>
  stat(dir, { bigint: true }).catch(() => undefined);
