import { readFileSync } from "node:fs";
import path from "node:path";
import vm from "node:vm";

/** The report's page files, as they are in `src`. */
export const viewerDir = path.resolve(import.meta.dirname, "../../src/output/writers/report");
export const viewerSource = (name: string): string =>
  readFileSync(path.join(viewerDir, name), "utf8");

/** One function of `report.js`, run on its own with `scope` standing in for what it reaches. */
export function viewerFn(name: string, scope: Record<string, unknown>): any {
  const source = viewerSource("report.js");
  const from = source.indexOf(`    function ${name}(`);
  if (from < 0) throw new Error(`report.js has no function ${name}`);
  const fn = source.slice(from, source.indexOf("\n    }\n", from) + 6);
  return vm.runInNewContext(`(${fn.trim()})`, scope);
}

/** `text.js` with every character 7px wide, whatever its size. */
export function viewerText(): any {
  const window: any = {};
  const canvas = {
    getContext: () => ({ measureText: (s: string) => ({ width: s.length * 7 }) }),
  };
  vm.runInNewContext(viewerSource("text.js"), {
    window,
    document: { createElement: () => canvas, body: {} },
    getComputedStyle: () => ({ fontFamily: "sans" }),
  });
  return window.omkitText;
}
