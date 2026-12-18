import { describe, it, expect } from "vitest";
import { SearchIndex, type SearchEntry } from "../../explorer-app/src/search/rank.js";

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
const ids = (query: string): string[] => index.search(query).map((e) => e.id);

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
});
