import type { BigIntStats } from "node:fs";

/** What tells a file or folder from another one that takes its path later. */
export type EntryId = Pick<BigIntStats, "ino" | "birthtimeNs">;

/**
 * Whether two looks at a path found the same file or folder, or nothing both times. Linux often
 * gives the `ino` of a deleted one to the next, so once an event `hinted` at another one, the time
 * of birth has to match too. Only then: where a file system keeps no such time, Node may give that
 * of the last change, which is another one after every write.
 */
export const isSameEntry = (
  before: EntryId | undefined,
  now: EntryId | undefined,
  hinted: boolean
): boolean => before?.ino === now?.ino && (!hinted || before?.birthtimeNs === now?.birthtimeNs);
