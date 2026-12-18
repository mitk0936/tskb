import { describe, expect, it } from "vitest";
import { buildGraph } from "../../explorer-app/src/graph-view/model.js";
import {
  flowScene,
  LABEL_W,
  MAX_PER_SIDE,
  nodeScene,
  type SceneItem,
} from "../../explorer-app/src/graph-view/scene.js";
import type { MetaChunk } from "../../explorer-app/src/graph/chunk-types.js";
import type { ExplorerLink, ExplorerNode, NodeType } from "../../explorer-app/src/types.js";

const node = (id: string, type: NodeType, description = ""): ExplorerNode => ({
  id,
  type,
  label: id,
  description,
  edgeCount: 0,
  detail: {},
});

/** A doc that mentions `mentions` modules, one flow and one term. */
function makeMeta(mentions = 2, extra: ExplorerLink[] = []): MetaChunk {
  const modules = Array.from({ length: mentions }, (_, i) => `m${i}`);
  return {
    docs: [node("doc", "doc", "How does it work?")],
    flows: [node("flow", "flow", "It runs")],
    terms: [node("word", "term", "What it means")],
    externals: [node("lib", "external")],
    topFolders: [],
    folderIds: ["src"],
    parentOf: Object.fromEntries(modules.map((m) => [m, "src"])),
    refs: Object.fromEntries(modules.map((m) => [m, { type: "module", display: `src/${m}.ts` }])),
    crossEdges: [
      ...modules.map((m): ExplorerLink => ({ source: "doc", target: m, type: "references" })),
      { source: "doc", target: "word", type: "references" },
      { source: "flow", target: "m0", type: "flow-step" },
      { source: "m0", target: "lib", type: "related-to", label: "draws with" },
      { source: "m0", target: "m1", type: "imports" },
      ...extra,
    ],
  } as unknown as MetaChunk;
}

const overlaps = (a: SceneItem, b: SceneItem): boolean =>
  a.side === b.side && Math.abs(a.x - b.x) < LABEL_W && Math.abs(a.y - b.y) < 16;

describe("buildGraph", () => {
  it("knows docs, flows, terms and the code they touch, by readable names", () => {
    const { nodes } = buildGraph(makeMeta());
    expect(nodes.get("doc")!.title).toBe("How does it work?");
    expect(nodes.get("m0")).toMatchObject({ type: "module", title: "m0.ts" });
    expect(nodes.get("word")!.type).toBe("term");
  });

  it("adds the folder around code, and leaves out links to unknown nodes", () => {
    const graph = buildGraph(makeMeta(2, [{ source: "doc", target: "gone", type: "references" }]));
    expect(graph.edges).toContainEqual({ source: "src", target: "m0", type: "contains" });
    expect(graph.nodes.has("gone")).toBe(false);
    expect(graph.edges.some((e) => e.target === "gone")).toBe(false);
  });
});

describe("nodeScene", () => {
  it("puts what leads to a node on its left and what it leads to on its right", () => {
    const scene = nodeScene(buildGraph(makeMeta()), "m0")!;
    const side = (id: string): string => scene.items.find((i) => i.id === id)!.side;
    expect([side("doc"), side("flow"), side("src")]).toEqual(["left", "left", "left"]);
    expect([side("lib"), side("m1")]).toEqual(["right", "right"]);
    expect(scene.items.find((i) => i.id === "lib")!.note).toBe("draws with");
  });

  it("shows each connected node once, joined to the one in the middle", () => {
    const again: ExplorerLink = { source: "m1", target: "m0", type: "imports" };
    const scene = nodeScene(buildGraph(makeMeta(2, [again])), "m0")!;
    const keys = scene.items.map((i) => i.key);
    expect(new Set(keys).size).toBe(keys.length);
    expect(scene.edges.map((e) => e.to)).toEqual(keys.slice(1));
    expect(scene.edges.every((e) => e.from === "m0")).toBe(true);
  });

  it("spreads a long list over both sides, with no two labels on top of each other", () => {
    const { items } = nodeScene(buildGraph(makeMeta(30)), "doc")!;
    expect(items.filter((i) => i.side === "left").length).toBeGreaterThan(10);
    expect(items.filter((i) => i.side === "right").length).toBeGreaterThan(10);
    for (const a of items) for (const b of items) if (a !== b) expect(overlaps(a, b)).toBe(false);
  });

  it("says how many it leaves out", () => {
    const scene = nodeScene(buildGraph(makeMeta(150)), "doc")!;
    expect(scene.items.length).toBeLessThanOrEqual(MAX_PER_SIDE * 2 + 1);
    const hidden = scene.headings.filter((h) => /^and \d+ more/.test(h.text));
    const left = hidden.reduce((n, h) => n + parseInt(h.text.slice(4), 10), 0);
    expect(left + scene.items.length - 1).toBe(151);
  });

  it("keeps to one side when compact", () => {
    const { items, bounds } = nodeScene(buildGraph(makeMeta(30)), "doc", true)!;
    expect(items.some((i) => i.side === "left")).toBe(false);
    expect(new Set(items.slice(1).map((i) => Math.sign(i.x)))).toEqual(new Set([1]));
    expect(bounds.x1 - bounds.x0).toBeLessThan(400);
  });

  it("is null for a node the graph does not know", () => {
    expect(nodeScene(buildGraph(makeMeta()), "nope")).toBeNull();
  });
});

describe("flowScene", () => {
  const steps = [
    { nodeId: "m0", label: "starts" },
    { nodeId: "m1", label: "works" },
    { nodeId: "m0", label: "ends" },
  ];

  it("has one numbered stop per step, also when a node comes back", () => {
    const { items, edges } = flowScene(buildGraph(makeMeta()), "flow", steps)!;
    expect(items.map((i) => [i.id, i.step, i.note])).toEqual([
      ["m0", 1, "starts"],
      ["m1", 2, "works"],
      ["m0", 3, "ends"],
    ]);
    expect(new Set(items.map((i) => i.key)).size).toBe(3);
    expect(edges.map((e) => [e.from, e.to])).toEqual([
      [items[0].key, items[1].key],
      [items[1].key, items[2].key],
    ]);
  });

  it("is a straight line when compact", () => {
    const { items } = flowScene(buildGraph(makeMeta()), "flow", steps, true)!;
    expect(new Set(items.map((i) => i.x))).toEqual(new Set([0]));
  });

  it("is null for a node without steps", () => {
    expect(flowScene(buildGraph(makeMeta()), "doc", [])).toBeNull();
  });
});
