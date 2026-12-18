import { describe, it, expect } from "vitest";
import { computeLayout } from "../../explorer-app/src/layout/lane-engine.js";
import { computeRenderState } from "../../explorer-app/src/render-state.js";
import { GraphStore } from "../../explorer-app/src/store/graph-store.js";
import type { ExplorerNode, NodeType, PositionedNode } from "../../explorer-app/src/types.js";

const node = (
  id: string,
  type: NodeType,
  parentId?: string,
  detail: Record<string, string> = {}
): ExplorerNode => ({
  id,
  type,
  label: id,
  description: "",
  parentId,
  edgeCount: 0,
  detail,
});
const open = { _hasChildren: "true", _childCount: "2" };

/** a/{a1/{deep}, a2}, b — with a and a1 each a boundary. */
function makeStore(): GraphStore {
  const store = new GraphStore();
  store.meta = {
    topFolders: [node("a", "folder", "root", { ...open, boundary: "Outer" }), node("b", "folder")],
    topModules: [],
    topFiles: [],
    externals: [node("ext", "external")],
    crossEdges: [],
    parentOf: { a1: "a", a2: "a", deep: "a1" },
  } as unknown as GraphStore["meta"];
  const chunk = { kind: "folder" as const, exports: [], files: [], internalEdges: [] };
  store.folderChunks.set("a", {
    ...chunk,
    folderId: "a",
    externalEdges: [],
    subfolders: [node("a1", "folder", "a", { ...open, boundary: "Inner" })],
    modules: [node("a2", "module", "a")],
  });
  store.folderChunks.set("a1", {
    ...chunk,
    folderId: "a1",
    externalEdges: [],
    subfolders: [],
    modules: [node("deep", "module", "a1")],
  });
  return store;
}

const layoutWith = (expanded: string[]) => {
  const layout = computeLayout(makeStore(), (n) => expanded.includes(n.id));
  const at = (id: string): PositionedNode => layout.structureNodes.find((n) => n.id === id)!;
  return { layout, at };
};

describe("computeLayout", () => {
  it("places only visible nodes: no placeholders for closed folders", () => {
    expect(layoutWith([]).layout.structureNodes.map((n) => n.id)).toEqual(["a", "b"]);
  });

  it("only pushes down what is below when a folder opens", () => {
    const closed = layoutWith(["a"]);
    const opened = layoutWith(["a", "a1"]);
    expect([opened.at("a").x, opened.at("a").y]).toEqual([closed.at("a").x, closed.at("a").y]);
    expect([opened.at("a1").x, opened.at("a1").y]).toEqual([closed.at("a1").x, closed.at("a1").y]);
    expect(opened.at("b").y).toBeGreaterThanOrEqual(closed.at("b").y);
  });

  it("never overlaps two cards", () => {
    const { layout } = layoutWith(["a", "a1"]);
    const all = [...layout.structureNodes, ...layout.externalNodes];
    for (const [i, p] of all.entries()) {
      for (const q of all.slice(i + 1)) {
        const apart = p.x + p.w <= q.x || q.x + q.w <= p.x || p.y + p.h <= q.y || q.y + q.h <= p.y;
        expect(apart, `${p.id} / ${q.id}`).toBe(true);
      }
    }
  });

  it("draws each boundary around exactly its own subtree, nested ones inside", () => {
    const { layout, at } = layoutWith(["a", "a1"]);
    const [outer, inner] = layout.boundaries;
    expect([outer.name, inner.name]).toEqual(["Outer", "Inner"]);

    type Rect = { x: number; y: number; w: number; h: number };
    const contains = (box: Rect, n: Rect): boolean =>
      n.x >= box.x && n.y >= box.y && n.x + n.w <= box.x + box.w && n.y + n.h <= box.y + box.h;
    for (const id of ["a", "a1", "a2", "deep"]) expect(contains(outer, at(id)), id).toBe(true);
    for (const id of ["a1", "deep"]) expect(contains(inner, at(id)), id).toBe(true);
    expect(contains(outer, inner)).toBe(true);
    expect(at("b").y).toBeGreaterThanOrEqual(outer.y + outer.h);
    expect(at("a2").y).toBeGreaterThanOrEqual(inner.y + inner.h);
  });
});

describe("computeRenderState", () => {
  const litFor = (expanded: string[], focus: string[] | null): string[] | null => {
    const store = makeStore();
    const layout = computeLayout(store, (n) => expanded.includes(n.id));
    const { litIds } = computeRenderState(store, layout, focus);
    return litIds && [...litIds].sort();
  };

  it("keeps the way to a hidden match lit", () => {
    expect(litFor([], ["deep"])).toEqual(["a", "a1", "deep"]);
  });

  it("dims nothing when the map can draw none of the matches", () => {
    expect(litFor(["a"], ["some-flow"])).toBeNull();
    expect(litFor(["a"], [])).toBeNull();
    expect(litFor(["a"], null)).toBeNull();
  });
});
