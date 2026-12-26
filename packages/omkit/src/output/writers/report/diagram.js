/* omkit run report — one path of the map as a diagram: who hands what to whom, a column for each
 * place its parts stand in. The Map tab shows it instead of the map when asked to, and drives it:
 * which path, and which step of it. Plain script, loaded before report.js, which mounts it with
 * `window.omkitDiagram(host)`. */
(function () {
  "use strict";

  const { measure, wrap, widest } = window.omkitText;
  const KIND_WORD = { actor: "person", storage: "data", environment: "outside" };
  const STAMP = { proven: "✓ Proven", failed: "✗ Broken", unproven: "Not proven in this run" };
  // room between columns, between parts side by side, between rows; and around it all
  const GAP = 110,
    GAP_IN = 28,
    ROW_GAP = 110,
    EDGE = 28;

  const plain = (s) => s.replace(/`/g, "");

  /** The card on top: the path's name, what it is, and what this run found out about it. */
  function cardOf(t, title, width) {
    const stamp = { text: STAMP[t.status], status: t.status };
    stamp.w = measure(stamp.text, 12.5, 700) + 28;
    const w = Math.max(width, measure(title, 17, 700) + stamp.w + 56);
    const lines = t.desc ? wrap(plain(t.desc), 13, w - 36, 400, 3) : [];
    return { title, stamp, w, lines, h: 68 + (lines.length ? 5 + lines.length * 17 : 0) };
  }

  /**
   * Where everything goes. `steps` has one entry for each step of the path, in its order, so the
   * step the Map tab is on is the same one here.
   */
  function layout(t, { title, boundaries }) {
    const nodes = new Map(); // by copy, as on the map: one part in two places is two boxes
    const links = new Map();
    const steps = t.edges.map((e, i) => {
      const [a, b] = [e.from, e.to].map((key, side) => {
        if (!nodes.has(key)) {
          const { label, kind, boundary } = e.ends[side];
          nodes.set(key, {
            key,
            kind: kind || "",
            place: boundary || "Outside every boundary",
            sub: KIND_WORD[kind] || "",
            lines: wrap(plain(label), 13.5, 186, 600, 3),
          });
        }
        return nodes.get(key);
      });
      // both ways between the same two: one line, its hand-offs listed on one label
      const id = [e.from, e.to].sort().join("|");
      if (!links.has(id)) links.set(id, { a, b, rows: [], fwd: false, back: false, i: links.size });
      const link = links.get(id);
      const back = link.a !== a;
      link[back ? "back" : "fwd"] = true;
      const st = { i, link, back, a, b, via: plain(e.label || ""), no: e.no ?? i + 1 };
      link.rows.push(st);
      return st;
    });
    const list = [...nodes.values()];
    const linkList = [...links.values()];
    for (const n of list) {
      const text = Math.max(widest(n.lines, 13.5, 600), n.sub ? measure(n.sub, 12) : 0);
      n.w = Math.max(130, Math.ceil(text) + 30);
      n.h = 18 + n.lines.length * 17 + (n.sub ? 16 : 0);
    }

    // a column for each place, in the order the path reaches it
    const places = [...new Set(list.map((n) => n.place))];
    for (const n of list) n.col = places.indexOf(n.place);
    // rows follow the path: a part sits one row under the part that first hands to it. One the
    // path picks up without having reached it goes over what it hands to, or under everything
    const row = new Map();
    for (const { a, b } of steps) {
      if (!row.has(a))
        row.set(a, row.has(b) ? Math.max(0, row.get(b) - 1) : Math.max(-1, ...row.values()) + 1);
      if (!row.has(b)) row.set(b, row.get(a) + 1);
    }
    for (const n of list) n.row = row.get(n);
    const rows = Array.from({ length: Math.max(-1, ...row.values()) + 1 }, (_, r) =>
      list.filter((n) => n.row === r)
    );
    const widthOf = (cell) => cell.reduce((s, n) => s + n.w, 0) + GAP_IN * (cell.length - 1);
    const cellOf = (c, r) => rows[r].filter((n) => n.col === c);

    let x = EDGE * 2;
    const cols = places.map((_, c) => {
      const col = { x, w: Math.max(150, ...rows.map((_, r) => widthOf(cellOf(c, r)))) };
      x += col.w + GAP;
      return col;
    });
    const span = Math.max(0, x - GAP); // the places run from EDGE to EDGE + span
    const card = cardOf(t, title, Math.min(560, Math.max(380, span)));
    card.x = Math.max(16, EDGE + (span - card.w) / 2);
    card.y = 14;

    const top = card.y + card.h + 34;
    let y = top + 44; // under the places' names
    rows.forEach((cells, r) => {
      const h = Math.max(40, ...cells.map((n) => n.h));
      cols.forEach((col, c) => {
        const cell = cellOf(c, r);
        let at = col.x + (col.w - widthOf(cell)) / 2;
        for (const n of cell) {
          n.x = at;
          n.y = y + (h - n.h) / 2;
          at += n.w + GAP_IN;
        }
      });
      y += h + ROW_GAP;
    });
    const bottom = rows.length ? y - ROW_GAP + 24 : top;
    const frames = places.map((place, c) => ({
      place,
      desc: boundaries.find((b) => b.id === place)?.desc || "",
      x: cols[c].x - EDGE,
      y: top,
      w: cols[c].w + EDGE * 2,
      h: bottom - top,
    }));
    for (const l of linkList) route(l, list);
    placeLabels(linkList, list);
    return {
      card,
      nodes: list,
      links: linkList,
      steps,
      frames,
      width: Math.max(
        card.x + card.w + 16,
        ...frames.map((f) => f.x + f.w + 16),
        ...linkList.map((l) => l.lx + l.lw / 2 + 16)
      ),
      height: Math.max(bottom + 20, ...linkList.map((l) => l.ly + l.lh / 2 + 16)),
    };
  }

  /** A line between two boxes: down or up between rows, across within one, around what is in the way. */
  function route(link, list) {
    const { a, b } = link;
    const mid = (n) => [n.x + n.w / 2, n.y + n.h / 2];
    const others = list.filter((n) => n !== a && n !== b);
    const inside = (v, p, q) => v > Math.min(p, q) && v < Math.max(p, q);
    let p0, p3, c1, c2;
    if (a === b) {
      // from a part to itself: out of its side and back in
      const right = a.x + a.w;
      p0 = [right, a.y + a.h * 0.25];
      p3 = [right, a.y + a.h * 0.75];
      c1 = [right + 56, p0[1] - 14];
      c2 = [right + 56, p3[1] + 14];
    } else if (
      a.col === b.col &&
      others.some((n) => n.col === a.col && inside(n.row, a.row, b.row))
    ) {
      const side = Math.max(a.x + a.w, b.x + b.w) + 46;
      p0 = [a.x + a.w, mid(a)[1]];
      p3 = [b.x + b.w, mid(b)[1]];
      c1 = [side, p0[1]];
      c2 = [side, p3[1]];
    } else if (b.row !== a.row) {
      const down = b.row > a.row;
      p0 = [mid(a)[0], down ? a.y + a.h : a.y];
      p3 = [mid(b)[0], down ? b.y : b.y + b.h];
      const dy = (p3[1] - p0[1]) * 0.55;
      c1 = [p0[0], p0[1] + dy];
      c2 = [p3[0], p3[1] - dy];
    } else if (others.some((n) => n.row === a.row && inside(n.x, a.x, b.x))) {
      p0 = [mid(a)[0], a.y];
      p3 = [mid(b)[0], b.y];
      const lift = Math.min(a.y, b.y) - 62;
      c1 = [p0[0], lift];
      c2 = [p3[0], lift];
    } else {
      const right = b.x > a.x;
      p0 = [right ? a.x + a.w : a.x, mid(a)[1]];
      p3 = [right ? b.x : b.x + b.w, mid(b)[1]];
      const dx = (p3[0] - p0[0]) * 0.5;
      c1 = [p0[0] + dx, p0[1]];
      c2 = [p3[0] - dx, p3[1]];
    }
    link.d = `M${p0[0]},${p0[1]} C${c1[0]},${c1[1]} ${c2[0]},${c2[1]} ${p3[0]},${p3[1]}`;
    link.at = (v) => {
      const u = 1 - v;
      return [0, 1].map(
        (i) => u * u * u * p0[i] + 3 * u * u * v * c1[i] + 3 * u * v * v * c2[i] + v * v * v * p3[i]
      );
    };
  }

  /**
   * Each line's label (its hand-offs, one row each) on its line where that covers no box or other
   * label: its middle first, then along it, then a little to the side, then further.
   */
  function placeLabels(links, list) {
    const meet = (a, b) => a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + b.h && b.y < a.y + a.h;
    const taken = list.map((n) => ({ x: n.x - 6, y: n.y - 6, w: n.w + 12, h: n.h + 12 }));
    for (const l of links) {
      let h = 6;
      for (const r of l.rows) {
        r.lines = wrap(r.via, 12.5, 180, 500, 2);
        r.y = h;
        // a hand-off with nothing said about it still holds its number
        r.h = 6 + Math.max(1, r.lines.length) * 15;
        h += r.h;
      }
      l.lh = h + 4;
      const text = Math.max(...l.rows.map((r) => widest(r.lines, 12.5, 500)));
      l.lw = text ? text + 42 : 30; // only numbers: a box just around them
      const away = [];
      for (let i = -4; i <= 4; i++)
        for (let j = -2; j <= 2; j++) away.push([j * (l.lw / 2 + 6), i * (l.lh / 2 + 5)]);
      away.sort((p, q) => Math.hypot(p[0] * 0.8, p[1]) - Math.hypot(q[0] * 0.8, q[1]));
      const along = [0.5, 0.4, 0.6, 0.3, 0.7, 0.22, 0.78].map(l.at);
      const tries = away.flatMap((o) => along.map((p) => [p[0] + o[0], p[1] + o[1]]));
      const boxAt = ([x, y], pad) => ({
        x: x - l.lw / 2 - pad,
        y: y - l.lh / 2 - pad,
        w: l.lw + pad * 2,
        h: l.lh + pad * 2,
      });
      const at = tries.find((p) => !taken.some((o) => meet(boxAt(p, 0), o))) || tries[0];
      [l.lx, l.ly] = at;
      taken.push(boxAt(at, 3));
    }
  }

  /** `corner()` is how wide the buttons over the drawing's top right corner are. */
  function mount({ root, titleOf, boundaries, corner, onStep }) {
    const reduce = matchMedia("(prefers-reduced-motion: reduce)");
    let [M, svg, g, zoom] = [null, null, null, null];
    let drawn = ""; // which path is drawn, in which colour
    let aim = null; // where a pan under way is going

    const text = (sel, cls, x, y, s, anchor) =>
      sel
        .append("text")
        .attr("class", cls)
        .attr("x", x)
        .attr("y", y)
        .attr("text-anchor", anchor || null)
        .text(s);
    const rect = (sel, w, h, rx) =>
      sel.append("rect").attr("width", w).attr("height", h).attr("rx", rx);
    const group = (sel, cls, x, y) =>
      sel.append("g").attr("class", cls).attr("transform", `translate(${x},${y})`);

    /** Draws `t`, one of the Map tab's paths, and shows all of it; nothing when it is there already. */
    function draw(t) {
      const key = `${t.name}\n${t.color}`;
      if (key === drawn) return;
      clear();
      drawn = key;
      const title = titleOf(t);
      M = layout(t, { title, boundaries });
      svg = d3
        .select(root)
        .append("svg")
        .attr("class", `dg-svg ${t.status}`)
        .attr("role", "img")
        .attr("aria-label", `${title}, as a diagram`)
        .style("--path", t.color);
      const defs = svg.append("defs");
      for (const now of ["", "-now"])
        defs
          .append("marker")
          .attr("id", `dg-arrow${now}`)
          .attr("viewBox", "0 0 10 10")
          .attr("refX", 9)
          .attr("refY", 5)
          .attr("markerWidth", 9)
          .attr("markerHeight", 9)
          .attr("markerUnits", "userSpaceOnUse")
          .attr("orient", "auto-start-reverse")
          .append("path")
          .attr("d", "M0,0 L10,5 L0,10 z")
          .attr("class", `dg-tip${now && " now"}`);
      g = svg.append("g");
      drawCard(M.card);
      for (const f of M.frames) {
        const fg = group(g, "dg-frame", f.x, f.y);
        rect(fg, f.w, f.h, 12);
        const name = text(fg, "dg-frame-t", f.w / 2, 22, f.place, "middle");
        if (f.desc) name.append("title").text(f.desc);
      }
      for (const l of M.links) g.append("path").datum(l).attr("class", "dg-edge").attr("d", l.d);
      for (const n of M.nodes) drawPart(n);
      for (const l of M.links) drawLabel(l);

      zoom = d3
        .zoom()
        .scaleExtent([0.3, 2.2])
        .on("zoom", (ev) => g.attr("transform", ev.transform));
      svg.call(zoom).on("dblclick.zoom", null);
      fit(true);
    }

    function drawCard(c) {
      const cg = group(g, "dg-card", c.x, c.y);
      rect(cg, c.w, c.h, 14);
      text(cg, "dg-kicker", 18, 26, "THE PATH");
      text(cg, "dg-title", 18, 48, c.title);
      c.lines.forEach((l, i) => text(cg, "dg-desc", 18, 70 + i * 17, l));
      const stamp = group(cg, `dg-stamp ${c.stamp.status}`, c.w - c.stamp.w - 14, 14);
      rect(stamp, c.stamp.w, 26, 13);
      text(stamp, "", c.stamp.w / 2, 17.5, c.stamp.text, "middle");
    }

    function drawPart(n) {
      const { w, h } = n;
      const ng = group(g, `dg-part ${n.kind}`, n.x, n.y).datum(n);
      const shape = (d) => ng.append("path").attr("class", "dg-shape").attr("d", d);
      if (n.kind === "storage") {
        shape(`M0,8 A${w / 2},8 0 0 1 ${w},8 V${h - 8} A${w / 2},8 0 0 1 0,${h - 8} Z`);
        ng.append("path")
          .attr("class", "dg-rim")
          .attr("d", `M0,8 A${w / 2},8 0 0 0 ${w},8`);
      } else if (n.kind === "environment") shape(`M10,0 H${w} L${w - 10},${h} H0 Z`);
      else rect(ng, w, h, n.kind === "actor" ? Math.min(h / 2, 22) : 8).attr("class", "dg-shape");
      const top = (h - (n.lines.length * 17 + (n.sub ? 16 : 0))) / 2 + 13;
      n.lines.forEach((l, i) => text(ng, "dg-part-t", w / 2, top + i * 17, l, "middle"));
      if (n.sub) text(ng, "dg-part-s", w / 2, top + n.lines.length * 17 + 1, n.sub, "middle");
    }

    function drawLabel(l) {
      const lg = group(g, "dg-label", l.lx - l.lw / 2, l.ly - l.lh / 2).datum(l);
      rect(lg, l.lw, l.lh, 10);
      for (const r of l.rows) {
        const rg = group(lg, "dg-row", 0, r.y).datum(r);
        rg.append("circle").attr("cx", 15).attr("cy", 10.5).attr("r", 8.5);
        text(rg, "dg-no", 15, 14.5, r.no, "middle");
        r.lines.forEach((s, i) => text(rg, "dg-via", 30, 14.5 + i * 15, s));
        rg.on("click", () => onStep(r.i));
      }
    }

    /**
     * Light step `i` and dim the rest; -1 is the whole path. `follow` brings it into view when it
     * is out of it, which merely pointing at a step does not.
     */
    function step(i, follow = true) {
      if (!M) return;
      const st = M.steps[i];
      svg.classed("stepping", !!st);
      g.selectAll(".dg-mover").remove();
      const past = M.steps.slice(0, st ? i : 0);
      g.selectAll(".dg-part")
        .classed("lit", (n) => past.some((s) => s.a === n || s.b === n))
        .classed("now", (n) => !!st && (st.a === n || st.b === n));
      const line = (sel) =>
        sel
          .classed("lit", (l) => past.some((s) => s.link === l))
          .classed("now", (l) => !!st && st.link === l);
      const tip = (on, now) => (on ? `url(#dg-arrow${now ? "-now" : ""})` : null);
      line(g.selectAll(".dg-edge"))
        .attr("marker-end", (l) => tip(l.fwd, st && st.link === l && !st.back))
        .attr("marker-start", (l) => tip(l.back, st && st.link === l && st.back));
      line(g.selectAll(".dg-label"))
        .filter((l) => !!st && st.link === l)
        .raise();
      g.selectAll(".dg-row").classed("now", (r) => r === st);
      if (!st) return;
      if (!reduce.matches) {
        const move = g
          .append("circle")
          .attr("class", "dg-mover")
          .attr("r", 5.5)
          .append("animateMotion")
          .attr("dur", "1.1s")
          .attr("repeatCount", "indefinite")
          .attr("path", st.link.d);
        if (st.back)
          move.attr("keyPoints", "1;0").attr("keyTimes", "0;1").attr("calcMode", "linear");
      }
      if (follow) show([st.a, st.b]);
    }

    /** Pan, keeping the zoom, until these parts are in view. */
    function show(parts) {
      const t = aim || d3.zoomTransform(svg.node());
      const [w, h] = [root.clientWidth, root.clientHeight];
      const x0 = Math.min(...parts.map((n) => n.x)),
        x1 = Math.max(...parts.map((n) => n.x + n.w)),
        y0 = Math.min(...parts.map((n) => n.y)),
        y1 = Math.max(...parts.map((n) => n.y + n.h));
      const [left, up] = t.apply([x0, y0]);
      const [right, down] = t.apply([x1, y1]);
      if (left >= 10 && right <= w - 10 && up >= 10 && down <= h - 10) return;
      const to = d3.zoomIdentity
        .translate(w / 2 - ((x0 + x1) / 2) * t.k, h / 2 - ((y0 + y1) / 2) * t.k)
        .scale(t.k);
      go(to, reduce.matches ? 0 : 380);
    }
    function go(to, ms) {
      svg.interrupt();
      if (!ms) return svg.call(zoom.transform, to);
      aim = to;
      svg
        .transition()
        .duration(ms)
        .on("end interrupt", () => {
          if (aim === to) aim = null;
        })
        .call(zoom.transform, to);
    }

    /** All of it when it still reads that small; else its width, from the top. */
    function fit(instant) {
      if (!M) return;
      const [w, h] = [root.clientWidth, root.clientHeight];
      const wide = Math.min(1, (w - 24) / M.width);
      const whole = Math.min(wide, (h - 16) / M.height);
      const k = whole >= 0.8 ? whole : Math.max(0.6, wide);
      const x = Math.max(12, (w - M.width * k) / 2);
      const y = whole >= 0.8 ? Math.max(8, (h - M.height * k) / 2) : 8;
      // the path's card stays clear of what is over that corner
      const under = corner() && x + (M.card.x + M.card.w) * k > w - corner();
      const to = d3.zoomIdentity.translate(x, under ? Math.max(y, 34) : y).scale(k);
      go(to, instant ? 0 : 300);
    }
    function zoomBy(k) {
      if (M) svg.transition().duration(200).call(zoom.scaleBy, k);
    }
    function clear() {
      if (svg) svg.interrupt().remove();
      [M, svg, g, aim, drawn] = [null, null, null, null, ""];
    }

    return { draw, step, fit, zoomBy, clear };
  }

  window.omkitDiagram = Object.assign(mount, { layout });
})();
