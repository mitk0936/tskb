import { readdirSync } from "node:fs";
import vm from "node:vm";
import * as d3 from "d3";
import { describe, expect, test } from "vitest";
import { bundleD3, d3Parts } from "../../../scripts/d3-parts.mjs";
import { viewerDir, viewerSource } from "../../support/viewer.ts";

/** The build puts only the parts of d3 that the report's page uses into a page. */
describe("the d3 a report carries", () => {
  test("is what the page's scripts name, however the call is laid out", () => {
    const source =
      "const s = d3.select(a); d3\n  .zoom(); d3.zoomTransform(n); d3 . select(b); // d3js.org";
    expect(d3Parts(source)).toEqual(["select", "zoom", "zoomTransform"]);
  });

  test("a name d3 doesn't have stops the build, rather than the page", () => {
    expect(() => d3Parts("d3.selekt(a)")).toThrow(/d3 has no "selekt"/);
  });

  test("has every part the page's scripts use, their methods too, and is far smaller", async () => {
    const source = readdirSync(viewerDir)
      .filter((name) => name.endsWith(".js"))
      .map(viewerSource)
      .join("\n");
    const parts = d3Parts(source);
    expect(parts).toContain("zoom");
    const code = await bundleD3(parts);
    const cut = vm.runInNewContext(`${code};d3`, {}) as Record<string, unknown>;
    expect(Object.keys(cut).sort()).toEqual(parts);
    // selections get `transition` and `interrupt` from a module nothing in the page names
    const { prototype } = cut.select === undefined ? {} : (cut.select as any)({}).constructor;
    expect(typeof prototype.transition).toBe("function");
    expect(typeof prototype.interrupt).toBe("function");
    expect(code.length).toBeLessThan(80_000);
    expect(code).toContain("Copyright 2010-2023 Mike Bostock");
    expect(Object.keys(d3).length).toBeGreaterThan(parts.length * 10);
  });
});
