import { describe, it, expect } from "vitest";
import { SearchIndex, type SearchEntry } from "../../src/core/search/rank.js";

const entry = (over: Partial<SearchEntry> & { id: string }): SearchEntry => ({
  type: "module",
  label: over.id.split(".").pop()!,
  desc: "",
  content: "",
  ...over,
});

const index = new SearchIndex([
  entry({ id: "build-pipeline", type: "flow", desc: "Source files through extraction to graph" }),
  entry({ id: "cli.build", type: "export", desc: "Builds the graph" }),
  entry({ id: "spa.router", label: "Router", path: "src/router/Router.ts", desc: "Panel router" }),
  entry({ id: "spa.lane-engine", path: "src/lane-engine.ts", content: "function computeLayout" }),
  entry({ id: "docs/search", type: "doc", desc: "How does search rank results?" }),
  entry({ id: "src/router", type: "folder", path: "src/router", undocumented: true }),
]);
const ids = (query: string): string[] => index.search(query).map((e) => e.entry.id);

describe("SearchIndex", () => {
  it("ranks the node a phrase names first, whatever separates its words", () => {
    expect(ids("build pipeline")[0]).toBe("build-pipeline");
  });

  it("ignores filler words in a question", () => {
    expect(ids("how does the search work")).toEqual(ids("search work"));
    expect(ids("how does the search work")[0]).toBe("docs/search");
  });

  it("finds nothing for a word that resembles nothing", () => {
    expect(ids("zzzzqqq")).toEqual([]);
    expect(ids("   ")).toEqual([]);
  });

  it("forgives a typo, but only when there is no literal match", () => {
    expect(ids("rotuer")).toContain("spa.router");
    expect(ids("router")).not.toContain("cli.build");
  });

  it("searches code outlines", () => {
    expect(ids("computeLayout")).toEqual(["spa.lane-engine"]);
  });

  it("ranks documented nodes above files that are only on disk", () => {
    expect(ids("router")).toEqual(["spa.router", "src/router"]);
  });

  it("ignores the punctuation of a question, a quoted phrase or a pattern", () => {
    // Whole hits, not just ids: a word that keeps its "?" is only found by the spelling fallback.
    expect(index.search("build pipeline?")).toEqual(index.search("build pipeline"));
    expect(index.search('"build pipeline"')).toEqual(index.search("build pipeline"));
    expect(index.search("!router")).toEqual(index.search("router"));
    expect(index.search("router |")).toEqual(index.search("router"));
    expect(index.search("build - pipeline")).toEqual(index.search("build pipeline"));
    expect(ids("router")[0]).toBe("spa.router");
  });

  it.each([
    "Prices: kept, then (sometimes) dropped — late",
    "prices kept then sometimes dropped late",
    "kept, then",
  ])("finds a phrase whether or not its punctuation was typed: %s", (query) => {
    const docs = new SearchIndex([
      entry({ id: "docs/scattered", content: "Late, then sometimes dropped. Prices are kept" }),
      entry({ id: "docs/phrase", content: "Prices: kept, then (sometimes) dropped — late" }),
    ]);
    const [best, other] = docs.search(query);
    expect(best.entry.id).toBe("docs/phrase");
    expect(best.score).toBeGreaterThan(other.score);
  });

  it("finds a file by its path, typed the Windows way too", () => {
    for (const query of ["src\\router\\Router.ts", ".\\src\\router\\Router.ts"]) {
      const [best] = index.search(query);
      expect(best.entry.id).toBe("spa.router");
      expect(best.score).toBe(1);
    }
  });

  it("survives a query with nothing to look for", () => {
    expect(ids("???")).toEqual([]);
    expect(() => ids("how does the")).not.toThrow();
  });

  it("puts an exact name first, preferring the same case", () => {
    const names = new SearchIndex([
      entry({ id: "app.context.orderManager" }),
      entry({ id: "orders.OrderManager" }),
      entry({ id: "docs/orders", type: "doc", desc: "OrderManager and orderManager" }),
    ]);
    const order = (query: string): string[] => names.search(query).map((h) => h.entry.id);
    expect(order("OrderManager").slice(0, 2)).toEqual([
      "orders.OrderManager",
      "app.context.orderManager",
    ]);
    expect(order("orderManager").slice(0, 2)).toEqual([
      "app.context.orderManager",
      "orders.OrderManager",
    ]);
  });

  it("never treats a file missing from the map as an exact name", () => {
    const file = index.search("src/router").find((h) => h.entry.id === "src/router");
    expect(file?.score).toBeLessThan(1);
  });

  it("gives a full score to an exact name only", () => {
    const names = new SearchIndex([entry({ id: "orders.OrderManagerFactory" })]);
    expect(names.search("OrderManagerFactory")[0].score).toBe(1);
    expect(names.search("OrderManager")[0].score).toBeLessThan(1);
  });

  it("scores a partial match low and says which words it found", () => {
    const [best] = index.search("build zebra");
    expect(best.matched).toEqual(["build"]);
    expect(best.words).toBe(2);
    expect(best.score).toBeLessThan(0.5);
  });

  it("counts a repeated word once", () => {
    expect(index.search("build build zebra")[0]).toMatchObject({ matched: ["build"], words: 2 });
  });

  it("does not list a word that was only guessed at as matched", () => {
    const hit = index.search("rotuer").find((h) => h.entry.id === "spa.router");
    expect(hit?.matched).toEqual([]);
  });

  it("returns every match and leaves the cut to the caller", () => {
    const many = new SearchIndex(
      Array.from({ length: 80 }, (_, i) => entry({ id: `orders.part${i}` }))
    );
    expect(many.search("orders")).toHaveLength(80);
  });
});
