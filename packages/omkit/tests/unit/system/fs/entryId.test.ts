import { expect, test } from "vitest";
import { isSameEntry } from "../../../../src/system/fs/entryId.ts";

const born = (ino: bigint, birthtimeNs: bigint) => ({ ino, birthtimeNs });

test("another id is another file, with or without an event that hints at one", () => {
  expect(isSameEntry(born(1n, 5n), born(2n, 5n), false)).toBe(false);
  expect(isSameEntry(born(1n, 5n), born(2n, 5n), true)).toBe(false);
});

test("an id given out again is another file, once an event hinted at one", () => {
  expect(isSameEntry(born(1n, 5n), born(1n, 9n), true)).toBe(false);
});

test("a time of birth that moves with every write is no other file by itself", () => {
  expect(isSameEntry(born(1n, 5n), born(1n, 9n), false)).toBe(true);
});

test("nothing there both times is the same; something that came or went is not", () => {
  expect(isSameEntry(undefined, undefined, true)).toBe(true);
  expect(isSameEntry(undefined, born(1n, 5n), false)).toBe(false);
  expect(isSameEntry(born(1n, 5n), undefined, false)).toBe(false);
});
