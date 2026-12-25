import { existsSync, statSync, watch as fsWatch, type FSWatcher } from "node:fs";
import { readdir, stat } from "node:fs/promises";
import { basename, dirname, join, resolve } from "node:path";
import { action } from "../core/action.ts";
import { isSameEntry, type EntryId } from "../system/fs/entryId.ts";
import { isFolderItself } from "../system/fs/watchFolder.ts";
import { pathTag } from "./tags.ts";

export interface WatchDirOptions {
  /** Coalesce rapid events within this window. Default 50ms. */
  debounceMs?: number;
}

/** Events emitted by {@link watchDir}. Each payload is the absolute path of the entry. */
export interface WatchDirEvents {
  create: string;
  update: string;
  delete: string;
  /** The folder appeared (or existed at startup); fires again on recreation. */
  ready: string;
  /** The folder was removed (paired with `ready` when it's replaced). */
  removed: string;
}

const idOf = (dir: string): EntryId | undefined => {
  try {
    return statSync(dir, { bigint: true });
  } catch {
    return undefined;
  }
};

/**
 * Watches a directory and emits per-file events, surviving the folder being
 * deleted and recreated (e.g. a build that `rm -rf`s it first), alone or with
 * folders above it. Watches the existing ancestor chain so a stable ancestor keeps
 * firing when the target reappears; per-file changes are derived by re-`stat`ing and diffing mtimes.
 */
export const watchDir = action("watchDir")
  .describe({
    summary:
      "Keeps an eye on a folder, and notes every file that appears, changes or goes away in it.",
  })
  .emits<WatchDirEvents>()
  .run(({ signal, emit, tag }, target: string, opts: WatchDirOptions = {}) => {
    tag(pathTag(target)); // which folder, so two watchDirs read apart in the report
    const { debounceMs = 50 } = opts;
    const root = resolve(target);
    const targetName = basename(root);
    const targetParent = dirname(root);

    let seen = new Map<string, number>(); // abs path -> mtimeMs
    let current: EntryId | undefined; // the folder at the path, as last seen
    let churned = false; // an event since the last look told of a folder made, deleted or renamed

    const scan = async (): Promise<Map<string, number>> => {
      const next = new Map<string, number>();
      let entries: string[];
      try {
        entries = await readdir(root, { recursive: true });
      } catch {
        return next; // target missing/unreadable -> empty snapshot
      }
      for (const rel of entries) {
        const abs = join(root, rel);
        try {
          const stats = await stat(abs);
          if (stats.isFile()) next.set(abs, stats.mtimeMs);
        } catch {
          // entry vanished between readdir and stat — skip
        }
      }
      return next;
    };

    const recheck = async (isInitial: boolean): Promise<void> => {
      const next = await scan();
      if (!isInitial) {
        for (const [path, mtime] of next) {
          const prev = seen.get(path);
          if (prev === undefined) emit("create", path);
          else if (prev !== mtime) emit("update", path);
        }
        for (const path of seen.keys()) {
          if (!next.has(path)) emit("delete", path);
        }
      }
      seen = next;
    };

    const detectDir = (didChurn: boolean): void => {
      const now = idOf(root);
      if (isSameEntry(current, now, didChurn)) return;
      if (current) emit("removed", root);
      if (now) emit("ready", root);
      current = now;
    };

    const existingChain = (): string[] => {
      const chain: string[] = [];
      for (let dir = root; ; dir = dirname(dir)) {
        if (existsSync(dir)) chain.push(dir);
        if (dirname(dir) === dir) break;
      }
      return chain;
    };

    const watchers: FSWatcher[] = [];
    let armed: string[] = [];

    /** Watch one folder of the chain. */
    const watchOne = (dir: string): FSWatcher => {
      const id = idOf(dir);
      // The folder is gone, and its watcher is of no more use: a new one has to be opened, even
      // when there is a folder at that path again. Closed at once, as on Windows it repeats this
      // event without end, which would also keep putting off the look at what changed.
      const lost = (): void => {
        watcher.close();
        churned = true;
        schedule();
      };
      const watcher = fsWatch(dir, { recursive: dir === root }, (event, filename) => {
        if (isFolderItself(dir, event, filename)) return lost();
        if (dir === targetParent && filename === targetName && event === "rename") churned = true;
        schedule();
      });
      watcher.on("error", (error) => {
        // Older Node versions report a deleted folder as a failure: only one still there is real.
        if (id && isSameEntry(id, idOf(dir), true)) throw error;
        lost();
      });
      return watcher;
    };

    const arm = (force: boolean): void => {
      const chain = existingChain();
      const same = chain.length === armed.length && chain.every((d, i) => d === armed[i]);
      if (same && !force) return;

      for (const w of watchers) w.close();
      watchers.length = 0;
      for (const dir of chain) {
        try {
          watchers.push(watchOne(dir));
        } catch {
          // some ancestors may be unwatchable — ignore
        }
      }
      armed = chain;
    };

    let timer: ReturnType<typeof setTimeout> | undefined;
    let stopped = false;
    const schedule = (): void => {
      if (stopped) return; // a later tick could open the watchers again, with nobody to close them
      if (timer) clearTimeout(timer);
      timer = setTimeout(() => void tick(false), debounceMs);
    };

    const tick = async (isInitial: boolean): Promise<void> => {
      const didChurn = churned;
      churned = false;
      arm(didChurn);
      detectDir(didChurn);
      await recheck(isInitial);
    };

    void tick(true); // initial state + arm the chain

    return new Promise<void>((resolveRun) => {
      const stop = async (): Promise<void> => {
        stopped = true;
        if (timer) clearTimeout(timer);
        try {
          await tick(false); // final flush before teardown
        } finally {
          for (const w of watchers) w.close();
          watchers.length = 0;
          // A turn later: an error a listener threw in the flush is recorded first, so the run
          // fails with it instead of ending before it is seen.
          setImmediate(resolveRun);
        }
      };
      if (signal.aborted) void stop();
      else signal.addEventListener("abort", () => void stop(), { once: true });
    });
  });
