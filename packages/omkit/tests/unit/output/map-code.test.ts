import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import type { MapNodeSpec, TrajectorySpec } from "../../../src/foundation/evidence.ts";
import type { RunView } from "../../../src/output/writers/views.ts";
import { codeId, withMapCode } from "../../../src/output/writers/mapCode.ts";

let dir: string;
const file = (rel: string) => path.join(dir, rel);
const at = (rel: string, line: number) => `${file(rel)}:${line}`;

beforeAll(() => {
  dir = fs.realpathSync.native(fs.mkdtempSync(path.join(os.tmpdir(), "omkit-mapcode-")));
  fs.mkdirSync(path.join(dir, "app"));
  fs.writeFileSync(
    file("app/orders.ts"),
    [
      "/** Writes the order. Then returns. */", // 1
      "export function writeOrder(): void {}", // 2
      "export class OrderRepository {", // 3
      "  /** Stores the order row. */", // 4
      "  insert(): void {}", // 5
      "}",
      "export class OrderBook {", // 7
      "  readonly open = new Map<string, string>();", // 8
      "  readonly shipped: readonly string[] | undefined;", // 9
      "  readonly owner = new Date();", // 10
      "  isOpen(): boolean { return true; }", // 11
      "}",
    ].join("\n")
  );
  fs.writeFileSync(
    file("checkout.trajectory.ts"),
    [
      'import type { OrderRepository, writeOrder } from "./app/orders.ts";', // 1
      "declare const Code: any;", // 2
      'const write = Code<typeof writeOrder>("Write order");', // 3
      'const insert = Code<OrderRepository["insert"]>("Store order", { desc: "Mine" });', // 4
      'const nothing = Code<Missing>("Nothing");', // 5
      'import type { OrderBook } from "./app/orders.ts";', // 6
      'const open = Code<OrderBook["open"]>("Open orders");', // 7
      'const shipped = Code<OrderBook["shipped"]>("Shipped orders");', // 8
      'const owner = Code<OrderBook["owner"]>("Owner");', // 9
      'const check = Code<OrderBook["isOpen"]>("Still open?");', // 10
    ].join("\n")
  );
  fs.writeFileSync(
    file("refund.trajectory.ts"),
    [
      'import type { writeOrder } from "./app/orders.ts";', // 1
      "declare const Code: any;", // 2
      'const write = Code<typeof writeOrder>("Writes the order");', // 3
    ].join("\n")
  );
});
afterAll(() => fs.rmSync(dir, { recursive: true, force: true }));

const code = (id: string, label: string, definedAt: string, placements = ["api"]): MapNodeSpec => ({
  id,
  label,
  kind: "code",
  definedAt,
  sites: [at("checkout.trajectory.ts", 10)],
  placements,
});
const customer: MapNodeSpec = {
  id: "customer",
  label: "Customer",
  kind: "actor",
  sites: [],
  placements: ["browser"],
};

const end = (n: MapNodeSpec, boundary = "api") => ({
  id: n.id,
  label: n.label,
  kind: n.kind,
  boundary,
});

function runWith(nodes: MapNodeSpec[], trajectories: TrajectorySpec[]): RunView {
  return {
    ok: true,
    failures: [],
    assertions: { passed: 0, failed: 0 },
    startedAt: 0,
    endedAt: 0,
    duration: 0,
    rawStream: "raw.jsonl",
    root: {} as RunView["root"],
    artifacts: [],
    trajectories,
    proofs: [],
    map: { boundaries: [], nodes },
  };
}

const write = () => code("code:write-order@a", "Write order", at("checkout.trajectory.ts", 3));
const insert = (): MapNodeSpec => ({
  ...code("code:store-order@b", "Store order", at("checkout.trajectory.ts", 4)),
  desc: "Mine",
});
const checkout = (): TrajectorySpec => ({
  name: "Checkout",
  paths: [
    {
      no: 1,
      name: "card accepted",
      steps: [
        { no: 1, from: end(customer, "browser"), to: end(write()) },
        { no: 2, from: end(write()), to: end(insert()), via: "INSERT" },
      ],
    },
  ],
});

describe("withMapCode", () => {
  it("resolves Code<typeof fn> to its declaration and re-keys the steps", async () => {
    const warn = vi.fn();
    const run = await withMapCode(runWith([customer, write(), insert()], [checkout()]), warn);
    const node = run.map!.nodes.find((n) => n.label === "Write order")!;
    expect(node.code).toMatchObject({
      file: file("app/orders.ts"),
      line: 2,
      symbol: "writeOrder",
      symbolKind: "function",
    });
    expect(node.id).toBe(codeId(node.code!));
    // the declaration's JSDoc summary stands in for a missing desc
    expect(node.desc).toBe("Writes the order.");
    const steps = run.trajectories[0]!.paths[0]!.steps;
    expect(steps[0]!.to.id).toBe(node.id);
    expect(steps[1]!.from.id).toBe(node.id);
    expect(warn).not.toHaveBeenCalled();
  });

  it('resolves Code<Cls["method"]> through an import type, keeping its own desc', async () => {
    const run = await withMapCode(runWith([insert()], [checkout()]), vi.fn());
    const node = run.map!.nodes[0]!;
    expect(node.code).toMatchObject({ symbol: "insert", container: "OrderRepository", line: 5 });
    expect(node.desc).toBe("Mine");
    expect(run.trajectories[0]!.paths[0]!.steps[1]!.to.id).toBe(node.id);
  });

  it("merges a code landmark declared twice and warns on the label mismatch", async () => {
    const warn = vi.fn();
    const again = code(
      "code:writes-the-order@c",
      "Writes the order",
      at("refund.trajectory.ts", 3),
      ["worker"]
    );
    const run = await withMapCode(runWith([write(), again], []), warn);
    expect(run.map!.nodes).toHaveLength(1);
    const node = run.map!.nodes[0]!;
    expect(node.label).toBe("Write order");
    expect(node.placements).toEqual(["api", "worker"]);
    expect(warn).toHaveBeenCalledWith(
      `omkit: map landmark ${node.id} is labelled 'Write order' and 'Writes the order'; using 'Write order'`
    );
  });

  it("says what pattern each is, by its name or by what it holds", async () => {
    const node = (label: string, line: number): MapNodeSpec =>
      code(`code:${line}`, label, at("checkout.trajectory.ts", line));
    const labels = ["Store order", "Open orders", "Shipped orders", "Owner", "Still open?"];
    const nodes = [4, 7, 8, 9, 10].map((line, i) => node(labels[i]!, line));
    const run = await withMapCode(runWith(nodes, []), vi.fn());
    const said = Object.fromEntries(run.map!.nodes.map((n) => [n.label, n.pattern]));
    expect(said).toEqual({
      "Store order": undefined,
      "Open orders": "store",
      "Shipped orders": "store",
      Owner: undefined,
      "Still open?": "guard",
    });
    // the class a member stands on says one too; how it was found out is not recorded
    expect(run.map!.nodes[0]!.code!.containerPattern).toBe("database");
    expect(run.map!.nodes[1]!.code).not.toHaveProperty("containerPattern");
    expect(run.map!.nodes[1]!.code).not.toHaveProperty("collection");
  });

  it("takes the pattern a landmark names over the one its code says, even from a later one", async () => {
    const check = (id: string, pattern?: "plain" | "filter"): MapNodeSpec => ({
      ...code(id, "Still open?", at("checkout.trajectory.ts", 10)),
      ...(pattern ? { pattern } : {}),
    });
    const one = await withMapCode(runWith([check("code:a", "plain")], []), vi.fn());
    expect(one.map!.nodes[0]!.pattern).toBe("plain");
    const two = await withMapCode(
      runWith([check("code:a"), check("code:b", "filter")], []),
      vi.fn()
    );
    expect(two.map!.nodes.map((n) => n.pattern)).toEqual(["filter"]);
  });

  it("leaves concepts and unresolvable code as they are", async () => {
    const nothing = code("code:nothing@d", "Nothing", at("checkout.trajectory.ts", 5));
    const run = await withMapCode(runWith([customer, nothing], []), vi.fn());
    expect(run.map!.nodes).toEqual([customer, nothing]);
  });

  it("returns a run without a map as it is", async () => {
    const plain = { ...runWith([], []), map: undefined };
    expect(await withMapCode(plain, vi.fn())).toBe(plain);
  });
});
