import vm from "node:vm";
import { describe, expect, test } from "vitest";
import { viewerSource, viewerText } from "../../support/viewer.ts";

/**
 * `diagram.js` lays one path out as boxes and hand-offs before it draws it. The layout touches no
 * DOM, so it runs here as it does in the page.
 */
function load(): any {
  const window: any = { omkitText: viewerText() };
  vm.runInNewContext(viewerSource("diagram.js"), { window });
  return window.omkitDiagram;
}

interface End {
  id: string;
  label: string;
  boundary?: string;
  kind?: string;
}
const end = (id: string, boundary = "App", kind = "code"): End => ({
  id,
  label: `Part ${id}`,
  boundary,
  kind,
});
/** A path as report.js hands it over: `[from, to, what is handed over]` for each step. */
const pathOf = (steps: [End, End, string?][], status = "proven") => ({
  name: "Order · Pay",
  desc: "How an order is paid.",
  status,
  color: "#000",
  edges: steps.map(([a, b, label], i) => ({
    from: `${a.id}@${a.boundary}`,
    to: `${b.id}@${b.boundary}`,
    ends: [a, b],
    label,
    no: i + 1,
  })),
});
const layout = (t: unknown) => load().layout(t, { title: "Order: Pay", boundaries: [] });
const box = (n: any) => ({ x: n.x, y: n.y, w: n.w, h: n.h });
const label = (l: any) => ({ x: l.lx - l.lw / 2, y: l.ly - l.lh / 2, w: l.lw, h: l.lh });
const meet = (a: any, b: any) =>
  a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + b.h && b.y < a.y + a.h;

describe("a path's diagram", () => {
  const [web, api, db] = [
    end("web", "Browser"),
    end("api", "Server"),
    end("db", "Server", "storage"),
  ];

  test("is stamped with what this run found out about the path", () => {
    const stamp = (status: string) => layout(pathOf([[web, api]], status)).card.stamp.text;
    expect(stamp("proven")).toBe("✓ Proven");
    expect(stamp("failed")).toBe("✗ Broken");
    expect(stamp("unproven")).toBe("Not proven in this run");
  });

  test("has a column for each place, in the order the path reaches them", () => {
    const m = layout(
      pathOf([
        [web, api],
        [api, db],
      ])
    );
    expect(m.frames.map((f: any) => f.place)).toEqual(["Browser", "Server"]);
    expect(m.frames[0].x + m.frames[0].w).toBeLessThan(m.frames[1].x);
  });

  test("draws one part twice where it stands in two places, as the map does", () => {
    const m = layout(pathOf([[end("log", "Browser"), end("log", "Server")]]));
    expect(m.nodes.map((n: any) => n.key)).toEqual(["log@Browser", "log@Server"]);
    expect(m.steps).toHaveLength(1);
  });

  test("keeps every step in its place, one from a part to itself too", () => {
    const m = layout(
      pathOf([
        [web, api, "asks"],
        [api, api, "checks the card"],
        [api, db, "saves"],
      ])
    );
    expect(m.steps.map((s: any) => s.via)).toEqual(["asks", "checks the card", "saves"]);
    expect(m.steps.map((s: any) => s.no)).toEqual([1, 2, 3]);
    expect(m.steps[1].link.d).toMatch(/^M[\d.]+,[\d.]+ C/);
  });

  test("draws what goes both ways between two parts as one line", () => {
    const m = layout(
      pathOf([
        [web, api, "asks"],
        [api, web, "answers"],
      ])
    );
    expect(m.links).toHaveLength(1);
    expect(m.links[0].rows.map((r: any) => r.back)).toEqual([false, true]);
  });

  test("has room for a path that picks up at a part it hasn't reached", () => {
    const [job, mail] = [end("job", "Worker"), end("mail", "Worker")];
    const m = layout(
      pathOf([
        [web, api],
        [job, mail],
        [mail, db],
        [web, db],
      ])
    );
    expect(Number.isFinite(m.height)).toBe(true);
    for (const [i, a] of m.nodes.entries())
      for (const b of m.nodes.slice(i + 1)) expect(meet(box(a), box(b))).toBe(false);
  });

  test("covers no box and no other label with a label", () => {
    const parts = ["a", "b", "c", "d", "e"].map((id, i) => end(id, `Place ${i % 3}`));
    const steps = parts.flatMap((a, i) =>
      parts.slice(i + 1).map((b): [End, End, string] => [a, b, `hands ${b.id} what ${a.id} made`])
    );
    const m = layout(pathOf(steps.slice(0, 7)));
    const labels = m.links.map(label);
    for (const [i, l] of labels.entries()) {
      for (const n of m.nodes) expect(meet(l, box(n))).toBe(false);
      for (const other of labels.slice(i + 1)) expect(meet(l, other)).toBe(false);
    }
  });

  test("names a part outside every boundary's place as the map does", () => {
    const m = layout(pathOf([[{ id: "me", label: "Someone", kind: "actor" }, api]]));
    expect(m.frames[0].place).toBe("Outside every boundary");
  });

  test("still has a card and a size when the path has no steps", () => {
    const m = layout(pathOf([]));
    expect(m.nodes).toEqual([]);
    expect(Number.isFinite(m.width) && Number.isFinite(m.height)).toBe(true);
    expect(m.width).toBeGreaterThan(m.card.w);
  });
});
