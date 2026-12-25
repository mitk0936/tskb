import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { readFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import vm from "node:vm";
import { afterEach, beforeEach, describe, expect, test } from "vitest";
import { z } from "zod";
import { action, om, intent } from "../../../src/index.ts";
import { Boundary, Code, Concept, Map } from "../../../src/maps/index.ts";
import { ExecutionTree } from "../../../src/core/ExecutionTree.ts";

// A 1×1 transparent PNG — enough bytes to prove an image travels into the page as base64.
const PNG = Buffer.from(
  "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNkYAAAAAYAAjCB0C8AAAAASUVORK5CYII=",
  "base64"
);

/** Shows a map node's code in the report — declared here, so its declaration is this file. */
function shipOrder(): void {}

let root: string;
let previousRoot: string | undefined;

beforeEach(() => {
  previousRoot = process.env.OMKIT_ROOT;
  root = mkdtempSync(path.join(tmpdir(), "omkit-report-"));
  process.env.OMKIT_ROOT = root;
});

afterEach(() => {
  ExecutionTree.reset();
  process.exitCode = 0;
  if (previousRoot === undefined) delete process.env.OMKIT_ROOT;
  else process.env.OMKIT_ROOT = previousRoot;
  rmSync(root, { recursive: true, force: true });
});

interface NodeMeta {
  description?: { summary: string };
  mcp?: { mode: string };
  inputSchema?: unknown;
  calledAt?: string;
}

interface Payload {
  name: string;
  run: {
    ok: boolean;
    root: { children: { name: string; definedAt?: string; calledAt?: string }[] };
    map?: { nodes: { label: string; definedAt?: string; code?: { site: string } }[] };
  };
  entries: { level: string; message: string }[];
  snapshots: { name: string; value: unknown }[];
  sources: Record<string, string>;
  modules: Record<string, { text: string; lang: string }>;
  code: Record<string, { module: string; from: number; to: number }>;
  files: { name: string; curated: boolean; asset?: string; mime: string }[];
}

async function readReport(): Promise<{ html: string; payload: Payload }> {
  const html = await readFile(path.join(ExecutionTree.last!.folder.path(), "report.html"), "utf8");
  const match = /<script id="omkit-data" type="application\/json">([\s\S]*?)<\/script>/.exec(html);
  expect(match).not.toBeNull();
  return { html, payload: JSON.parse(match![1]!) as Payload };
}

describe("report.html", () => {
  test("every run writes one, carrying the run view and its timeline", async () => {
    await om("report-basic").run(async (ctx) => {
      await intent("child", async (c) => {
        c.assert(true, "it holds");
        console.log("hello from child");
      });
      await ctx.snapshot("state", { answer: 42 });
    });

    const { html, payload } = await readReport();
    expect(payload.name).toBe("report-basic");
    expect(payload.run.ok).toBe(true);
    expect(payload.run.root.children.map((c) => c.name)).toEqual(["child"]);
    // an intent is defined where it is written — this file — not inside omkit's intent()
    const child = payload.run.root.children[0]!;
    expect(child.definedAt).toMatch(/report-output\.test\.ts:\d+$/);
    expect(child.calledAt).toBe(child.definedAt);
    expect(child).toMatchObject({ kind: "intent" });
    expect(payload.entries.some((e) => e.message === "hello from child")).toBe(true);
    expect(payload.snapshots).toEqual([
      expect.objectContaining({ name: "state", value: { answer: 42 } }),
    ]);
    // each definition site maps to a copyable file path: forward slashes, no line number
    const sources = Object.values(payload.sources);
    expect(sources.some((src) => src.endsWith("tests/unit/output/report-output.test.ts"))).toBe(
      true
    );
    for (const src of sources) expect(src).not.toMatch(/\\|:\d+$/);
    // …and to its whole module, with the extent of the om(...).run(...) statement in it, not a guess
    const code = Object.values(payload.code);
    expect(
      code.some((c) => {
        const mod = payload.modules[c.module];
        if (!mod || !mod.text.includes('describe("report.html"')) return false;
        const stmt = mod.text
          .split("\n")
          .slice(c.from - 1, c.to)
          .join("\n");
        return stmt.includes('om("report-basic").run(') && stmt.includes("hello from child");
      })
    ).toBe(true);
    // the loader is in the markup before any script, and d3 + the viewer are inlined
    expect(html.indexOf('id="loader"')).toBeLessThan(html.indexOf("<script"));
    expect(html).toContain("d3js.org");
    expect(html).toContain("omkit run report");
  });

  test("images are embedded as base64 blocks, curated or not", async () => {
    await om("report-images").run(async (ctx) => {
      const shot = path.join(ctx.artifactsFolder, "shot.png");
      writeFileSync(shot, PNG);
      ctx.artifact("shot", shot, { description: "a screenshot" });
      writeFileSync(path.join(ctx.artifactsFolder, "stray.png"), PNG);
    });

    const { html, payload } = await readReport();
    const shot = payload.files.find((f) => f.name === "shot")!;
    const stray = payload.files.find((f) => f.name === "stray.png")!;
    expect(shot).toMatchObject({ curated: true, mime: "image/png" });
    expect(stray).toMatchObject({ curated: false, mime: "image/png" });
    expect(html).toContain(
      `id="${shot.asset}" data-mime="image/png">${PNG.toString("base64")}</script>`
    );
    expect(html).toContain(`id="${stray.asset}"`);
  });

  test("each node carries its definition's description, MCP exposure, and args schema", async () => {
    const waitPage = action("wait-page")
      .describe({ summary: "Wait for the page." })
      .mcp({ mode: "long-lived" })
      .args(z.object({ title: z.string(), timeoutMs: z.number().default(10) }))
      .run(async () => undefined);
    const plain = action("plain").run(async () => undefined);

    await om("report-meta")
      .describe({ summary: "The whole run." })
      .run(async () => {
        await waitPage({ title: "x", timeoutMs: 1 }).result;
        await plain().result;
      });

    const parsed = JSON.parse(
      await readFile(path.join(ExecutionTree.last!.folder.path(), "result.json"), "utf8")
    ) as { root: NodeMeta & { children: (NodeMeta & { name: string })[] } };
    expect(parsed.root.description).toEqual({ summary: "The whole run." });
    const [described, bare] = parsed.root.children;
    expect(described).toMatchObject({
      name: "wait-page",
      // every launch records the line that called it, even when the definition is elsewhere
      calledAt: expect.stringMatching(/report-output\.test\.ts:\d+$/),
      description: { summary: "Wait for the page." },
      mcp: { mode: "long-lived" },
      inputSchema: { type: "object", properties: { title: { type: "string" } } },
    });
    expect(bare!.description).toBeUndefined();
    expect(bare!.mcp).toBeUndefined();
    expect(bare!.inputSchema).toBeUndefined();
    // a defined action is not marked; only inline intent(...) nodes are
    expect(described).not.toHaveProperty("kind");
  });

  test("a description's further props are recorded alongside its summary", async () => {
    await om("report-props")
      .describe({ summary: "s", owner: "platform", needs: ["docker", "node"], retries: 3 })
      .run(async () => {});

    const parsed = JSON.parse(
      await readFile(path.join(ExecutionTree.last!.folder.path(), "result.json"), "utf8")
    ) as { root: { description?: Record<string, unknown> } };
    expect(parsed.root.description).toEqual({
      summary: "s",
      owner: "platform",
      needs: ["docker", "node"],
      retries: 3,
    });
  });

  test("the viewer script parses — the page is dead on a syntax error, which nothing else sees", async () => {
    // The viewer is pasted into the page as-is with no build step, so a syntax error (a name
    // declared twice in its one scope, say) blanks the whole report while every run still passes.
    const source = await readFile(
      path.resolve(import.meta.dirname, "../../../src/output/writers/report/report.js"),
      "utf8"
    );
    expect(() => new vm.Script(source, { filename: "report.js" })).not.toThrow();
  });

  test("each node records what it returned, or a note when JSON cannot carry it", async () => {
    await om("report-values").run(async () => {
      await intent("object", async () => ({ files: 42, warnings: [{ code: "TS6133" }] }));
      await intent("handle", async () => () => "not json");
      await intent("nothing", async () => undefined);
      // awaited through the event gate rather than `.result` — the value is recorded the same
      await action("gated")
        .run(async () => ({ via: "once" }))()
        .once("done");
    });

    const parsed = JSON.parse(
      await readFile(path.join(ExecutionTree.last!.folder.path(), "result.json"), "utf8")
    ) as { root: { children: { name: string; value?: unknown; valueNote?: string }[] } };
    const [object, handle, nothing, gated] = parsed.root.children;
    expect(gated!.value).toEqual({ via: "once" });
    expect(object!.value).toEqual({ files: 42, warnings: [{ code: "TS6133" }] });
    expect(handle!.value).toBeUndefined();
    expect(handle!.valueNote).toBe("function (not JSON)");
    expect(nothing).not.toHaveProperty("value");
    expect(nothing).not.toHaveProperty("valueNote");
  });

  test("run data cannot close the data block early", async () => {
    await om("report-inert").run(async () => {
      console.log("</script><script>alert(1)</script>");
    });

    const { payload } = await readReport();
    expect(payload.entries.some((e) => e.message === "</script><script>alert(1)</script>")).toBe(
      true
    );
  });

  test("a Code<T> landmark's code popover has its declaration and its Code(...) call", async () => {
    const Shop = Map(Boundary("api"), Boundary("warehouse"));
    const api = Shop.at("api", { ship: Code<typeof shipOrder>("Ship order") });
    const warehouse = Shop.at("warehouse", { dock: Concept("Loading dock", { type: "storage" }) });
    const Shipping = Shop.trajectory("Shipping").path("ships", (p) =>
      p.from(api.ship).to(warehouse.dock, "PUT /docks")
    );
    await om("report-map-code").run(async (ctx) => {
      Shipping.proof("ships", [ctx.assert(true, "shipped")]);
    });

    const { payload } = await readReport();
    const ship = payload.run.map!.nodes.find((n) => n.label === "Ship order")!;
    expect(ship.code!.site).toMatch(/report-output\.test\.ts:\d+$/);
    expect(payload.code[ship.code!.site]).toBeDefined();
    expect(payload.sources[ship.code!.site]).toMatch(/report-output\.test\.ts$/);
    // the Code(...) call is shown too
    expect(payload.code[ship.definedAt!]).toBeDefined();
  });

  test("the payload carries every trajectory and path, and proofs as nodes", async () => {
    const Shop = Map(Boundary("api"));
    const api = Shop.at("api", {
      ship: Code<typeof shipOrder>("Ship order"),
      dock: Concept("Loading dock", { type: "storage" }),
    });
    const Shipping = Shop.trajectory("Shipping", { desc: "An order leaves the warehouse" })
      .path("ships", (p) => p.from(api.ship).to(api.dock))
      .path("is held", (p) => p.from(api.ship).to(api.dock, "409"));
    await om("report-map-paths")
      .trajectories(Shipping)
      .run(async (ctx) => {
        Shipping.proof("ships", [ctx.assert(true, "shipped")]);
      });

    const { payload } = await readReport();
    const run = payload.run as unknown as {
      trajectories: { name: string; desc?: string; paths: { name: string }[] }[];
      proofs: { path: string }[];
      root: { children: { kind?: string; name: string }[] };
    };
    expect(run.trajectories).toEqual([
      expect.objectContaining({
        name: "Shipping",
        desc: "An order leaves the warehouse",
        paths: [
          expect.objectContaining({ name: "ships" }),
          expect.objectContaining({ name: "is held" }),
        ],
      }),
    ]);
    expect(run.proofs.map((p) => p.path)).toEqual(["ships"]);
    expect(run.root.children.find((c) => c.kind === "proof")!.name).toBe("Shipping · ships");
  });

  test("the viewer draws trajectories by path and knows proof nodes", async () => {
    const source = await readFile(
      path.resolve(import.meta.dirname, "../../../src/output/writers/report/report.js"),
      "utf8"
    );
    expect(source).toMatch(/model\.run\.trajectories/);
    expect(source).not.toMatch(/verb/);
    expect(source).toMatch(/"unproven"/);
    expect(source).toMatch(/kind === "proof"/);
    const css = await readFile(
      path.resolve(import.meta.dirname, "../../../src/output/writers/report/report.css"),
      "utf8"
    );
    expect(css).not.toMatch(/\.verb-/);
  });

  test("a proof node jumps to its path on the map, and map clicks never change which paths show", async () => {
    const source = await readFile(
      path.resolve(import.meta.dirname, "../../../src/output/writers/report/report.js"),
      "utf8"
    );
    // the proof's details carry a jump to `<trajectory> · <path>` on the Map tab
    expect(source).toMatch(/data-map-path=/);
    expect(source).toMatch(/function showPathOnMap\(name\)/);
    // only the list (a path's row, All paths) sets which paths are drawn:
    // a click on the map's floor, a node or a step leaves `trajFocus` alone
    const mapClicks = source.slice(
      source.indexOf("function renderMap()"),
      source.indexOf("function applyMapFocus(")
    );
    expect(mapClicks).not.toMatch(/trajFocus = null/);
    expect(mapClicks).not.toMatch(/focusTrajectory\(/);
  });

  /** One function of the viewer, run on its own with `scope` standing in for what it reaches. */
  async function viewerFn(name: string, scope: Record<string, unknown>) {
    const source = await readFile(
      path.resolve(import.meta.dirname, "../../../src/output/writers/report/report.js"),
      "utf8"
    );
    const from = source.indexOf(`    function ${name}(`);
    expect(from).toBeGreaterThan(0);
    const fn = source.slice(from, source.indexOf("\n    }\n", from) + 6);
    return vm.runInNewContext(`(${fn.trim()})`, scope);
  }
  const siteOf = (s: string) => ({ file: s.split(":")[0], line: Number(s.split(":")[1]) });

  describe("a step that ran no steps, though its action has some", () => {
    /** Steps of one run, as the viewer models them; one action's unless a test says otherwise. */
    const step = (over: Record<string, unknown> = {}) => ({
      v: { definedAt: "check.ts:8" },
      depth: 2,
      status: "ok",
      duration: 0,
      children: [] as unknown[],
      marks: [] as unknown[],
      entries: [] as unknown[],
      ...over,
    });
    const worked = () => step({ duration: 9013, children: [step({ v: { kind: "intent" } })] });
    const idle = async (...nodes: ReturnType<typeof step>[]) => {
      const source = await readFile(
        path.resolve(import.meta.dirname, "../../../src/output/writers/report/report.js"),
        "utf8"
      );
      const from = source.indexOf("  function markIdle(");
      expect(from).toBeGreaterThan(0);
      const fn = source.slice(from, source.indexOf("\n  }\n", from) + 4);
      vm.runInNewContext(`(${fn.trim()})`, { IDLE_MS: 5, isPoll: (v: any) => !!v.poll })(nodes);
      return nodes.map((n: any) => n.idle);
    };

    test("is told apart from one that ran them, with the last thing it printed as the reason", async () => {
      const said = (message: string) => ({ kind: "info", e: { message } });
      const skipped = step({
        entries: [said("checking"), said("not selected")],
      });
      expect(await idle(worked(), skipped, step())).toEqual([
        undefined,
        { why: "not selected" },
        { why: "" },
      ]);
    });

    test("a cached task is one too, however long it took to find that nothing changed", async () => {
      const cached = step({ duration: 900, v: { definedAt: "build.ts:3", cached: true } });
      expect(await idle(cached)).toEqual([{ why: "" }]);
    });

    test("is not claimed when no call of the action ran any: a short action may have none", async () => {
      expect(await idle(step(), step())).toEqual([undefined, undefined]);
    });

    test("is not claimed for a step that took time, left a record, failed, or only polls", async () => {
      const others = [
        step({ duration: 9000 }),
        step({ marks: [{ kind: "snapshot" }] }),
        step({ status: "failed" }),
        step({ status: "cancelled" }),
        step({ v: { definedAt: "check.ts:8", poll: true } }),
        step({ v: { definedAt: "check.ts:8", kind: "intent" } }),
      ];
      expect(await idle(worked(), ...others)).toEqual(Array(others.length + 1).fill(undefined));
    });
  });

  describe("the call a step is titled by", () => {
    /**
     * How a step launched from `line` reads, its action bound to `binding` where it is defined:
     * by `def`, a variable holding the action itself unless a test says otherwise.
     */
    const callOn = async (line: string, v: { binding?: string; kind?: string; def?: string }) => {
      const def = v.def ?? `export const ${v.binding} = action("x")\n  .run(async () => {});`;
      const codeOf = (site: string) =>
        site === "def.ts:1"
          ? { text: def, start: 1, from: 1, to: def.split("\n").length }
          : { text: line, start: 1 };
      const callExpr = await viewerFn("callExpr", {
        codeOf,
        holdsAction: await viewerFn("holdsAction", { codeOf }),
        isLib: () => false,
        isIntent: (x: { kind?: string }) => x.kind === "intent",
        model: { data: { code: { "def.ts:1": { binding: v.binding } } } },
      });
      return { ...callExpr({ v: { calledAt: "call.ts:1", definedAt: "def.ts:1", kind: v.kind } }) };
    };

    test("is the action's own name when a wrapper's callback starts it through a parameter", async () => {
      expect(
        await callOn("return named(task.actionName, (args) => task(args));", {
          binding: "buildDocs",
        })
      ).toEqual({ callee: "buildDocs", bind: "" });
    });

    test("is the action's call, not the call around it", async () => {
      expect(await callOn("const r = await timed(() => build(1));", { binding: "build" })).toEqual({
        callee: "build",
        bind: "",
      });
      expect(await callOn('await intent("x", () => build(1));', { binding: "build" })).toEqual({
        callee: "build",
        bind: "",
      });
    });

    test("is intent for an intent, whatever its callback calls or function it is in", async () => {
      expect(
        await callOn('const x = await intent("Wait", () => delay(5));', {
          kind: "intent",
          binding: "prepare",
        })
      ).toEqual({ callee: "intent", bind: "x" });
    });

    test("is the action's own name when the code calls it by another, as a parameter does", async () => {
      expect(await callOn("task({ dir })", { binding: "buildDocs" })).toEqual({
        callee: "buildDocs",
        bind: "",
      });
      expect(
        await callOn("const built = await task({ dir }).result;", {
          binding: "buildDocs",
        })
      ).toEqual({ callee: "buildDocs", bind: "built" });
    });

    test("is the action's own name whatever characters that name has", async () => {
      for (const binding of ["$build", "build$", "$", "_build", "строеж"]) {
        expect(await callOn("task({ dir })", { binding })).toEqual({ callee: binding, bind: "" });
      }
      // the name whole, not the end of a longer one
      const def = 'const my$build = action("x");';
      expect(await callOn("task({ dir })", { binding: "$build", def })).toEqual({
        callee: "task",
        bind: "",
      });
    });

    test("stays as written for an action a function made: that function is not what was called", async () => {
      const def = "function makeTask(id: string) {\n  return action(id).run(async () => {});\n}";
      expect(await callOn("await first();", { binding: "makeTask", def })).toEqual({
        callee: "first",
        bind: "",
      });
      expect(await callOn("named(id, () => first());", { binding: "makeTask", def })).toEqual({
        callee: "named",
        bind: "",
      });
    });

    test("keeps what the call is assigned to, whatever its arguments call", async () => {
      expect(
        await callOn('const w = watchExit({ exited: app.once("done") });', { binding: "watchExit" })
      ).toEqual({ callee: "watchExit", bind: "w" });
      expect(await callOn("const w = steps.watchExit(opts());", { binding: "watchExit" })).toEqual({
        callee: "steps.watchExit",
        bind: "w",
      });
    });
  });

  test("the flow marks where a step ended only when later ones started meanwhile", async () => {
    const flowEnds = await viewerFn("flowEnds", {});
    const step = (start: number, end: number) => ({ start, end });
    expect(flowEnds([step(0, 10), step(10, 20), step(20, 30)]).size).toBe(0);
    // 1 outlives everything, 2 outlives 3 but is over before 4 starts
    const ends = flowEnds([step(0, 100), step(10, 50), step(20, 30), step(60, 90)]);
    const shown = [...ends].map(([after, list]: any) => [after, list.map((e: any) => e.no)]);
    expect(shown.sort()).toEqual([
      [2, [2]],
      [3, [1]],
    ]);
  });

  const flowWide = new Set<string>();

  test("the flow cuts a parent's code at its calls, once each, and repeats a looped call alone", async () => {
    const lines = ["run(() => {", "  a();", "  x;", "  y;", "  b();", "  z;", "});"];
    const steps = [2, 5, 5].map((line, i) => ({
      k: { id: `s${i}` },
      no: i + 1,
      line,
      from: line,
      to: line,
    }));
    const cutCode = await viewerFn("cutCode", {
      flowSource: () => ({
        site: "om.ts:1",
        code: { text: lines.join("\n"), start: 1 },
        body: { from: 1, to: 7 },
        steps,
      }),
      flowUses: () => new globalThis.Map(),
      innerCalls: () => new globalThis.Map(),
      siteOf,
      highlight: (text: string) => text.split("\n"),
      flowWide,
    });
    const { cuts, tail } = cutCode({ id: "main" });
    const shown = (rows: any[]) => rows.map((r) => r.ln);
    expect(shown(cuts.get("s0").rows)).toEqual([1, 2]);
    expect(shown(cuts.get("s1").rows)).toEqual([3, 4, 5]);
    expect(cuts.get("s2").again).toBe(true);
    expect(shown(cuts.get("s2").rows)).toEqual([5]);
    expect(shown(tail)).toEqual([6, 7]);
    // `at` is the row that sits level with the stop
    for (const c of cuts.values()) expect(c.rows[c.at].call).toBe(true);
  });

  test("a code column is as wide as its longest line, within bounds", async () => {
    const scope = { FLOW: { CODE: [300, 760] }, codeChar: 7 };
    const codeWidth = await viewerFn("codeWidth", scope);
    const code = (...lens: number[]) => ({
      cuts: new globalThis.Map([["s", { rows: [{ len: lens[0] }] }]]),
      tail: [...lens.slice(1).map((len) => ({ len })), { gap: 3 }],
    });
    expect(codeWidth(code(10, 5))).toBe(300);
    expect(codeWidth(code(20, 80))).toBe(80 * 7 + 50);
    expect(codeWidth(code(400))).toBe(760);
  });

  test("a long run of code folds to its ends, keeps lines that feed a step, and opens on a click", async () => {
    const lines = ["a();", ...Array.from({ length: 20 }, (_, i) => `l${i + 2};`)];
    const cutCode = await viewerFn("cutCode", {
      flowSource: () => ({
        site: "om.ts:1",
        code: { text: lines.join("\n"), start: 1 },
        body: { from: 1, to: 21 },
        steps: [{ k: { id: "a" }, no: 1, line: 1, from: 1, to: 1 }],
      }),
      flowUses: () => new globalThis.Map([[12, [{ to: {} }]]]),
      innerCalls: () => new globalThis.Map(),
      siteOf,
      highlight: (text: string) => text.split("\n"),
      flowWide,
    });
    const shown = (rows: any[]) => rows.map((r) => r.ln ?? `+${r.gap}`);
    const { tail } = cutCode({ id: "main" });
    expect(shown(tail)).toEqual([2, 3, 4, "+7", 12, "+8", 21]);
    expect(tail.find((r: any) => r.ln === 12).uses).toBeDefined();
    flowWide.add(tail[3].key);
    expect(shown(cutCode({ id: "main" }).tail)).toEqual(
      Array.from({ length: 20 }, (_, i) => i + 2)
    );
    flowWide.clear();
  });

  test("the flow finds where code comes back to a step: recorded links, and .result/.ref reads", async () => {
    const lines = [
      "run(async () => {",
      "  const web = build();",
      "  const out = await pack().result;",
      "  // web.result in a comment",
      "  out.result;",
      "  shop.seed();",
      "  await web.result;",
      "  other.web.result;",
      "});",
    ];
    const [web, pack] = ["web", "pack"].map((id) => ({ id }));
    const main = { id: "main" };
    const flowUses = await viewerFn("flowUses", {
      flowSource: () => ({
        site: "om.ts:1",
        code: { text: lines.join("\n"), start: 1 },
        body: { from: 1, to: 9 },
        steps: [
          { k: web, line: 2 },
          { k: pack, line: 3 },
        ],
      }),
      siteOf,
      isLib: () => false,
      callOf: (n: any) => ({ bind: n === web ? "web" : "out" }),
      model: {
        links: [
          { from: main, to: web, site: "om.ts:6" },
          { from: main, to: web, site: "elsewhere.ts:8" },
          { from: pack, to: web, site: "om.ts:5" },
        ],
      },
      linkTip: () => "",
      displayName: (n: any) => n.id,
      esc: (s: string) => s,
    });
    const uses = [...flowUses(main)].map(([line, list]: any) => [
      line,
      list.map((u: any) => u.to.id),
    ]);
    expect(uses.sort()).toEqual([
      [6, ["web"]],
      [7, ["web"]],
    ]);
  });

  describe("the flow's steps", () => {
    const node = (id: string, start: number, seq: number, children: any[] = [], v = {}): any => ({
      id,
      v: { path: id, ...v },
      start,
      depth: 1,
      branch: 0,
      children,
      entries: [{ e: { sequence: seq } }],
    });
    /** `main`'s steps as ids, an act spelled by its op and rows. */
    const stepsOf = async (kids: any[], v: { links?: any[]; events?: any[] }) => {
      const source = await readFile(
        path.resolve(import.meta.dirname, "../../../src/output/writers/report/report.js"),
        "utf8"
      );
      const from = source.indexOf("  function collectActs(");
      const fn = source.slice(from, source.indexOf("\n  }\n", from) + 4);
      const collectActs = vm.runInNewContext(`(${fn.trim()})`, { actLabel: () => "" });
      const main = node("main", 0, 1, kids, v);
      const { stepsBy } = collectActs([main, ...kids], [], [], 0);
      return stepsBy
        .get("main")
        .map((s: any) =>
          s.act ? `${s.act.op}:${s.act.rows.map((r: any) => `${r.key}x${r.count}`)}` : s.id
        );
    };
    const ref = (key: string, at: number, sequence: number, more = {}) => ({
      op: "ref",
      node: "page",
      key,
      startedAt: at,
      endedAt: at,
      duration: 0,
      sequence,
      ...more,
    });

    test("calls in a row on one ref are one step; a launch between them makes two", async () => {
      const kids = [node("page", 1, 2), node("pay", 30, 10)];
      expect(
        await stepsOf(kids, {
          links: [ref("goto", 10, 5), ref("fill", 20, 6, { count: 3 }), ref("title", 40, 12)],
        })
      ).toEqual(["page", "ref:gotox1,fillx3", "pay", "ref:titlex1"]);
    });

    test("in the same millisecond, the log's order decides", async () => {
      const kids = [node("page", 1, 2), node("pay", 10, 8)];
      expect(await stepsOf(kids, { links: [ref("goto", 10, 5), ref("title", 10, 12)] })).toEqual([
        "page",
        "ref:gotox1",
        "pay",
        "ref:titlex1",
      ]);
    });

    test("nothing is done to an action before it starts, and waits stay apart", async () => {
      const once = (key: string, sequence: number) => ref(key, 1, sequence, { op: "once" });
      expect(
        await stepsOf([node("page", 2, 2)], { links: [once("ready", 5), once("open", 6)] })
      ).toEqual(["page", "once:readyx1", "once:openx1"]);
    });

    test("events emitted in a row are one step", async () => {
      const ev = (key: string, at: number, sequence: number, count = 1) => ({
        key,
        startedAt: at,
        endedAt: at,
        sequence,
        count,
      });
      expect(await stepsOf([], { events: [ev("up", 1, 2), ev("hit", 2, 3, 40)] })).toEqual([
        "emit:upx1,hitx40",
      ]);
    });
  });

  test("the map spreads nodes out, and hovering a step dims every node but its two ends", async () => {
    const dir = path.resolve(import.meta.dirname, "../../../src/output/writers/report");
    const source = await readFile(path.join(dir, "report.js"), "utf8");
    expect(source).toMatch(/const STEP = 6\.6;/);
    // picking a path zooms the map in on it
    expect(source).toMatch(/function fitPath\(name\)/);
    // each step is its own hover target, and marks its ends while the rest of the map fades
    expect(source).toMatch(/class", "map-hop"/);
    expect(source).toMatch(/classed\("hop-hover", true\)/);
    expect(source).toMatch(/classed\("hop-end"/);
    const css = await readFile(path.join(dir, "report.css"), "utf8");
    expect(css).toMatch(/\.hop-hover \.map-node:not\(\.hop-end\)/);
    // …and every other step fades too, so only the hovered step and its two ends stand out
    expect(css).toMatch(/\.hop-hover \.map-hop:not\(\.on\)/);
    // the step's label is part of its hover target, like its number
    const elabel = css.slice(
      css.indexOf(".map-elabel {"),
      css.indexOf("}", css.indexOf(".map-elabel {"))
    );
    expect(elabel).not.toMatch(/pointer-events: none/);
  });

  test("paths are picked one at a time at the right, and the picked one's steps light the map from below", async () => {
    const dir = path.resolve(import.meta.dirname, "../../../src/output/writers/report");
    const source = await readFile(path.join(dir, "report.js"), "utf8");
    // the right panel lists the paths, the bottom one shows the one picked; no boundary legend
    expect(source).toMatch(/if \(state\.view === "map"\) return renderPathList\(/);
    expect(source).toMatch(/if \(state\.view === "map"\) return renderPath\(/);
    expect(source).not.toMatch(/map-legend/);
    // a step's arrow and its row go through the same highlight, which says what both ends are
    expect(source.match(/lightStep\(t, /g)?.length).toBeGreaterThanOrEqual(3);
    expect(source).toMatch(/card\(edge\.from, "From"\) \+ card\(edge\.to, "To"\)/);
  });

  test("paths this run didn't prove are listed last and drawn grey, beneath the proven ones", async () => {
    const dir = path.resolve(import.meta.dirname, "../../../src/output/writers/report");
    const source = await readFile(path.join(dir, "report.js"), "utf8");
    expect(source).toMatch(/status === "unproven"\s*\? "--text-3"/);
    expect(source).toMatch(/\$\{ran\.map\(row\)\.join\(""\)\}\$\{rest\}/);
    expect(source).toMatch(/for \(const t of \[\.\.\.unproven, \.\.\.ran\]\) drawTrajectory/);
    const css = await readFile(path.join(dir, "report.css"), "utf8");
    expect(css).toMatch(/\.map-traj\.unproven/);
  });

  test("the Story tells only the paths this run checked, and calls none it didn't check proved", async () => {
    const dir = path.resolve(import.meta.dirname, "../../../src/output/writers/report");
    const source = await readFile(path.join(dir, "story.js"), "utf8");
    // a path without a proof in this run never becomes one of its scenarios
    expect(source).toMatch(/if \(!proofs\.length\) continue;[\s\S]*scen\.push\(/);
    expect(source).not.toMatch(/unchecked|Not proven|Nothing in this run checked/);
    // one of them may have failed, so together they are "checked", not "proved"
    expect(source).toMatch(/plural\(scen\.length, "path"\)\} it checked/);
  });

  test("a warning is told in the Errors tab, and a cached task as skipped, not finished", async () => {
    const dir = path.resolve(import.meta.dirname, "../../../src/output/writers/report");
    const source = await readFile(path.join(dir, "report.js"), "utf8");
    // with nothing failed, the tab still shows it
    expect(source).toMatch(/if \(!model\.errors\.length && !warnings\.length\)/);
    expect(source).toMatch(/id="go-warnings"/);
    // the Story and the Map have no Errors tab under them: its links lead to one that has
    expect(source).toMatch(
      /state\.view === "map" \|\| state\.view === "story"\) setView\("timeline"\)/
    );
    const story = await readFile(path.join(dir, "story.js"), "utf8");
    expect(story).toMatch(/n\.v\.cached\s*\? "Skipped, nothing changed"/);
  });

  test("a class's members stand together on its base, whether or not it is on the map itself", async () => {
    const blocks: (
      nodes: object[]
    ) => { name?: string; pattern?: string; nodes: { id: string }[] }[] = await viewerFn(
      "classBlocks",
      { OWNER_KINDS: new Set(["class", "interface"]) }
    );
    const node = (id: string, line: number, code: object, pattern?: string) => ({
      id,
      ...(pattern ? { pattern } : {}),
      code: { line, symbol: id, symbolKind: "method", ...code },
    });
    const facade = { container: "OrderFacade", containerPattern: "facade" };
    const shown = (nodes: object[]) =>
      JSON.parse(
        JSON.stringify(blocks(nodes).map((b) => ({ ...b, nodes: b.nodes.map((n) => n.id) })))
      );
    const place = node("place", 5, facade);
    const cancel = node("cancel", 9, facade);
    const helper = node("helper", 2, { symbolKind: "function" });
    const lone = node("lone", 7, { container: "Other" });
    expect(shown([cancel, lone, helper, place])).toEqual([
      { name: "OrderFacade", pattern: "facade", nodes: ["place", "cancel"] },
      { nodes: ["helper", "lone"] }, // one member alone gets no base
    ]);
    // the class first when it is on the map too, and what it says it is before what its name says
    const owner = node("OrderFacade", 20, { symbolKind: "class" }, "proxy");
    expect(shown([place, owner])).toEqual([
      { name: "OrderFacade", pattern: "proxy", nodes: ["OrderFacade", "place"] },
    ]);
    expect(shown([helper])).toEqual([{ nodes: ["helper"] }]);
  });

  test("a lit step keeps the signs of the folders and modules its ends live in", async () => {
    const instKey = (end: { id: string; boundary?: string }) => `${end.id}@${end.boundary ?? ""}`;
    const holdsAny = await viewerFn("holdsAny", { instKey });
    const plate = { group: { name: "api" }, specs: [{ id: "a" }, { id: "b" }] };
    expect(holdsAny(plate, new Set(["b@api"]))).toBe(true);
    expect(holdsAny(plate, new Set(["b@worker", "c@api"]))).toBe(false); // its copy elsewhere
    expect(holdsAny({ ...plate, group: { name: "" } }, new Set(["a@"]))).toBe(true);

    const dir = path.resolve(import.meta.dirname, "../../../src/output/writers/report");
    const source = await readFile(path.join(dir, "report.js"), "utf8");
    const css = await readFile(path.join(dir, "report.css"), "utf8");
    expect(css).toMatch(/\.hop-hover \.map-sign:not\(\.hop-sign\)/);
    // they get their place on the map before any other sign
    expect(source).toMatch(/b\.here - a\.here \|\|\s*b\.lit - a\.lit/);
    // and let go of it with the step
    const unlight = /function unlightStep\([\s\S]*?\n    \}/.exec(source)![0];
    expect(unlight).toMatch(/hop-sign/);
  });

  test("a step's card links to the part it tells of", async () => {
    const dir = path.resolve(import.meta.dirname, "../../../src/output/writers/report");
    const source = await readFile(path.join(dir, "report.js"), "utf8");
    // only on the step you are on: a card shown by hovering is gone before you can press it
    expect(source).toMatch(/here\s*\?\s*`<button class="map-end-name map-end-go"/);
    expect(source).toMatch(/goToPart\(mapLay\.byKey\.get\(/);
    const css = await readFile(path.join(dir, "report.css"), "utf8");
    expect(css).toMatch(/\.map-end-go \{[^}]*pointer-events: auto/);
  });

  test("only what is selected moves on the map, on a layer of its own over it", async () => {
    const dir = path.resolve(import.meta.dirname, "../../../src/output/writers/report");
    const source = await readFile(path.join(dir, "report.js"), "utf8");
    const css = await readFile(path.join(dir, "report.css"), "utf8");
    // every change of what is selected goes through applyMapFocus, which starts it over
    const focus = /function applyMapFocus\([\s\S]*?\n    \}/.exec(source)![0];
    expect(focus).toMatch(/mapPlay\(\);/);
    const play = /async function mapPlay\([\s\S]*?\n    \}/.exec(source)![0];
    expect(play).toMatch(/mapStop\(\);/);
    expect(play).toMatch(/still\.matches \|\| document\.hidden \|\| state\.view !== "map"/);
    // leaving the tab ends it, and so does the page being put away
    expect(source).toMatch(/function setView\(v\) \{\s*mapStop\(\);/);
    expect(source).toMatch(/visibilitychange/);
    // the picked path has the packet; the dots, which redraw the whole map, are for a hovered one
    expect(css).toMatch(/\.map-traj\.over \.map-flow \{/);
    expect(css).not.toMatch(/\.map-traj\.focused \.map-flow/);
  });

  test("on the map only paths have hues, each with a step per theme, and parts borrow the picked one's", async () => {
    const dir = path.resolve(import.meta.dirname, "../../../src/output/writers/report");
    const source = await readFile(path.join(dir, "report.js"), "utf8");
    const palette = /const PALETTE = \[(.*)\]/.exec(source)![1];
    const slots = palette.match(/--p\d/g)!;
    const css = await readFile(path.join(dir, "report.css"), "utf8");
    // dark, light by toggle, light by system setting
    for (const slot of slots) expect(css.match(new RegExp(`${slot}: #`, "g"))).toHaveLength(3);
    // the timeline and flow share it: no second palette, and none hashed from a tag's text
    expect(css).not.toMatch(/--c\d:/);
    expect(source).not.toMatch(/tagColor|"--c\d"/);
    // a part's code opens from the map at any zoom: both of its labels carry the button
    expect(source).toMatch(/codeButton\(farLabel, far\);\s*codeButton\(near, bb\);/);
    // a greyed-out part's name shrinks with the map; the ones in focus keep a readable size
    expect(source).toMatch(/classList\.contains\("dim"\) \? 1 : Math\.max\(1, FAR \/ k\)/);
    // a boundary has no colour of its own to be mistaken for a path's
    expect(source).not.toMatch(/group\.color|\bg\.color/);
    expect(source).toMatch(/classed\("on-path"/);
    expect(css).toMatch(/\.on-path \{\s*--tone: color-mix\(in oklab, var\(--hue\)/);
    // text on a path's colour is picked by contrast, not always white
    expect(source).toMatch(/inkOn\(t\.color\)/);
  });

  type Box = { x0: number; x1: number; y0: number; y1: number };
  const touching = (a: Box, b: Box) => a.x0 < b.x1 && b.x0 < a.x1 && a.y0 < b.y1 && b.y0 < a.y1;
  const anywhere = { x0: -1e4, x1: 1e4, y0: -1e4 };

  test("a folder's or module's sign stands low on its own plate when nothing is in the way", async () => {
    const placeSigns = await viewerFn("placeSigns", {});
    const [at] = placeSigns([{ feet: [[0, 0]], w: 80, h: 20 }], [], [], anywhere, [16, 40]);
    expect(at).toMatchObject({ foot: 0, rise: 16, lean: 0.5 });
  });

  test("signs never cover a name or each other, however close their plates are", async () => {
    const placeSigns = await viewerFn("placeSigns", {});
    const signs = Array.from({ length: 12 }, (_, i) => ({
      feet: [
        [i * 30, i * 10],
        [i * 30 - 20, i * 10 + 10],
      ],
      w: 90,
      h: 22,
    }));
    const names = [0, 1, 2, 3].map((i) => ({
      x0: i * 80,
      x1: i * 80 + 60,
      y0: i * 25 - 40,
      y1: i * 25 - 20,
    }));
    const placed = placeSigns(signs, names, [], anywhere, [16, 40, 70, 100, 140, 180]);
    const boxes: Box[] = placed.filter(Boolean).map((p: any) => p.box);
    expect(boxes.length).toBeGreaterThan(6);
    const all = [...names, ...boxes];
    for (const [i, a] of all.entries())
      for (const b of all.slice(i + 1)) expect(touching(a, b)).toBe(false);
  });

  test("a sign with no free place is left out, and the first in line gets the room", async () => {
    const placeSigns = await viewerFn("placeSigns", {});
    const sign = { feet: [[0, 0]], w: 80, h: 20 };
    const [first, second] = placeSigns([sign, sign], [], [], anywhere, [16]);
    expect(first).not.toBeNull();
    expect(second).toBeNull();
    // past the map's edge is no place either
    expect(placeSigns([sign], [], [], { ...anywhere, y0: -20 }, [16])).toEqual([null]);
  });

  test("a sign keeps off the picked path's line when it can stand elsewhere", async () => {
    const placeSigns = await viewerFn("placeSigns", {});
    const line = Array.from({ length: 10 }, (_, i) => [i * 8 - 40, -26]);
    const [at] = placeSigns([{ feet: [[0, 0]], w: 80, h: 20 }], [], line, anywhere, [16, 40]);
    expect(at.rise).toBe(40);
  });

  test("folder and module names stand on signs at any zoom, bigger the more parts they hold", async () => {
    const dir = path.resolve(import.meta.dirname, "../../../src/output/writers/report");
    const source = await readFile(path.join(dir, "report.js"), "utf8");
    // no name lies flat on its plate, nor goes when zoomed out
    expect(source).not.toMatch(/map-plabel|"farther"/);
    expect(source).toMatch(/Math\.log2\(p\.specs\.length\)/);
    // the zoom handler holds their size on screen
    const zoom = source.slice(
      source.indexOf("const mapZoom = d3"),
      source.indexOf("const instKey")
    );
    expect(zoom).toMatch(/"\.map-sign, \.map-pole"\)\.attr\("transform", signAt\)/);
    // each name gets its room after the ones it must not cover
    expect(source).toMatch(/thinLabels\(\);\s*settleSteps\(\);\s*settleSigns\(\);/);
  });

  test("an interface, type or enum is drawn as a declaration its members sit beside", async () => {
    const source = await readFile(
      path.resolve(import.meta.dirname, "../../../src/output/writers/report/report.js"),
      "utf8"
    );
    // members group under any owner kind, not only a class
    expect(source).toMatch(
      /const OWNER_KINDS = new Set\(\["class", "interface", "type", "enum"\]\)/
    );
    expect(source).not.toMatch(/symbolKind === "class"/);
    // a quoted member reads as an index, not as a dotted path
    expect(source).toMatch(/function memberRef\(/);
  });

  test("a step runs from its node's center and ends at the target's center, facing where it comes from", async () => {
    const source = await readFile(
      path.resolve(import.meta.dirname, "../../../src/output/writers/report/report.js"),
      "utf8"
    );
    const draw = source.slice(
      source.indexOf("function drawTrajectory("),
      source.indexOf("// one step: its own hover target")
    );
    // no per-path sideways shift: paths meet at node centers instead of fanning past them
    expect(draw).not.toMatch(/t\.index - \(count - 1\)/);
    expect(draw).toMatch(/const NODE_MID = /);
    // the arrow's tip is trimmed along the curve's own end direction (target minus control point)
    expect(draw).toMatch(/cb\[0\] - q\[0\]/);
    // steps between the same two nodes, either way, fan out: up to 4 arcs, spread around the middle
    expect(draw).toMatch(/const ARCS = 4;/);
    expect(draw).toMatch(/pairKey/);
    expect(draw).toMatch(/% ARCS/);
  });

  test("step numbers and labels keep their size on screen at any zoom; a picked path shows every label", async () => {
    const dir = path.resolve(import.meta.dirname, "../../../src/output/writers/report");
    const source = await readFile(path.join(dir, "report.js"), "utf8");
    // the zoom handler counter-scales every step badge around where it stands
    const zoom = source.slice(
      source.indexOf("const mapZoom = d3"),
      source.indexOf("const instKey")
    );
    expect(zoom).toMatch(/\.map-step/);
    // …and so does every boundary's name, along its platform's edge
    expect(zoom).toMatch(/\.map-blabel/);
    // only boundaries this run touched: an untouched one's name stays at map scale
    expect(zoom).toMatch(/\.map-blabel\[data-at\]/);
    expect(source).toMatch(/if \(!g\.untouched\)/);
    expect(zoom).toMatch(/scale\(\$\{1 \/ e\.transform\.k\}\)/);
    const css = await readFile(path.join(dir, "report.css"), "utf8");
    const elabel = css.slice(
      css.indexOf(".map-elabel {"),
      css.indexOf("}", css.indexOf(".map-elabel {"))
    );
    expect(elabel).not.toMatch(/opacity: 0;/);
    expect(source).toMatch(/classed\("path-picked", !!tf\)/);
    expect(css).toMatch(/\.map-view:not\(\.path-picked\) \.map-traj:not\(\.over\) \.map-elabel/);
  });
});
