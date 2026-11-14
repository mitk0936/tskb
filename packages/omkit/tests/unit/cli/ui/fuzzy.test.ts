import { describe, expect, test } from "vitest";
import { fuzzyFilter, fuzzyScore } from "../../../../src/cli/ui/fuzzy.ts";

const names = (items: string[], query: string): string[] => fuzzyFilter(items, query, (s) => s);

describe("fuzzyScore", () => {
  test("matches characters in order, with gaps, whatever the case", () => {
    expect(fuzzyScore("dpy", "deploy")).toBeDefined();
    expect(fuzzyScore("BLDDOCS", "build-docs")).toBeDefined();
  });

  test("characters out of order are no match", () => {
    expect(fuzzyScore("yd", "deploy")).toBeUndefined();
  });

  test("characters spread across a long text are no match", () => {
    expect(fuzzyScore("de", "build Compile the docs graph")).toBeUndefined();
  });

  test("finds a tight match after a loose start", () => {
    // the first `d` is too far from any `e`; the later "dev" is the match
    expect(fuzzyScore("dev", "d xxxxxxxxxxxxxxxx dev")).toBeDefined();
  });

  test("every word of the query must match, in any order", () => {
    expect(fuzzyScore("graph docs", "Compile the docs graph")).toBeDefined();
    expect(fuzzyScore("graph nope", "Compile the docs graph")).toBeUndefined();
  });
});

describe("fuzzyFilter", () => {
  test("an empty or blank query keeps every item, in order", () => {
    const items = ["b", "a"];
    expect(names(items, "")).toEqual(items);
    expect(names(items, "  ")).toEqual(items);
  });

  test("a contiguous match ranks above a gapped one", () => {
    expect(names(["item-17", "item-7"], "item-7")).toEqual(["item-7", "item-17"]);
  });

  test("a match at a word start ranks above one inside a word", () => {
    expect(names(["bundle", "run-dev", "undev"], "dev")).toEqual(["run-dev", "undev"]);
  });

  test("a camelCase hump counts as a word start", () => {
    expect(names(["xbuild", "watchBuild"], "build")).toEqual(["watchBuild", "xbuild"]);
  });

  test("an earlier match wins a tie, so a name beats its summary", () => {
    expect(names(["other dev stack", "dev stack"], "dev")).toEqual([
      "dev stack",
      "other dev stack",
    ]);
  });
});
