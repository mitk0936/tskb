import { describe, it, expect } from "vitest";
import { searchGraph, toSearchEntries } from "../../src/core/search/search-graph.js";
import type { DocNode, KnowledgeGraph, ModuleNode } from "../../src/core/graph/types.js";

// A made-up bakery shop. One module is linked to everything, so a bonus for busy nodes would show.

const byId = <T extends { id: string }>(...nodes: T[]): Record<string, T> =>
  Object.fromEntries(nodes.map((n) => [n.id, n]));

const doc = (
  id: string,
  explains: string,
  content: string,
  priority: DocNode["priority"] = "supplementary"
): DocNode => ({ id, type: "doc", explains, priority, filePath: id, content, format: "tsx" });

const mod = (id: string, resolvedPath: string, desc: string): ModuleNode => ({
  id,
  type: "module",
  desc,
  resolvedPath,
});

const emptyNodes: KnowledgeGraph["nodes"] = {
  folders: {},
  modules: {},
  terms: {},
  exports: {},
  files: {},
  externals: {},
  flows: {},
  docs: {},
};

const PRICE_GUARD = "docs/prices/stale-price-guard.tskb.tsx";

const nodes: KnowledgeGraph["nodes"] = {
  ...emptyNodes,
  docs: byId(
    doc(
      PRICE_GUARD,
      "How does the shop keep an old price from replacing a new one?",
      '<p>A reload can finish late. A snapshot taken before the last edit is dropped. See <a class="tskb-ref" data-node-type="module">prices</a>.</p>',
      "constraint"
    ),
    doc(
      "docs/orders/main.tskb.tsx",
      "How is an order taken, paid and handed over?",
      "<p>The till creates the order. Payment closes it.</p>",
      "essential"
    ),
    doc(
      "docs/displays/main.tskb.tsx",
      "How does the shop screen show the queue?",
      "<p>This display is refreshed when an order changes.</p>"
    ),
    doc(
      "docs/ovens/schedule.tskb.tsx",
      "When does each oven start?",
      "<p>The night shift preheats at four. Sourdough needs steam.</p>"
    )
  ),
  folders: byId(
    {
      id: "ovens",
      type: "folder",
      desc: "Oven control",
      path: "src/ovens",
      packageName: "@bakery/ovens",
    },
    { id: "displays", type: "folder", desc: "Screens in the shop", path: "src/displays" }
  ),
  modules: byId(
    mod("prices.PriceStore", "src/prices/priceStore.ts", "Holds the price list"),
    mod("orders.OrderManager", "src/orders/manager.ts", "Takes and closes orders"),
    {
      ...mod(
        "displays.screenManager",
        "src/displays/screenManager.ts",
        "Decides what this display shows"
      ),
      edgeCount: 130,
    },
    mod("ovens.scheduler", "src/ovens/scheduler.ts", "Starts each oven on time")
  ),
  exports: byId({
    id: "app.context.orderManager",
    type: "export",
    desc: "The shared order manager",
    resolvedPath: "src/app/context.ts",
  }),
  terms: byId({
    id: "sourdough-starter",
    type: "term",
    desc: "The living dough that raises bread",
  }),
  flows: byId({
    id: "order-checkout",
    type: "flow",
    desc: "From the first item to the receipt",
    priority: "supplementary",
    steps: [{ nodeId: "orders.OrderManager", order: 0, label: "closes the order" }],
  }),
  externals: byId({
    id: "stripe",
    type: "external",
    desc: "Takes card payments",
    metadata: { kind: "payments" },
  }),
};

const withNodes = (n: KnowledgeGraph["nodes"]): KnowledgeGraph => ({
  nodes: n,
  edges: Object.keys(n.modules)
    .filter((id) => id !== "displays.screenManager")
    .map((to) => ({ from: "displays.screenManager", to, type: "imports" })),
  metadata: {} as KnowledgeGraph["metadata"],
});

const shop = withNodes(nodes);
const ids = (query: string): string[] => searchGraph(shop, query).map((h) => h.entry.id);

describe("searchGraph", () => {
  it.each([
    ["how is an old price prevented from replacing a new one?", PRICE_GUARD],
    ["stale price", PRICE_GUARD],
    ["snapshot before the last edit", PRICE_GUARD],
    ["OrderManager", "orders.OrderManager"],
    ["src/orders/manager.ts", "orders.OrderManager"],
    ["order checkout", "order-checkout"],
  ])("puts the right node first for: %s", (query, expected) => {
    expect(ids(query)[0]).toBe(expected);
  });

  it.each([
    ["sourdough steam", "docs/ovens/schedule.tskb.tsx"],
    ["PriceStroe", "prices.PriceStore"],
    ["@bakery/ovens", "ovens"],
    ["card payments", "stripe"],
  ])("finds the right node in the first three for: %s", (query, expected) => {
    expect(ids(query).slice(0, 3)).toContain(expected);
  });

  it("finds nothing for words that resemble nothing", () => {
    expect(ids("zzqx nonsense")).toEqual([]);
  });

  it("does not search what a doc only has inside its tags", () => {
    expect(ids("data-node-type")).toEqual([]);
  });

  it("looks only at the asked types", () => {
    const hits = searchGraph(shop, "order", ["doc"]);
    expect(hits.length).toBeGreaterThan(0);
    expect(new Set(hits.map((h) => h.entry.type))).toEqual(new Set(["doc"]));
  });

  it("finds nothing in an empty graph", () => {
    expect(searchGraph(withNodes(emptyNodes), "order")).toEqual([]);
  });
});

describe("toSearchEntries", () => {
  it("names a doc by its file and keeps the node it came from", () => {
    const entry = toSearchEntries(shop, ["doc"]).find((e) => e.id === PRICE_GUARD);
    expect(entry).toMatchObject({ label: "stale-price-guard", path: PRICE_GUARD });
    expect(entry?.node).toBe(nodes.docs[PRICE_GUARD]);
  });

  it("names other nodes by the last part of their id, and flows, terms and externals by all of it", () => {
    const label = (id: string) => toSearchEntries(shop).find((e) => e.id === id)?.label;
    expect(label("orders.OrderManager")).toBe("OrderManager");
    const dotted = withNodes({
      ...emptyNodes,
      externals: byId({ id: "node.js", type: "external", desc: "", metadata: {} }),
    });
    expect(toSearchEntries(dotted)[0].label).toBe("node.js");
  });
});
