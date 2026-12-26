import { describe, expect, test } from "vitest";
import { viewerFn, viewerSource, viewerText } from "../../support/viewer.ts";

/** Objects made in another realm, as plain ones here. */
const plain = (v: unknown) => JSON.parse(JSON.stringify(v));

describe("text in the report's drawings", () => {
  const { wrap, clip } = viewerText();
  test("wraps at words, and ends in … when lines run out", () => {
    expect(plain(wrap("one two three four", 13, 63, 400))).toEqual(["one two", "three", "four"]);
    expect(plain(wrap("one two three four", 13, 63, 400, 2))).toEqual(["one two", "three…"]);
    expect(plain(wrap("", 13, 63, 400))).toEqual([]);
  });
  test("breaks a word wider than its line, so it never runs into the next column", () => {
    const lines = plain(wrap(`see ${"x".repeat(300)}`, 13, 210, 400)) as string[];
    expect(Math.max(...lines.map((l) => l.length))).toBeLessThanOrEqual(30);
    expect(lines.join("")).toBe(`see${"x".repeat(300)}`);
  });
  test("cuts one line to its width", () => {
    expect(clip("abcdefghijkl", 13, 42, 400)).toBe("abcde…");
    expect(clip("abc", 13, 42, 400)).toBe("abc");
  });
});

describe("the flow's two views share one layout", () => {
  const FLOW = { CH: 58, ACT: 46 };
  const titles: Record<string, { title: string; sub: string }> = {
    code: { title: "start()", sub: "" },
    read: { title: "Start the whole shop and wait until it is ready for customers", sub: "(shop)" },
  };
  const box = (flowMode: string, tags: string[] = []) =>
    viewerFn("flowCardBox", {
      FLOW,
      state: { flowMode },
      flowCardText: (_n: unknown, mode: string) => titles[mode],
      wrapFlowTitle: viewerFn("wrapFlowTitle", {
        truncate: (s: string, n: number) => (s.length > n ? `${s.slice(0, n - 1)}…` : s),
      }),
    })({ v: { tags } });
  test("a card is as tall as the taller of its two versions, in both", () => {
    const [read, code] = [box("read"), box("code")];
    expect(read.lines.length).toBe(3);
    expect(code.lines.length).toBe(1);
    expect(code.h).toBe(read.h);
    // its last line, with the duration, stays where it was too
    expect(code.foot).toBe(read.foot);
    expect(box("read", ["a"]).h).toBe(box("code", ["a"]).h);
  });
});

describe("the step that stays put where the two views can't be one layout", () => {
  const held = (tops: Record<string, number>, scroll = 0, k = 1) =>
    viewerFn("flowHeld", {
      model: { root: { id: "run" } },
      d3: { zoomTransform: () => ({ y: -scroll, k }) },
      flowView: {
        svg: { node: () => null },
        canvas: { clientHeight: 600 },
        pos: new Map(Object.entries(tops).map(([id, y]) => [id, { y }])),
      },
    })();
  test("is the first one on screen, not a nearer one that has scrolled off", () => {
    expect(held({ run: 0, a: 200, b: 420 }, 230)).toBe("b");
    expect(held({ run: 0, a: 200, b: 420 }, 100)).toBe("a");
  });
  test("is the last one passed while its own long text fills the screen", () => {
    expect(held({ run: 0, a: 200, b: 2000 }, 900)).toBe("a");
  });
  test("is the run itself at the top", () => {
    expect(held({ run: 0, a: 200 })).toBe("run");
  });
});

describe("the mark on a card", () => {
  const look = (n: Record<string, unknown>, said = "ok", run = "ok") =>
    viewerFn("flowLook", {
      lookOf: (x: any) => x.status,
      words: { outcome: () => ({ status: said }), run: () => ({ status: run }) },
    })({ depth: 1, status: "ok", ...n });
  test("is not a green dot when a check in the step failed, though the step went on", () => {
    expect(look({}, "failed")).toBe("failed");
    expect(look({})).toBe("ok");
  });
  test("is the run's own verdict on the run's card", () => {
    expect(look({ depth: 0 }, "ok", "failed")).toBe("failed");
  });
  test("is otherwise the step's status, and an act's its own", () => {
    expect(look({ status: "cancelled" }, "cancelled")).toBe("cancelled");
    expect(look({ status: "idle" }, "idle")).toBe("idle");
    expect(look({ status: "failed", act: {} }, "ok")).toBe("failed");
  });
});

describe("a step's text takes the same room in both views", () => {
  const TITLES: Record<string, string> = { read: "Wait for the shop to open", code: "x()" };
  const titleText = (_n: unknown, mode: string) => ({ title: TITLES[mode], sub: "" });
  const truncate = (s: string, n: number) => (s.length > n ? `${s.slice(0, n - 1)}…` : s);
  const heightIn = (flowMode: string, step: Record<string, unknown>) => {
    const state = { flowMode };
    const FLOW = { CH: 58, ACT: 46 };
    const flowCardText = (n: unknown, mode = state.flowMode) => titleText(n, mode);
    const wrapFlowTitle = viewerFn("wrapFlowTitle", { truncate });
    return viewerFn("flowTextBlock", {
      text: viewerText(),
      MARKS: { ok: "✓" },
      FLOW_SAY: { about: 4, quote: 2, paths: 3 },
      words: {
        title: () => TITLES.read,
        about: () => "",
        outcome: () => ({ status: "ok", text: "Finished" }),
        proved: () => [],
      },
      flowCardBox: viewerFn("flowCardBox", { FLOW, state, flowCardText, wrapFlowTitle }),
      flowActTitle: viewerFn("flowActTitle", { state, flowCardText, truncate }),
    })({ v: {}, ...step }, 300).h;
  };
  test("a step's, whatever its card is titled there", () => {
    expect(heightIn("code", {})).toBe(heightIn("read", {}));
  });
  test("a wait's or a call's too", () => {
    const act = { act: { op: "once", rows: [{}] } };
    expect(heightIn("code", act)).toBe(heightIn("read", act));
  });
});

describe("a step's text in the readable flow", () => {
  const block = (step: Record<string, any>, width = 300) =>
    plain(
      viewerFn("flowTextBlock", {
        text: viewerText(),
        MARKS: { ok: "✓", failed: "✗", cancelled: "■", idle: "–", running: "…" },
        FLOW_SAY: { about: 4, quote: 2, paths: 3 },
        words: {
          about: (n: any) => n.about ?? "",
          outcome: (n: any) => n.outcome ?? { status: "ok", text: "Finished" },
          proved: (n: any) => n.proved ?? [],
          title: (n: any) => n.title ?? "Step",
        },
        flowCardBox: (n: any) => ({ lines: [n.shown ?? n.title ?? "Step"] }),
        flowActTitle: (n: any) => n.shown ?? n.title,
      })({ v: {}, ...step }, width)
    );
  const texts = (b: any) => b.rows.map((r: any) => r.text);
  test("says what it is for, then what came of it, and is as tall as its rows", () => {
    const b = block({
      about: "Starts the shop.",
      outcome: { status: "ok", text: "All 3 checks passed" },
    });
    expect(texts(b)).toEqual(["Starts the shop.", "✓ All 3 checks passed"]);
    expect(b.h).toBe(b.rows.reduce((h: number, r: any) => h + r.h, 0));
  });
  test("keeps a long description to four lines", () => {
    const b = block({ about: "word ".repeat(200) });
    const about = b.rows.filter((r: any) => r.cls === "about");
    expect(about).toHaveLength(4);
    expect(about[3].text).toMatch(/…$/);
  });
  test("quotes the check or error that failed it", () => {
    const b = block({ outcome: { status: "failed", text: "Failed", quote: "port 80 is taken" } });
    expect(texts(b)).toEqual(["✗ Failed", "“port 80 is taken”"]);
    expect(b.rows[0].status).toBe("failed");
  });
  test("leads to the paths it checked: three of them, then how many more", () => {
    const path = (i: number, ok = true) => ({ name: `T · ${i}`, label: `T: ${i}`, ok });
    const b = block({ proved: [path(1), path(2, false), path(3), path(4), path(5)] });
    expect(b.rows.slice(1).map((r: any) => [r.text, r.path ?? null])).toEqual([
      ["✓ Proves “T: 1”", "T · 1"],
      ["✗ Breaks “T: 2”", "T · 2"],
      ["✓ Proves “T: 3”", "T · 3"],
      ["+2 more paths", null],
    ]);
  });
  test("starts with the whole title when its card had to cut it", () => {
    const title = "Check that the order went out and the customer was told";
    expect(texts(block({ title, shown: "Check that the order…" }))[0]).toMatch(/^Check that/);
    expect(texts(block({ title }))).toEqual(["✓ Finished"]);
  });
  test("is nothing beside a wait or a call whose card says it all", () => {
    expect(block({ act: { op: "once" }, title: "Waited", status: "ok" })).toEqual({
      rows: [],
      h: 0,
    });
    const cut = block({
      act: { op: "once" },
      title: "Waited for a long thing",
      shown: "Waited…",
      status: "ok",
    });
    expect(texts(cut).join(" ")).toBe("Waited for a long thing");
  });
  test("is nothing under a proof's title but its checks", () => {
    const b = block({
      v: { kind: "proof" },
      proved: [{ name: "T · 1", label: "T", ok: true }],
      outcome: { status: "ok", text: "All 3 checks passed" },
    });
    expect(texts(b)).toEqual(["✓ All 3 checks passed"]);
    expect(b.rows[0].path).toBe("T · 1");
  });
});

describe("the run's own text, at the top of the readable flow", () => {
  const intro = (over: Record<string, any> = {}) =>
    plain(
      viewerFn("flowIntro", {
        text: viewerText(),
        MARKS: { ok: "✓", failed: "✗", cancelled: "■" },
        model: { root: {} },
        words: {
          about: () => over.about ?? "",
          facts: () => over.facts ?? [],
          run: () => ({
            status: "ok",
            title: "Passed",
            line: "Every step finished",
            facts: "6 steps",
            failedStep: null,
            ...over.run,
          }),
        },
      })(400)
    );
  test("says what the run is for, what it needs, and how it went", () => {
    const { rows, h } = intro({
      about: "Checks the shop.",
      facts: [
        { key: "Needs", text: "docker" },
        { key: "Docs", text: "https://x.dev", url: "https://x.dev" },
      ],
      run: { facts: "6 steps · all 28 checks passed" },
    });
    expect(rows.map((r: any) => [r.cls, r.key ?? "", r.text])).toEqual([
      ["about", "", "Checks the shop."],
      // how it went comes before what it needs: some oms say a lot of themselves
      ["verdict", "", "✓ Passed · 6 steps · all 28 checks passed"],
      ["fact", "Needs", "docker"],
      ["fact", "Docs", "https://x.dev"],
    ]);
    expect(rows[3].url).toBe("https://x.dev");
    expect(h).toBe(rows.reduce((sum: number, r: any) => sum + r.h, 0));
  });
  test("a fact too long for one line goes on under its value, not under its name", () => {
    const { rows } = intro({ facts: [{ key: "Side effects", text: "word ".repeat(30) }] });
    const facts = rows.filter((r: any) => r.cls === "fact");
    expect(facts.map((r: any) => r.key)).toEqual(["Side effects", ""]);
    expect(facts[1].text).toMatch(/…$/);
    expect(new Set(facts.map((r: any) => r.keyW)).size).toBe(1);
  });
  test("a failed run says so here, and leads to the step that broke", () => {
    const { rows } = intro({
      run: {
        status: "failed",
        title: "Failed",
        line: "“Open Port” failed",
        facts: "6 steps",
        failedStep: { id: "n4" },
      },
    });
    expect(rows.map((r: any) => [r.text, r.status, r.to ?? null])).toEqual([
      ["✗ Failed · 6 steps", "failed", null],
      ["“Open Port” failed", "failed", "n4"],
    ]);
  });
  test("with nothing said about it, is only how it went", () => {
    expect(intro().rows.map((r: any) => r.text)).toEqual(["✓ Passed · 6 steps"]);
  });
});

describe("the result, at the end of the run's line", () => {
  const result = (run: Record<string, any> = {}, paths: any[] = []) =>
    plain(
      viewerFn("flowResult", {
        text: viewerText(),
        MARKS: { ok: "✓", failed: "✗", cancelled: "■" },
        FLOW: { CW: 290 },
        words: {
          paths,
          run: () => ({
            status: "ok",
            title: "Passed",
            line: "It ran to the end",
            facts: "6 steps",
            failedStep: null,
            ...run,
          }),
        },
      })()
    );
  const paths = (n: number, ok = true) =>
    Array.from({ length: n }, (_, i) => ({ name: `T · ${i}`, label: `T: ${i}`, ok }));
  test("says how the run ended, then the paths it checked, each a way to the map", () => {
    const { rows, status } = result({}, [...paths(1), ...paths(1, false)]);
    expect(status).toBe("ok");
    expect(rows.map((r: any) => [r.cls, r.text, r.path ?? null])).toEqual([
      ["ended", "✓ Passed", null],
      ["about", "It ran to the end", null],
      ["about", "6 steps", null],
      ["path", "✓ T: 0", "T · 0"],
      ["path", "✗ T: 0", "T · 0"],
    ]);
  });
  test("lists ten paths, then how many more the map has", () => {
    const { rows } = result({}, paths(14));
    expect(rows.filter((r: any) => r.path)).toHaveLength(10);
    expect(rows.at(-1)).toMatchObject({ text: "+4 more on the map", view: "map" });
    expect(result({}, paths(10)).rows.at(-1).text).toBe("✓ T: 9");
  });
  test("a failed run leads to the step that broke; a stopped one says it was stopped", () => {
    const failed = result({
      status: "failed",
      title: "Failed",
      line: "“Pay” failed",
      failedStep: { id: "n3" },
    });
    expect(failed.rows[0]).toMatchObject({ text: "✗ Failed", status: "failed" });
    expect(failed.rows[1]).toMatchObject({ text: "“Pay” failed", to: "n3" });
    const stopped = result({ status: "cancelled", title: "Stopped before the end", line: "" });
    expect(stopped.rows.map((r: any) => r.text)).toEqual(["■ Stopped before the end", "6 steps"]);
  });
});

describe("a step's cards on the map", () => {
  const clearSwitch = viewerFn("clearSwitch", {});
  // the Map / Diagram switch, in the top right corner of a map 500 high
  const corner = { left: 860, foot: 37 };
  const placed = (cards: [left: number, y: number][], over: object | null = corner) => {
    const at = cards.map(([left, y]) => ({ left, y, w: 300, h: 150 }));
    clearSwitch(at, over, 10, 500);
    return at.map((c) => [c.left, c.y]);
  };
  test("slide left of the switch when one would lie under it", () => {
    expect(
      placed([
        [700, 10],
        [200, 300],
      ])
    ).toEqual([
      [550, 10],
      [200, 300],
    ]);
  });
  test("slide together when they stand side by side", () => {
    expect(
      placed([
        [340, 20],
        [650, 20],
      ])
    ).toEqual([
      [240, 20],
      [550, 20],
    ]);
  });
  test("go below the switch when there is no room at the left", () => {
    expect(
      placed(
        [
          [250, 20],
          [560, 20],
        ],
        { left: 600, foot: 37 }
      )
    ).toEqual([
      [250, 20],
      [560, 47],
    ]);
  });
  test("stay where they are when they are clear of it, or it isn't there", () => {
    expect(
      placed([
        [700, 60],
        [400, 10],
      ])
    ).toEqual([
      [700, 60],
      [400, 10],
    ]);
    expect(placed([[700, 10]], null)).toEqual([[700, 10]]);
  });
});

describe("the flow on a phone", () => {
  test("is laid out as on any screen: a phone zooms and pans the same drawing", () => {
    const source = viewerSource("report.js");
    const from = source.indexOf("    function renderFlow() {");
    const layout = source.slice(from, source.indexOf("\n    }\n", from));
    expect(layout).toContain("flowTextBlock(");
    expect(layout).not.toMatch(/phone|narrow/);
  });
  test("stays where it is when the view is switched", () => {
    const state = { flowMode: "read" };
    const moves: unknown[] = [];
    const setFlowMode = viewerFn("setFlowMode", {
      state,
      hideTip: () => {},
      d3: { zoomTransform: () => ({ x: -300, y: 12, k: 0.75, toString: () => "at" }) },
      flowView: { svg: { node: () => null }, bounds: { x0: -20 } },
      flowSwitched: null,
      flowHeld: () => "step",
      flowInPlace: (_: unknown, change: () => void) => change(),
      phone: { matches: true },
      moveFlow: (t: unknown) => moves.push(t),
      clampFlow: (...t: number[]) => t,
      markSwitch: () => {},
    });
    setFlowMode("code");
    expect(state.flowMode).toBe("code");
    expect(moves).toEqual([]);
  });
});

describe("the heading that stays at the top of a column", () => {
  // a screen 370 wide, with 40 of it kept free at the right
  const headBox = viewerFn("flowHeadBox", {});
  const box = (at: number, width: number) => plain(headBox(at, width, 330));
  test("starts where its column does, and is no wider than it", () => {
    expect(box(15, 200)).toEqual({ left: 15, width: 200 });
    expect(box(15, 560)).toEqual({ left: 15, width: 315 });
  });
  test("stays on screen while the flow is moved sideways", () => {
    expect(box(-175, 560)).toEqual({ left: 0, width: 330 });
    expect(box(-400, 560)).toEqual({ left: 0, width: 160 });
  });
  test("goes with the last of its column, clear of the next one", () => {
    expect(box(-500, 560)).toEqual({ left: -60, width: 120 });
  });
});
