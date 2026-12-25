import { describe, it, expect, expectTypeOf } from "vitest";
import { Boundary, Code, Concept, Map, isPlaced, type Placed } from "../../../src/maps/index.ts";

class OrderService {
  place(): void {}
}
function submitCheckout(): void {}

const ShopMap = Map(
  Boundary("browser", { type: "application" }),
  Boundary("cloud", [Boundary("api", { type: "service" })])
);

describe("Code", () => {
  it("keeps label, desc, meta and its call site", () => {
    const place = Code<OrderService["place"]>("Place order", {
      desc: "Places an order",
      meta: { owner: "orders" },
    });
    expect(place).toMatchObject({
      label: "Place order",
      id: "code:place-order",
      kind: "code",
      desc: "Places an order",
      meta: { owner: "orders" },
    });
    expect(place.definedAt).toMatch(/landmark\.test\.ts:16$/);
    expect(Object.isFrozen(place)).toBe(true);
  });

  it("rejects an empty label", () => {
    expect(() => Code<typeof submitCheckout>(" ")).toThrow(/requires a non-empty label/);
  });

  it("only takes code types", () => {
    // @ts-expect-error — a string is not code
    Code<string>("x");
    Code<typeof submitCheckout>("fn");
    Code<typeof OrderService>("class");
    Code<OrderService["place"]>("member");
  });

  it("takes a member that may be unset", () => {
    class Tracker {
      private record: { id: string } | undefined;
      onChange?: () => void;
      last: Date | null = null;
      name: string | undefined;
    }
    Code<Tracker["record"]>("private, or undefined");
    Code<Tracker["onChange"]>("optional");
    Code<Tracker["last"]>("nullable");
    // @ts-expect-error — still a string when set
    Code<Tracker["name"]>("primitive");
  });
});

describe("Concept", () => {
  it("defaults its type to concept", () => {
    expect(Concept("Checkout session")).toMatchObject({
      label: "Checkout session",
      id: "checkout-session",
      kind: "concept",
    });
  });

  it("keeps its type", () => {
    expect(Concept("Customer", { type: "actor" }).kind).toBe("actor");
  });
});

describe("pattern", () => {
  it("is kept on code and concepts alike, and absent when not given", () => {
    expect(Code<typeof String>("Orders", { pattern: "queue" }).pattern).toBe("queue");
    expect(Concept("Orders", { type: "storage", pattern: "cache" }).pattern).toBe("cache");
    expect("pattern" in Concept("Orders")).toBe(false);
  });

  it("refuses one there is no shape for, and names those there are", () => {
    expect(() => Code<typeof String>("Orders", { pattern: "quue" as never })).toThrow(
      /'Orders': no pattern 'quue'.*queue.*plain/
    );
  });
});

describe("map.at", () => {
  it("places a group in a boundary", () => {
    const api = ShopMap.at("api", { place: Code<OrderService["place"]>("Place order") });
    expect(api.place.boundary).toBe("api");
    expect(api.place.key).toBe("place");
    expect(api.place.landmark.label).toBe("Place order");
    expect(api.place.map).toBe(ShopMap);
    expect(isPlaced(api.place)).toBe(true);
    expect(isPlaced({ boundary: "api", key: "x" })).toBe(false);
    expect(Object.isFrozen(api)).toBe(true);
  });

  it("rejects an unknown boundary at runtime", () => {
    expect(() => ShopMap.at("nope" as never, {})).toThrow(/no boundary 'nope' in the map/);
  });

  it("rejects something that is not a landmark", () => {
    expect(() => ShopMap.at("api", { x: submitCheckout } as never)).toThrow(
      /at\('api'\): 'x' is not a landmark: use Code<T>\(…\) or Concept\(…\)/
    );
  });

  it("types placements by boundary and key", () => {
    const api = ShopMap.at("api", { place: Code<OrderService["place"]>("Place order") });
    expectTypeOf(api.place).toEqualTypeOf<Placed<"api", "place">>();
    // @ts-expect-error — not a boundary of the map
    expect(() => ShopMap.at("nope", {})).toThrow();
  });
});
