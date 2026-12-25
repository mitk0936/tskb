import { readFileSync } from "node:fs";
import path from "node:path";
import vm from "node:vm";
import { describe, expect, test } from "vitest";

const dir = path.resolve(import.meta.dirname, "../../../src/output/writers/report");
const source = readFileSync(path.join(dir, "shapes.js"), "utf8");

interface Shapes {
  STYLE: { scale: number; round: number; react: number; leave: number };
  PATTERNS: string[];
  KEYS: string[];
  of(spec: object): { key: string; word: string; wide: number; tall: number };
  draw(key: string, p?: number, n?: number): string;
  packet(): string;
  defs: string;
}

/** The file as the report runs it, but with no page: it must not need one. */
const shapes: Shapes = vm.runInNewContext(`${source}; globalThis.omkitShapes`, {});

describe("the map's shapes", () => {
  test.each(shapes.KEYS)("%s draws at rest and all through its reaction", (key) => {
    for (const n of [0, 1, 2])
      for (const p of [0, 0.1, 0.25, 0.4, 0.5, 0.65, 0.85, 0.999, 1]) {
        const svg = shapes.draw(key, p, n);
        expect(svg).toMatch(/^<(ellipse|g|path)/);
        expect(svg).not.toMatch(/NaN|undefined|null|Infinity/);
        expect(svg.match(/<g\b/g)?.length ?? 0).toBe(svg.match(/<\/g>/g)?.length ?? 0);
      }
  });

  test.each(shapes.KEYS)("%s ends its reaction as it began", (key) => {
    expect(shapes.draw(key, 1)).toBe(shapes.draw(key, 0));
  });

  test("every pattern reacts: it looks different once something arrives", () => {
    for (const key of shapes.PATTERNS)
      expect(shapes.draw(key, 0.3), key).not.toBe(shapes.draw(key, 0));
  });

  test("the look is in report.css alone: no colour is written in the shapes", () => {
    expect(source).not.toMatch(/#[0-9a-f]{3,8}\b(?!-)|\b(rgb|hsl|oklch|color-mix)a?\(/i);
    expect(source).not.toMatch(/(fill|stroke|stop-color)[:=]\s*["'`]?(?!url|none)[a-z#]/i);
  });

  test("each class a shape uses has a rule in the map shapes block of report.css", () => {
    const css = readFileSync(path.join(dir, "report.css"), "utf8");
    const all = [
      ...shapes.KEYS.flatMap((k) => [0, 0.3, 0.6].map((p) => shapes.draw(k, p))),
      shapes.defs,
    ];
    const used = new Set(
      all.flatMap((svg) => [...svg.matchAll(/class="([^"]+)"/g)].flatMap((m) => m[1]!.split(" ")))
    );
    for (const cls of used) expect(css, cls).toMatch(new RegExp(`\\.${cls}[\\s,.{]`));
  });

  test("a landmark is drawn by its pattern, else by what it is", () => {
    const code = (symbolKind: string, pattern?: string) =>
      shapes.of({ kind: "code", code: { symbolKind }, ...(pattern ? { pattern } : {}) });
    expect(code("method", "queue")).toMatchObject({ key: "queue", word: "Queue" });
    expect(code("method")).toMatchObject({ key: "code:method", word: "Method" });
    expect(code("method", "plain").key).toBe("code:method");
    // a report whose map names no pattern looks as it did
    // …as big as the style says: labels and arrows go by these
    const { scale } = shapes.STYLE;
    expect(code("function")).toMatchObject({ wide: 29 * scale, tall: 74.5 * scale });
    expect(code("class")).toMatchObject({ wide: 34 * scale, tall: 97 * scale });
    for (const kind of ["interface", "type", "enum"]) expect(code(kind).key).toBe(`code:${kind}`);
    expect(shapes.of({ kind: "code" }).key).toBe("code"); // code that was not found
    expect(code("namespace").key).toBe("code");
  });

  test("a concept is drawn by its type; one of its own is a gem", () => {
    const concept = (kind: string) => shapes.of({ kind });
    expect(concept("storage").word).toBe("Database");
    expect(concept("actor").key).toBe("actor");
    expect(concept("ui").word).toBe("Screen");
    expect(concept("external").word).toBe("Outside system");
    expect(concept("event").key).toBe("concept");
    expect(concept("constructor").key).toBe("concept"); // not a name every object has
    expect(shapes.of({ kind: "storage", pattern: "queue" }).key).toBe("queue");
  });
});
