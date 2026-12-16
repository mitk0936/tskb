import { describe, it, expect, expectTypeOf } from "vitest";
import { Boundary, Map } from "../../../src/maps/index.ts";

describe("Map", () => {
  it("builds nested boundaries", () => {
    const map = Map(Boundary("cloud", {}, [Boundary("api")]), Boundary("browser"));
    expect(map.all().map((b) => b.id)).toEqual(["cloud", "api", "browser"]);
    expect(map.parentOf("api")).toBe("cloud");
    expect(map.parentOf("cloud")).toBeUndefined();
    expect(map.boundary("api").id).toBe("api");
  });

  it("accepts children without options", () => {
    const cloud = Boundary("cloud", [Boundary("api"), Boundary("database")]);
    expect(cloud.children.map((c) => c.id)).toEqual(["api", "database"]);
  });

  it("keeps type, desc and meta, and definition sites", () => {
    const map = Map(
      Boundary("api", { type: "service", desc: "The shop's HTTP API", meta: { runs: "node" } })
    );
    const api = map.boundary("api");
    expect(api).toMatchObject({
      id: "api",
      type: "service",
      desc: "The shop's HTTP API",
      meta: { runs: "node" },
    });
    expect(api.definedAt).toMatch(/map\.test\.ts:\d+$/);
    expect(map.definedAt).toMatch(/map\.test\.ts:\d+$/);
  });

  it("is frozen", () => {
    const map = Map(Boundary("cloud", [Boundary("api")]));
    expect(Object.isFrozen(map)).toBe(true);
    expect(Object.isFrozen(map.boundary("cloud").children)).toBe(true);
  });

  it("rejects duplicate ids at runtime, naming both sites", () => {
    const build = () =>
      Map(Boundary("cloud", [Boundary("api")]) as never, Boundary("api") as never);
    expect(build).toThrow(
      /boundary 'api' is defined twice \(at .*map\.test\.ts:\d+ and .*map\.test\.ts:\d+\)/
    );
  });

  it("rejects an empty id", () => {
    expect(() => Boundary("")).toThrow(/requires a non-empty id/);
  });

  it("rejects an unknown id at runtime", () => {
    const map = Map(Boundary("api"));
    expect(() => map.boundary("nope" as never)).toThrow(/the map has no boundary 'nope'/);
  });

  it("types ids", () => {
    const map = Map(Boundary("cloud", [Boundary("api")]), Boundary("browser"));
    expectTypeOf(map.boundary).parameter(0).toEqualTypeOf<"cloud" | "api" | "browser">();
    // @ts-expect-error — not an id of the map
    expect(() => map.boundary("nope")).toThrow();
    // @ts-expect-error — duplicate id
    expect(() => Map(Boundary("a"), Boundary("a"))).toThrow();
    // @ts-expect-error — duplicate id across levels
    expect(() => Map(Boundary("a", [Boundary("b")]), Boundary("b"))).toThrow();
  });
});
