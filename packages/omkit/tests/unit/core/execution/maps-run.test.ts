import { mkdtempSync, rmSync } from "node:fs";
import { readFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { afterEach, beforeEach, describe, expect, test } from "vitest";
import { om } from "../../../../src/index.ts";
import { Boundary, Code, Concept, Map } from "../../../../src/maps/index.ts";
import { ExecutionTree } from "../../../../src/core/ExecutionTree.ts";

/** Named by the trajectory below; declared here so its code resolves to this file. */
function placeOrder(): void {}

const ShopMap = Map(Boundary("browser"), Boundary("api"));
const browser = ShopMap.at("browser", { customer: Concept("Customer", { type: "actor" }) });
const api = ShopMap.at("api", { place: Code<typeof placeOrder>("Place order") });

const Checkout = ShopMap.trajectory("Checkout", { desc: "A customer pays" })
  .path("card accepted", (p) => p.from(browser.customer).to(api.place, "POST /api/checkout"))
  .path("card declined", (p) => p.from(browser.customer).to(api.place).to(browser.customer));

interface ResultNode {
  name: string;
  path: string;
  kind?: string;
  status: string;
  proof?: { ok: boolean; trajectory: string; path: string; evidence: unknown[] };
  children: ResultNode[];
}
interface Result {
  ok: boolean;
  failures: { action: string; error: string }[];
  root: ResultNode;
  trajectories: { name: string; paths: { name: string; steps: unknown[] }[] }[];
  proofs: { trajectory: string; path: string; node: string; ok: boolean }[];
  map?: { boundaries: { id: string }[]; nodes: { label: string; placements: string[] }[] };
}

let root: string;
let previousRoot: string | undefined;

beforeEach(() => {
  previousRoot = process.env.OMKIT_ROOT;
  root = mkdtempSync(path.join(tmpdir(), "omkit-maps-run-"));
  process.env.OMKIT_ROOT = root;
});

afterEach(() => {
  ExecutionTree.reset();
  process.exitCode = 0;
  if (previousRoot === undefined) delete process.env.OMKIT_ROOT;
  else process.env.OMKIT_ROOT = previousRoot;
  rmSync(root, { recursive: true, force: true });
});

async function readResult(): Promise<Result> {
  const file = path.join(ExecutionTree.last!.folder.path(), "result.json");
  return JSON.parse(await readFile(file, "utf8")) as Result;
}

const flat = (n: ResultNode): ResultNode[] => [n, ...n.children.flatMap(flat)];

describe("maps in a run", () => {
  test("each assert and snapshot of a proof records the line it was written at", async () => {
    await om("maps-proof-sites").run(async (ctx) => {
      const held = ctx.assert(true, "order placed"); // SITE:assert
      const shot = await ctx.snapshot("order", { id: 1 }); // SITE:snapshot
      Checkout.proof("card accepted", [held, shot]);
    });
    const here = new URL(import.meta.url).pathname.replace(/^\/([A-Za-z]:)/, "$1");
    const text = await readFile(here, "utf8");
    const lineOf = (mark: string) =>
      text.split("\n").findIndex((l) => l.includes(`// SITE:${mark}`) && !l.includes("lineOf")) + 1;
    const result = await readResult();
    const proofNode = flat(result.root).find((c) => c.kind === "proof")!;
    const [a, s] = proofNode.proof!.evidence as { site?: string }[];
    expect(a!.site).toMatch(new RegExp(`maps-run\\.test\\.ts:${lineOf("assert")}$`));
    expect(s!.site).toMatch(new RegExp(`maps-run\\.test\\.ts:${lineOf("snapshot")}$`));
  });

  test("records a proof as a node under the node that proved it", async () => {
    await om("maps-proof").run(async (ctx) => {
      Checkout.proof("card accepted", [ctx.assert(true, "order placed")]);
    });
    const result = await readResult();
    expect(result.ok).toBe(true);
    expect(result.proofs).toHaveLength(1);
    expect(result.proofs[0]).toMatchObject({
      trajectory: "Checkout",
      path: "card accepted",
      ok: true,
    });
    const proofNode = result.root.children.find((c) => c.kind === "proof")!;
    expect(proofNode.name).toBe("Checkout · card accepted");
    expect(proofNode.proof).toMatchObject({
      ok: true,
      trajectory: "Checkout",
      path: "card accepted",
    });
    expect(proofNode.proof!.evidence).toHaveLength(1);
    expect(result.proofs[0]!.node).toBe(proofNode.path);
    expect(result.trajectories.map((t) => t.name)).toEqual(["Checkout"]);
    expect(result.map!.boundaries.map((b) => b.id)).toEqual(["browser", "api"]);
  });

  test("a failed proof adds no failure beyond its assert", async () => {
    await om("maps-proof-failed").run(async (ctx) => {
      Checkout.proof("card declined", [ctx.assert(false, "card declined")]);
    });
    const result = await readResult();
    expect(result.failures).toHaveLength(1);
    expect(result.failures[0]!.error).toMatch(/assertion failed: card declined/);
    const proofNode = flat(result.root).find((n) => n.kind === "proof")!;
    expect(proofNode.proof!.ok).toBe(false);
    expect(proofNode.status).not.toBe("failed");
  });

  test("records listed trajectories without proofs", async () => {
    await om("maps-listed")
      .trajectories(Checkout)
      .run(async () => {});
    const result = await readResult();
    expect(result.proofs).toEqual([]);
    expect(result.trajectories).toHaveLength(1);
    expect(result.trajectories[0]!.paths.map((p) => p.name)).toEqual([
      "card accepted",
      "card declined",
    ]);
    expect(result.map!.nodes.map((n) => [n.label, n.placements])).toEqual([
      ["Customer", ["browser"]],
      ["Place order", ["api"]],
    ]);
  });

  test("records a listed trajectory once when it is also proven", async () => {
    await om("maps-listed-proven")
      .trajectories(Checkout)
      .run(async (ctx) => {
        Checkout.proof("card accepted", [ctx.assert(true, "ok")]);
      });
    const result = await readResult();
    expect(result.trajectories).toHaveLength(1);
  });

  test("refuses a second map", async () => {
    const Other = Map(Boundary("api"));
    const other = Other.at("api", { place: Code<typeof placeOrder>("Place order") });
    const T = Other.trajectory("Other").path("p", (p) => p.from(other.place).to(other.place));
    let error: unknown;
    await om("maps-two-maps").run(async (ctx) => {
      Checkout.proof("card accepted", [ctx.assert(true, "ok")]);
      try {
        T.proof("p", [ctx.assert(true, "ok")]);
      } catch (e) {
        error = e;
      }
    });
    expect((error as Error).message).toMatch(/a run draws through one map/);
  });

  test("listing trajectories from two maps is refused before the run starts", async () => {
    const Other = Map(Boundary("api"));
    const other = Other.at("api", { place: Code<typeof placeOrder>("Place order") });
    const T = Other.trajectory("Other").path("p", (p) => p.from(other.place).to(other.place));
    expect(() => om("maps-two-listed").trajectories(Checkout, T)).toThrow(
      /a run draws through one map/
    );
    expect(ExecutionTree.current).toBeFalsy();
    // and the next run in the process starts normally
    await om("maps-after-refusal").run(async () => {});
    expect((await readResult()).ok).toBe(true);
  });
});
