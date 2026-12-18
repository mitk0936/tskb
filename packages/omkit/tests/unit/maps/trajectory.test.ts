import { describe, it, expect, expectTypeOf, vi } from "vitest";
import { Boundary, Code, Concept, Map } from "../../../src/maps/index.ts";
import {
  trajectoryInputOf,
  withProofSink,
  type AssertRecord,
  type ProofInput,
  type ProofSink,
} from "../../../src/foundation/evidence.ts";

class OrderService {
  place(): void {}
}
class OrderRepository {
  insert(): void {}
}
function submitCheckout(): void {}

const ShopMap = Map(
  Boundary("browser", { type: "application" }),
  Boundary("cloud", [Boundary("api"), Boundary("database")])
);

const browser = ShopMap.at("browser", {
  customer: Concept("Customer", { type: "actor" }),
  submit: Code<typeof submitCheckout>("Submit checkout"),
});
const api = ShopMap.at("api", {
  place: Code<OrderService["place"]>("Place order"),
  insert: Code<OrderRepository["insert"]>("Store order"),
});
const db = ShopMap.at("database", {
  orders: Concept("orders table", { type: "storage" }),
});

const Checkout = ShopMap.trajectory("Checkout", { desc: "A customer pays for their cart" })
  .path("card accepted", (p) =>
    p
      .from(browser.customer)
      .to(browser.submit)
      .to(api.place, "POST /api/checkout")
      .to(api.insert)
      .to(db.orders, "INSERT")
      .from(api.place)
      .to(browser.submit, "201 Created")
  )
  .path("card declined", (p) =>
    p
      .from(browser.customer)
      .to(browser.submit)
      .to(api.place, "POST /api/checkout")
      .to(browser.submit, "402 Payment Required")
  );

const record = (sink: ProofSink, passed = true, sequence = 1): AssertRecord =>
  withProofSink(
    { kind: "assert", message: "order stored", passed, nodeId: "n", path: "main", sequence },
    sink
  );

describe("trajectory", () => {
  it("keeps its name, desc and definition site", () => {
    expect(Checkout.name).toBe("Checkout");
    expect(Checkout.desc).toBe("A customer pays for their cart");
    expect(Checkout.definedAt).toMatch(/trajectory\.test\.ts:\d+$/);
    expect(Checkout.map).toBe(ShopMap);
    expect(Object.isFrozen(Checkout)).toBe(true);
  });

  it("numbers paths and steps in reading order", () => {
    expect(Checkout.paths.map((p) => [p.no, p.name])).toEqual([
      [1, "card accepted"],
      [2, "card declined"],
    ]);
    const steps = Checkout.paths[0]!.steps;
    expect(steps.map((s) => s.no)).toEqual([1, 2, 3, 4, 5]);
    expect(steps[0]).toMatchObject({
      from: { label: "Customer", kind: "actor", boundary: "browser" },
      to: { label: "Submit checkout", kind: "code", boundary: "browser" },
    });
    expect(steps[1]!.via).toBe("POST /api/checkout");
    expect(steps[0]).not.toHaveProperty("via");
    // `.from(api.place)` restarts the flow at Place order
    expect(steps[4]).toMatchObject({
      no: 5,
      from: { label: "Place order", boundary: "api" },
      to: { label: "Submit checkout" },
      via: "201 Created",
    });
  });

  it("has one way to step: .to, with via saying what kind of hop it is", () => {
    const t = ShopMap.trajectory("Order events").path("stored", (p) => {
      expect(Object.keys(p).sort()).toEqual(["from", "to"]);
      return p.from(api.insert).to(db.orders, "order.created");
    });
    expect(t.paths[0]!.steps[0]).toEqual({
      no: 1,
      from: expect.objectContaining({ label: expect.any(String) }),
      to: expect.objectContaining({ boundary: "database" }),
      via: "order.created",
    });
  });

  it("is immutable: .path returns a new trajectory", () => {
    const base = ShopMap.trajectory("Browse");
    const one = base.path("look", (p) => p.from(browser.customer).to(browser.submit));
    expect(base.paths).toHaveLength(0);
    expect(one.paths).toHaveLength(1);
  });

  it("rejects a from that is not earlier in the path", () => {
    const build = () =>
      ShopMap.trajectory("Checkout").path("card accepted", (p) =>
        p
          .from(browser.customer)
          .to(browser.submit)
          .from(api.insert as never)
          .to(db.orders)
      );
    expect(build).toThrow(
      /trajectory 'Checkout', path 'card accepted', step 2: from\(Store order\) is not earlier in this path/
    );
  });

  it("rejects a step before the first from", () => {
    const build = () =>
      ShopMap.trajectory("Checkout").path("x", (p) => (p as never as typeof p).to(api.place));
    expect(build).toThrow(/path 'x' must start with \.from\(…\)/);
  });

  it("rejects a landmark from another map", () => {
    const Other = Map(Boundary("api"));
    const other = Other.at("api", { place: Code<OrderService["place"]>("Place order") });
    const build = () =>
      ShopMap.trajectory("Checkout").path("x", (p) =>
        p.from(browser.customer).to(other.place as never)
      );
    expect(build).toThrow(/step 1: Place order is placed on another map/);
  });

  it("rejects something that is not a placed landmark", () => {
    const build = () =>
      ShopMap.trajectory("Checkout").path("x", (p) =>
        p.from(browser.customer).to(Concept("Raw") as never)
      );
    expect(build).toThrow(
      /step 1: expected a landmark placed with ShopMap\.at|placed with map\.at/
    );
  });

  it("rejects duplicate path names and empty paths", () => {
    const t = ShopMap.trajectory("Checkout").path("a", (p) =>
      p.from(browser.customer).to(browser.submit)
    );
    expect(() => t.path("a", (p) => p.from(browser.customer).to(browser.submit))).toThrow(
      /trajectory 'Checkout': path 'a' is defined twice/
    );
    expect(() => t.path("b", (p) => p.from(browser.customer))).toThrow(
      /path 'b' needs at least one step/
    );
  });

  it("exposes its input for the run", () => {
    const input = trajectoryInputOf(Checkout);
    expect(input?.trajectory.name).toBe("Checkout");
    expect(input?.trajectory.paths).toHaveLength(2);
    expect(input?.mapRef).toBe(ShopMap);
    expect(input?.map.boundaries.map((b) => [b.id, b.parent])).toEqual([
      ["browser", undefined],
      ["cloud", undefined],
      ["api", "cloud"],
      ["database", "cloud"],
    ]);
    const labels = input?.nodes.map((n) => [n.label, n.placements]);
    expect(labels).toEqual([
      ["Customer", ["browser"]],
      ["Submit checkout", ["browser"]],
      ["Place order", ["api"]],
      ["Store order", ["api"]],
      ["orders table", ["database"]],
    ]);
    expect(trajectoryInputOf({})).toBeUndefined();
  });

  it("types path names and in-path from targets", () => {
    expectTypeOf(Checkout.proof).parameter(0).toEqualTypeOf<"card accepted" | "card declined">();
    expect(() =>
      ShopMap.trajectory("T").path("p", (p) =>
        // @ts-expect-error — api.insert is not earlier in this path
        p.from(browser.customer).to(browser.submit).from(api.insert).to(db.orders)
      )
    ).toThrow();
  });
});

describe("trajectory.proof", () => {
  it("sends the path to the run's sink", () => {
    const sink = vi.fn<ProofSink>();
    const proof = Checkout.proof("card accepted", [record(sink)]);
    expect(sink).toHaveBeenCalledTimes(1);
    const input = sink.mock.calls[0]![0] as ProofInput;
    expect(input.path).toBe("card accepted");
    expect(input.trajectory.paths).toHaveLength(2);
    expect(input.provenAt).toMatch(/trajectory\.test\.ts:\d+$/);
    expect(input.evidence).toHaveLength(1);
    expect(proof).toMatchObject({ trajectory: "Checkout", path: "card accepted", ok: true });
  });

  it("is not ok when an assert failed", () => {
    const sink = vi.fn<ProofSink>();
    expect(Checkout.proof("card declined", [record(sink, false)]).ok).toBe(false);
  });

  it("rejects an unknown path", () => {
    const sink = vi.fn<ProofSink>();
    expect(() => Checkout.proof("nope" as never, [record(sink)])).toThrow(
      /trajectory 'Checkout' has no path 'nope' \(paths: card accepted, card declined\)/
    );
    expect(sink).not.toHaveBeenCalled();
  });

  it("rejects no records, hand-made records and records from two runs", () => {
    const hand = {
      kind: "assert",
      message: "m",
      passed: true,
      nodeId: "n",
      path: "p",
      sequence: 1,
    };
    expect(() => Checkout.proof("card accepted", [])).toThrow(/needs at least one record/);
    expect(() => Checkout.proof("card accepted", [hand as AssertRecord])).toThrow(
      /evidence must be what ctx\.assert/
    );
    expect(() =>
      Checkout.proof("card accepted", [record(vi.fn()), record(vi.fn(), true, 2)])
    ).toThrow(/every record must come from the same run/);
  });
});
