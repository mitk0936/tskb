import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { readFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import vm from "node:vm";
import { afterEach, beforeEach, describe, expect, test } from "vitest";
import { om } from "../../../src/index.ts";
import { ExecutionTree } from "../../../src/core/ExecutionTree.ts";
import { unpackReport } from "../../support/read-report.ts";
import { viewerSource } from "../../support/viewer.ts";

/**
 * `report.html` carries its run, its code and its styles compressed. `load.js`, the one script it
 * carries as it is, unpacks them in the reader's browser.
 */
let root: string;
let previousRoot: string | undefined;

beforeEach(() => {
  previousRoot = process.env.OMKIT_ROOT;
  root = mkdtempSync(path.join(tmpdir(), "omkit-packing-"));
  process.env.OMKIT_ROOT = root;
});

afterEach(() => {
  ExecutionTree.reset();
  process.exitCode = 0;
  if (previousRoot === undefined) delete process.env.OMKIT_ROOT;
  else process.env.OMKIT_ROOT = previousRoot;
  rmSync(root, { recursive: true, force: true });
});

const SVG = `<svg xmlns="http://www.w3.org/2000/svg">${"<rect/>".repeat(50)}<text>né</text></svg>`;
const PNG = Buffer.from([137, 80, 78, 71, 13, 10, 26, 10, 1, 2, 3]);

async function pageOf(name: string): Promise<string> {
  await om(name).run(async (ctx) => {
    console.log("a line only the log holds: </script> <!-- “quoted” 日本");
    writeFileSync(path.join(ctx.artifactsFolder, "shot.png"), PNG);
    writeFileSync(path.join(ctx.artifactsFolder, "drawing.svg"), SVG);
  });
  return readFile(path.join(ExecutionTree.last!.folder.path(), "report.html"), "utf8");
}

/** Runs the page's own `load.js` over its parts, in a page of only those; what came of it. */
async function open(page: string, without: string[] = []) {
  const parts = [...page.matchAll(/<script type="text\/plain" ([^>]*)>([^<]*)<\/script>/g)].map(
    ([, attrs, textContent]) => ({
      id: /id="([^"]+)"/.exec(attrs!)![1]!,
      mime: /data-mime="([^"]+)"/.exec(attrs!)?.[1],
      packed: attrs!.includes("data-gz"),
      textContent: textContent!,
    })
  );
  const step = { textContent: "" };
  const added: { tag: string; textContent: string }[] = [];
  const window: Record<string, unknown> = {};
  const host = { append: (el: { tag: string; textContent: string }) => added.push(el) };
  const globals: Record<string, unknown> = { DecompressionStream, Response, Blob, atob, btoa };
  for (const name of without) delete globals[name];
  vm.runInNewContext(viewerSource("load.js"), {
    ...globals,
    Uint8Array,
    window,
    localStorage: { getItem: () => null },
    document: {
      documentElement: { dataset: {} },
      head: host,
      body: host,
      getElementById: (id: string) =>
        id === "loader-step" ? step : parts.find((p) => p.id === id),
      querySelectorAll: () => parts.filter((p) => p.mime && p.packed),
      createElement: (tag: string) => ({ tag, textContent: "" }),
    },
  });
  for (let i = 0; i < 200 && !step.textContent && !added.some((x) => x.tag === "script"); i++)
    await new Promise((r) => setTimeout(r, 10));
  return { window, added, parts, says: step.textContent };
}

describe("report.html, packed", () => {
  test("holds its run, code and styles compressed, at under half their size", async () => {
    const page = await pageOf("packing-size");
    const { html, payload } = unpackReport(page);
    expect(page).not.toContain("a line only the log holds");
    expect(page).not.toContain("d3js.org");
    expect(page).not.toContain(".flow-card");
    expect(page.length).toBeLessThan(html.length / 2);
    // what shows until it is unpacked is plain
    expect(page).toContain("<title>Run: packing-size</title>");
    expect(page.indexOf('id="loader"')).toBeLessThan(page.indexOf("<script"));
    expect(payload.entries.map((e: { message: string }) => e.message)).toContain(
      "a line only the log holds: </script> <!-- “quoted” 日本"
    );
  });

  test("keeps an image that is compressed already as it is, and packs an SVG", async () => {
    const page = await pageOf("packing-images");
    expect(page).toContain(`data-mime="image/png">${PNG.toString("base64")}</script>`);
    expect(page).toMatch(/data-mime="image\/svg\+xml" data-gz>/);
    expect(page).not.toContain(Buffer.from(SVG).toString("base64"));
    expect(unpackReport(page).html).toContain(SVG);
  });

  test("opens in a browser to the same run, its styles before its code", async () => {
    const page = await pageOf("packing-open");
    const { payload } = unpackReport(page);
    const { window, added, parts, says } = await open(page);
    expect(says).toBe("");
    expect(JSON.parse(JSON.stringify(window.omkitData))).toEqual(payload);
    expect(added.map((x) => x.tag)).toEqual(["style", "script"]);
    expect(added[0]!.textContent).toContain(".flow-card");
    // one script now: d3 first, then the page's own, each ending where the next begins
    expect(() => new vm.Script(added[1]!.textContent)).not.toThrow();
    // an SVG is back to what every other image is, base64
    const svg = parts.find((p) => p.mime === "image/svg+xml")!;
    expect(Buffer.from(svg.textContent, "base64").toString("utf8")).toBe(SVG);
  });

  test("says so in a browser too old to unpack it, instead of loading forever", async () => {
    const { says, added } = await open(await pageOf("packing-old"), ["DecompressionStream"]);
    expect(says).toMatch(/newer browser.*Chrome 80.*Safari 16\.4.*Firefox 113/);
    expect(added).toEqual([]);
  });

  test("says what went wrong when a part is damaged", async () => {
    const page = await pageOf("packing-damaged");
    const { says } = await open(page.replace(/(id="omkit-data" data-gz>.{200})[^<]*/, "$1"));
    expect(says).toMatch(/^Could not open this run: ./);
  });
});
