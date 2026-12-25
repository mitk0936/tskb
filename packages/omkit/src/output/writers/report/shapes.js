/* omkit run report — how the map's landmarks look, and nothing else.
 *
 * To change the style:
 *   colours, glass, line widths   the "map shapes" block in report.css; there are none in here
 *   size, rounding, speed         STYLE, below
 *   one shape                     its entry in SHAPES: how wide and tall it is, and how it is drawn
 * then open scripts/shapes.html, which draws every shape from this file.
 *
 * Plain script, loaded before report.js, which uses only what `omkitShapes` holds. It returns SVG
 * as text and never touches the page. */
(function () {
  "use strict";

  const STYLE = {
    scale: 1.8, // every shape's size, on parts that stand far apart: readable from the overview
    packet: 1, // the packet's size; it keeps it on screen, however far off the map is
    round: 0.2, // a box's corners, as a share of its shorter side
    react: 1500, // how long a part's reaction takes, ms
    leave: 0.57, // how far into it the packet moves on
  };

  // ── the ground: world units, projected ──
  const ISO_W = 76; // a world unit's projected width…
  const ISO_H = 38; // …and height: the 2:1 isometric diamond
  const UP = 42.5; // px a world unit takes along an upright side, so a circle on it looks round
  const iso = (x, y, z = 0) => [((x - y) * ISO_W) / 2, ((x + y) * ISO_H) / 2 - z];
  const line = (pts) => `M${pts.map((p) => p.map((v) => v.toFixed(2)).join(",")).join("L")}`;
  const path = (pts) => `${line(pts)}Z`;

  /**
   * A rectangle of the world with rounded corners, projected: its points from the back corner
   * round by the right, front and left ones. `r` is in world units, as the sides are.
   */
  function outline(x0, y0, x1, y1, z, r) {
    const R = Math.min(r, (x1 - x0) / 2, (y1 - y0) / 2);
    const STEPS = 6;
    const out = [];
    const corner = (cx, cy, from) => {
      for (let i = 0; i <= STEPS; i++) {
        const a = from + (i / STEPS) * (Math.PI / 2);
        out.push(iso(cx + R * Math.cos(a), cy + R * Math.sin(a), z));
      }
    };
    corner(x0 + R, y0 + R, Math.PI);
    corner(x1 - R, y0 + R, Math.PI * 1.5);
    corner(x1 - R, y1 - R, 0);
    corner(x0 + R, y1 - R, Math.PI / 2);
    return out;
  }

  // ── the kit: what shapes are built from. Each returns SVG text ──
  const el = (cls, d, more = "") => `<path class="${cls}" d="${d}"${more}/>`;
  /** `svg` at opacity `v`; nothing at all when it can't be seen. */
  const show = (v, svg) =>
    v <= 0.01 ? "" : v >= 0.99 ? svg : `<g opacity="${v.toFixed(2)}">${svg}</g>`;
  /** `svg` in the path's colour (`on`), or in a mix of it and the part's (`held`). */
  const lit = (svg, cls = "on") => `<g class="ms-${cls}">${svg}</g>`;

  /** The shading of a side whose front corner is `front` of the way along it: lit left, dark right. */
  const SHADES = Array.from({ length: 17 }, (_, i) => 10 + i * 5);
  const shadeOf = (front) => `ms-shade-${Math.min(90, Math.max(10, Math.round(front * 20) * 5))}`;
  /** What the shading needs in the page: put it once in a `<defs>`. */
  const defs = SHADES.map(
    (at) =>
      `<linearGradient id="ms-shade-${at}">` +
      `<stop class="ms-shade" offset="${at / 100 - 0.05}" stop-opacity="0"/>` +
      `<stop class="ms-shade" offset="${at / 100 + 0.05}" stop-opacity="0.3"/>` +
      `</linearGradient>`
  ).join("");
  const side = (d, front) =>
    el("map-wall", d) + el("map-shade", d, ` fill="url(#${shadeOf(front)})"`);

  /** A box between two corners of the floor, `h` tall, standing at height `z`. */
  function box(x0, y0, x1, y1, z, h, round = Math.min(x1 - x0, y1 - y0) * STYLE.round) {
    const top = outline(x0, y0, x1, y1, z + h, round);
    const by = (better) => top.reduce((k, p, i) => (better(p[0], top[k][0]) ? i : k), 0);
    const front = top.slice(
      by((a, b) => a > b),
      by((a, b) => a < b) + 1
    );
    const wall = path([...front, ...front.map(([x, y]) => [x, y + h]).reverse()]);
    return side(wall, (x1 - x0) / (x1 - x0 + y1 - y0)) + el("map-top", path(top));
  }
  /** A box around the middle, `w` by `d` from it each way. */
  const block = (w, d, z, h, round) => box(-w, -d, w, d, z, h, round);

  /** An ellipse lying flat, `r` px wide, `z` up. */
  const flat = (cls, r, z, more = "") =>
    `<ellipse class="${cls}" cy="${-z}" rx="${r}" ry="${r / 2}"${more}/>`;
  /** An upright drum, `r` px wide, standing at (`x`, `y`) and height `z`. */
  function drum(r, z, h, x = 0, y = 0) {
    const [cx, cy] = iso(x, y, z);
    const wall = `M${cx - r},${cy - h}L${cx - r},${cy}A${r},${r / 2} 0 0 0 ${cx + r},${cy}L${cx + r},${cy - h}Z`;
    return `${side(wall, 0.5)}<ellipse class="map-top" cx="${cx}" cy="${cy - h}" rx="${r}" ry="${r / 2}"/>`;
  }

  /** Points `[x, z]` on the upright plane at depth `y`: the side that faces left, towards the light. */
  const face = (y, pts) => pts.map(([x, z]) => iso(x, y, z));
  const rect = (x0, z0, x1, z1) => [
    [x0, z0],
    [x1, z0],
    [x1, z1],
    [x0, z1],
  ];
  /** A circle on that plane, or an arc of it from angle `a0` to `a1` (0 is up, clockwise). */
  const round = (x, z, r, a0 = 0, a1 = Math.PI * 2, steps = 28) =>
    Array.from({ length: steps + 1 }, (_, i) => {
      const a = a0 + ((a1 - a0) * i) / steps;
      return [x + r * Math.sin(a), z + r * UP * Math.cos(a)];
    });
  /** A flat outline stood upright and given a thickness, from `y0` at the back to `y1`. */
  function upright(pts, y0, y1) {
    let edges = "";
    pts.forEach((a, i) => {
      const b = pts[(i + 1) % pts.length];
      const up = b[0] - a[0];
      const right = a[1] - b[1];
      if (up <= 0 && right <= 0) return; // it faces away
      const quad = [
        iso(a[0], y0, a[1]),
        iso(b[0], y0, b[1]),
        iso(b[0], y1, b[1]),
        iso(a[0], y1, a[1]),
      ];
      edges += el(up * UP > right ? "map-top" : "ms-dark", path(quad));
    });
    return edges + el("map-wall", path(face(y1, pts)));
  }
  /** A mark on a part, dark at rest and lit by `v`. */
  const lamp = (pts, v, cls = "ms-ink") => el(cls, path(pts)) + show(v, el("ms-lit", path(pts)));
  /** A character on the plane at depth `y`. */
  function glyph(text, x, y, z, size) {
    const [a, b] = iso(x, y, z);
    return `<text class="ms-glyph" font-size="${size}" transform="matrix(.894,.447,0,1,${a},${b})">${text}</text>`;
  }

  /** A glass case, in two halves: what it holds is drawn between them. */
  const glassBack = (s, z, h) =>
    el("ms-glass", path([iso(-s, -s, z), iso(s, -s, z), iso(s, s, z), iso(-s, s, z)])) +
    el("ms-line", line([iso(-s, s, z + h), iso(-s, -s, z + h), iso(s, -s, z + h)])) +
    el("ms-line", line([iso(-s, -s, z), iso(-s, -s, z + h)]));
  const glassFront = (s, z, h) =>
    el("ms-glass", path([iso(-s, s, z), iso(s, s, z), iso(s, s, z + h), iso(-s, s, z + h)])) +
    el("ms-glass", path([iso(s, s, z), iso(s, -s, z), iso(s, -s, z + h), iso(s, s, z + h)]));

  /** The thing that travels a path, standing at (`x`, `y`). */
  const packet = (x = 0, y = 0, z = 0, size = 1) => {
    const s = 0.11 * size;
    return lit(box(x - s, y - s, x + s, y + s, z, 11 * size));
  };
  /** What a part stands on: its shadow, which turns into a ring while it is pointed at. */
  const shadow = (r) => flat("map-ring", r, 0);

  // ── a reaction, from 0 (the packet arrives) to 1 (at rest again) ──
  /** 0 before `a`, 1 after `b`, eased between. */
  const from = (p, a, b) => {
    const v = Math.max(0, Math.min(1, (p - a) / (b - a)));
    return v * v * (3 - 2 * v);
  };
  /** Up at `a`, down again at `b`: how lit something is. */
  const pulse = (p, a = 0, b = 0.6) => from(p, a, a + 0.12) * (1 - from(p, b, b + 0.14));

  /** A plain box, for what is no pattern: half its width and its height, px. */
  const plain = (word, wide, h) => ({
    word,
    wide,
    tall: h + wide / 2,
    draw: (p) => {
      const s = wide / ISO_W;
      const body = block(s, s, 0, h);
      return shadow(wide + 10) + body + show(pulse(p) * 0.75, lit(body));
    },
  });

  /**
   * Every shape: the `word` for it, how `wide` (half its width) and `tall` it is, px, for its
   * label and the paths that meet it, and `draw(p, n)`, the shape at moment `p` of its reaction.
   * At 0 it is at rest. `n` counts its reactions, for a shape that takes turns.
   */
  const PATTERNS = {
    // data: containers
    store: {
      word: "Store",
      wide: 32,
      tall: 72,
      draw(p) {
        const s = 0.42;
        const item = (z) => block(s - 0.07, s - 0.07, z, 8, 0.06);
        const drop = 35 + 34 * (1 - from(p, 0, 0.29));
        return (
          shadow(42) +
          glassBack(s, 0, 56) +
          [2, 13, 24].map(item).join("") +
          show(from(p, 0, 0.08) * (1 - from(p, 0.86, 1)), lit(item(drop))) +
          glassFront(s, 0, 56)
        );
      },
    },
    database: {
      word: "Database",
      wide: 29,
      tall: 70.5,
      draw(p) {
        const band = (z) => `M-29,${-z}A29,14.5 0 0 0 29,${-z}`;
        return (
          shadow(39) +
          drum(29, 0, 56) +
          [18.7, 37.3]
            .map(
              (z, i) =>
                el("map-band", band(z)) +
                show(pulse(p, i * 0.17, 0.43 + i * 0.14), el("ms-glow", band(z)))
            )
            .join("") +
          show(pulse(p, 0.29, 0.71), flat("ms-glow", 27, 56))
        );
      },
    },
    cache: {
      word: "Cache",
      wide: 32,
      tall: 58,
      draw(p) {
        const s = 0.42;
        const item = (z) => block(s - 0.07, s - 0.07, z, 8, 0.06);
        const bolt = face(s, [
          [0.1, 40],
          [-0.22, 19],
          [-0.03, 19],
          [-0.1, 3],
          [0.22, 25],
          [0.03, 25],
        ]);
        return (
          shadow(42) +
          glassBack(s, 0, 42) +
          item(2) +
          item(13) +
          glassFront(s, 0, 42) +
          lamp(bolt, pulse(p, 0, 0.35), "ms-light")
        );
      },
    },
    queue: {
      word: "Queue",
      wide: 46,
      tall: 43,
      draw(p) {
        const step = 0.4;
        const moved = from(p, 0.03, 0.46) * step;
        const item = (x) => box(x - 0.13, -0.13, x + 0.13, 0.13, 13, 14);
        const wheel = (_, i) => {
          const [x, y] = iso(-0.8 + i * 0.23, 0.27, 6.5);
          return `<circle class="ms-ink" cx="${x}" cy="${y}" r="3.1"/>`;
        };
        // the one that arrives joins the end of the line, and the first in it leaves
        return (
          shadow(56) +
          block(0.95, 0.27, 0, 13, 0.1) +
          Array.from({ length: 8 }, wheel).join("") +
          show(from(p, 0, 0.12), lit(item(-1 + moved), p > 0.8 ? "held" : "on")) +
          [-0.6, -0.2, 0.2].map((x) => lit(item(x + moved), "held")).join("") +
          show(1 - from(p, 0.35, 0.5), lit(item(0.6 + moved), p > 0 ? "on" : "held"))
        );
      },
    },

    // messages: signals
    publisher: {
      word: "Publisher",
      wide: 21,
      tall: 85,
      draw(p) {
        const rings = [0, 1, 2]
          .map((k) => {
            const v = from(p, 0, 0.86) * 1.5 - k * 0.25;
            return v > 0 && v < 1 ? show(1 - v, flat("ms-glow", 10 + v * 46, 78)) : "";
          })
          .join("");
        return (
          shadow(30) +
          block(0.27, 0.27, 0, 10) +
          el("map-wall", "M-9,-10L-2,-74L2,-74L9,-10Z") +
          el("ms-dark", "M1,-8L2,-74L9,-10Z") +
          el("ms-line", "M-7.6,-24L7.6,-24M-5.6,-42L5.6,-42M-3.6,-58L3.6,-58") +
          `<circle class="map-top" cy="-78" r="6.5"/>` +
          show(pulse(p), `<circle class="ms-lit" cy="-78" r="6.5"/>`) +
          rings
        );
      },
    },
    subscriber: {
      word: "Subscriber",
      wide: 28,
      tall: 79,
      draw(p) {
        const pings = [0, 1]
          .map((k) => {
            const v = from(p, k * 0.17, 0.46 + k * 0.17);
            const ring = `<circle class="ms-glow" cy="-25" r="${(26 - 20 * v).toFixed(1)}"/>`;
            return show(v * (1 - v) * 4, ring);
          })
          .join("");
        return (
          shadow(30) +
          block(0.27, 0.27, 0, 10) +
          el("map-wall", "M-4,-10L-3,-40L3,-40L4,-10Z") +
          el("ms-dark", "M1,-8L1,-40L3,-40L4,-10Z") +
          `<g transform="translate(0,-52) rotate(-34)">` +
          el("map-wall", "M-28,0A28,24 0 0 0 28,0Z") +
          el("ms-dark", "M6,23.6A28,24 0 0 0 28,0L10,0Z") +
          `<ellipse class="map-top" rx="28" ry="10"/><ellipse class="map-wall" rx="22" ry="7"/>` +
          el("ms-line", "M-16,2L0,-24L16,2") +
          `<circle class="ms-light" cy="-25" r="5"/>` +
          show(pulse(p, 0.09, 0.64), `<circle class="ms-lit" cy="-25" r="5.5"/>`) +
          `${pings}</g>`
        );
      },
    },
    router: {
      word: "Router",
      wide: 52,
      tall: 35,
      draw(p, n) {
        const exits = [0, Math.PI / 2, -Math.PI / 2];
        const exit = exits[n % exits.length];
        const arrow = (a) => {
          const at = (d, w) =>
            iso(d * Math.cos(a) - w * Math.sin(a), d * Math.sin(a) + w * Math.cos(a), 9);
          return lamp(
            [at(0.94, 0), at(0.74, 0.17), at(0.74, -0.17)],
            a === exit ? pulse(p, 0.2, 0.8) : 0
          );
        };
        const island = drum(17, 9, 14);
        // it comes in at the back left and goes round to its exit, behind the island, then before it
        const a = Math.PI + (exit - Math.PI) * from(p, 0, 0.57);
        const [x, y] = [0.66 * Math.cos(a), 0.66 * Math.sin(a)];
        const going = p > 0 && p < 0.62 ? packet(x, y, 9) : "";
        return (
          shadow(58) +
          drum(52, 0, 9) +
          flat("ms-line", 37, 9) +
          exits.map(arrow).join("") +
          (x + y < 0 ? going + island : island + going)
        );
      },
    },

    // flow control: gates
    guard: {
      word: "Guard",
      wide: 33,
      tall: 76,
      draw(p, n) {
        const yes = n % 2 === 0;
        const answer = (x, text, on) => {
          const [cx, cy] = iso(x, 0.12, 15);
          const v = on ? pulse(p, 0.11, 0.71) : 0;
          const mark = (cls) =>
            `<text class="${cls}" font-size="10" x="${cx - 0.8}" y="${cy + 2.8}">${text}</text>`;
          return (
            `<circle class="ms-dark" cx="${cx}" cy="${cy}" r="8.6"/>` +
            `<circle class="map-top" cx="${cx - 0.8}" cy="${cy - 0.8}" r="7"/>` +
            mark("ms-glyph dark") +
            show(
              v,
              `<circle class="ms-lit" cx="${cx - 0.8}" cy="${cy - 0.8}" r="7.4"/>${mark("ms-glyph")}`
            )
          );
        };
        const sign = [
          [0, 74],
          [0.5, 45],
          [0, 16],
          [-0.5, 45],
        ];
        return (
          shadow(44) +
          block(0.62, 0.17, 0, 7, 0.06) +
          upright(sign, -0.1, 0.08) +
          glyph("?", 0, 0.08, 38, 22) +
          answer(-0.5, "✓", yes) +
          answer(0.5, "✕", !yes)
        );
      },
    },
    filter: {
      word: "Filter",
      wide: 34,
      tall: 83,
      draw(p) {
        const cone = "M-34,-66L-7,-26A7,3.5 0 0 0 7,-26L34,-66Z";
        // three hop in; the middle one goes through, the others are thrown out over the rim
        const hop = (k) => {
          const keep = k === 1;
          const inn = from(p, k * 0.07, 0.26 + k * 0.07);
          const out = keep ? 0 : from(p, 0.4 + k * 0.04, 0.83);
          if (inn <= 0 || (keep && inn >= 1) || out >= 1) return "";
          const x = -46 + 46 * inn + (k - 1) * 9 + Math.sign(k - 1) * 44 * out;
          const up = 6 + 66 * inn + 24 * Math.sin(inn * Math.PI);
          const y = -up + 70 * out * out - 14 * Math.sin(out * Math.PI);
          const at = `x="${(x - 4.5).toFixed(1)}" y="${(y - 4.5).toFixed(1)}"`;
          return show(
            Math.min(1, inn * 6) * (1 - out),
            `<rect class="${keep ? "ms-lit" : "ms-light"}" ${at} width="9" height="9" rx="2"/>`
          );
        };
        return (
          shadow(34) +
          drum(21, 0, 6) +
          drum(6, 6, 18) +
          side(cone, 0.5) +
          flat("map-top", 34, 66) +
          flat("ms-dark", 29, 66) +
          el("ms-line", "M-26,-70L16,-57M-14,-76L27,-63M-27,-62L14,-76M-15,-56L26,-69") +
          [0, 1, 2].map(hop).join("")
        );
      },
    },
    mutex: {
      word: "Mutex",
      wide: 25,
      tall: 70,
      draw(p) {
        const shut = from(p, 0, 0.14) * (1 - from(p, 0.46, 0.57));
        const up = 11 * (1 - shut);
        const bow = (y) =>
          line(
            face(y, [
              [-0.25, 30 + up],
              ...round(0, 46 + up, 0.25, -Math.PI / 2, Math.PI / 2, 14),
              [0.25, 30 + (1 - shut) * 14],
            ])
          );
        const hole = [round(0, 21, 0.1), [[-0.045, 20], [0.045, 20], [0.07, 7], [-0.07, 7]]]; // prettier-ignore
        return (
          shadow(40) +
          el("ms-rod back", bow(-0.03), ` stroke-width="9"`) +
          el("ms-rod", bow(0.03), ` stroke-width="5.5"`) +
          block(0.44, 0.24, 0, 36, 0.12) +
          hole.map((pts) => lamp(face(0.24, pts), shut)).join("")
        );
      },
    },
    barrier: {
      word: "Barrier",
      wide: 21,
      tall: 84,
      draw(p) {
        const light = (z, v) => lamp(face(0.13, round(0, z, 0.115)), v);
        return (
          shadow(30) +
          block(0.27, 0.27, 0, 7) +
          block(0.06, 0.06, 7, 22, 0.03) +
          block(0.2, 0.13, 28, 50, 0.06) +
          light(64, pulse(p, 0, 0.3)) +
          light(51, 0) +
          light(38, pulse(p, 0.42, 0.85))
        );
      },
    },
    timer: {
      word: "Timer",
      wide: 28,
      tall: 70,
      draw(p) {
        const [z, r, y] = [38, 0.62, 0.12];
        const turned = from(p, 0, 0.57) * Math.PI * 2;
        const hand = (a, d0, d1, w) => {
          const at = (d) => iso(d * Math.sin(a), y, z + d * UP * Math.cos(a));
          return el("ms-rod ink", line([at(d0), at(d1)]), ` stroke-width="${w}"`);
        };
        const swept = path(face(y, [[0, z], ...round(0, z, r - 0.12, 0, turned, 24)]));
        const ticks = Array.from({ length: 12 }, (_, k) =>
          hand((k * Math.PI) / 6, 0.4, 0.47, k % 3 ? 1.2 : 2.4)
        );
        return (
          shadow(34) +
          block(0.4, 0.2, 0, 8, 0.08) +
          upright(round(0, z, r, 0, Math.PI * 2, 32).slice(0, -1), -y, y) +
          el("map-top", path(face(y, round(0, z, r - 0.09)))) +
          (turned > 0.01 ? show((1 - from(p, 0.8, 1)) * 0.45, el("ms-lit", swept)) : "") +
          ticks.join("") +
          hand(turned, 0, 0.4, 2.6) +
          hand(Math.PI / 2, 0, 0.25, 3.2)
        );
      },
    },
    retry: {
      word: "Retry",
      wide: 26,
      tall: 69,
      draw(p) {
        const [z, r] = [40, 0.48];
        const turn = from(p, 0, 0.57) * Math.PI * 4;
        const end = turn + 5.35;
        const at = (d, a) => [d * Math.sin(a), z + d * UP * Math.cos(a)];
        const head = [at(r - 0.21, end - 0.04), at(r + 0.21, end - 0.04), at(r + 0.02, end + 0.66)];
        const loop = (y, rod, fill) =>
          el(
            `ms-rod ${rod}`,
            line(face(y, round(0, z, r, turn + 0.9, end, 30))),
            ` stroke-width="9"`
          ) + el(fill, path(face(y, head)));
        return (
          shadow(32) +
          block(0.36, 0.18, 0, 8, 0.08) +
          [-0.03, 0, 0.03, 0.06].map((y) => loop(y, "back", "ms-dark")).join("") +
          loop(0.09, "", "map-top") +
          show(pulse(p, 0, 0.57), loop(0.09, "lit", "ms-lit"))
        );
      },
    },

    // structure: buildings
    facade: {
      word: "Facade",
      wide: 42,
      tall: 78,
      draw(p) {
        const door = (w) => face(0.24, rect(-w, 5, w, 33));
        const column = (x) => el("ms-light", path(face(0.3, rect(x - 0.045, 5, x + 0.045, 47))));
        const open = pulse(p);
        const roof = [
          [-0.66, 47],
          [0, 72],
          [0.66, 47],
        ];
        return (
          shadow(50) +
          box(-0.68, -0.32, 0.68, 0.42, 0, 5, 0.04) +
          box(-0.58, -0.28, 0.58, 0.24, 5, 42, 0.03) +
          upright(roof, -0.3, 0.32) +
          el("ms-ink", path(door(0.13))) +
          (open > 0.02 ? el("ms-lit", path(door(0.13 * open))) : "") +
          [-0.52, -0.25, 0.25, 0.52].map(column).join("")
        );
      },
    },
    factory: {
      word: "Factory",
      wide: 38,
      tall: 76,
      draw(p) {
        const [cx, cy] = iso(0.34, -0.22);
        const puff = (k) => {
          const v = from(p, k * 0.17, 0.6 + k * 0.17);
          const at = `cx="${(cx + v * 15).toFixed(1)}" cy="${(cy - 78 - v * 24).toFixed(1)}"`;
          return v > 0
            ? show(0.75 * (1 - v), `<circle class="ms-light" ${at} r="${(4 + v * 7).toFixed(1)}"/>`)
            : "";
        };
        const tooth = (x) => [
          [x, 30],
          [x, 50],
          [x + 0.6, 30],
        ];
        const pane = (x) => lamp(face(0.34, rect(x - 0.1, 10, x + 0.1, 22)), pulse(p, 0, 0.51));
        return (
          shadow(50) +
          drum(6.5, 26, 48, 0.34, -0.22) +
          [0, 1, 2].map(puff).join("") +
          block(0.6, 0.34, 0, 30, 0.04) +
          upright(tooth(-0.6), -0.34, 0.34) +
          upright(tooth(0), -0.34, 0.34) +
          [-0.4, -0.05, 0.3].map(pane).join("")
        );
      },
    },
    adapter: {
      word: "Adapter",
      wide: 40,
      tall: 57,
      draw(p) {
        // two halves that don't match, pushed together by their pins while something goes through
        const gap = 0.13 * (1 - pulse(p, 0.06, 0.46));
        const pin = (y) => box(-0.1 - gap, y - 0.045, 0.16, y + 0.045, 17, 6, 0.02);
        const [a, b] = [-0.36 - gap, 0.36 + gap];
        return (
          shadow(50) +
          box(-0.62 - gap, -0.29, -0.1 - gap, 0.29, 0, 38, 0.05) +
          pin(-0.13) +
          pin(0.13) +
          box(0.08 + gap, -0.29, 0.62 + gap, 0.29, 0, 38, 0.24) +
          lamp(face(0.29, rect(a - 0.13, 13, a + 0.13, 25)), pulse(p, 0, 0.17)) +
          lamp(face(0.29, round(b, 19, 0.15)), pulse(p, 0.23, 0.63))
        );
      },
    },
    proxy: {
      word: "Proxy",
      wide: 36,
      tall: 84,
      draw(p) {
        const inside = block(0.17, 0.17, 10, 28);
        return (
          shadow(42) +
          block(0.42, 0.42, 0, 10, 0.06) +
          glassBack(0.38, 10, 48) +
          inside +
          show(pulse(p), lit(inside)) +
          glassFront(0.38, 10, 48) +
          block(0.47, 0.47, 58, 8, 0.06)
        );
      },
    },
    middleware: {
      word: "Middleware",
      wide: 38,
      tall: 72,
      draw(p) {
        // the booth stands beside the road; its bar holds the packet, then lifts
        const lift = from(p, 0.17, 0.31) * (1 - from(p, 0.8, 0.96)) * 1.25;
        const at = (d) => iso(0.02, -0.22 + d * Math.cos(lift), 20 + d * 42 * Math.sin(lift));
        const bar =
          el("ms-rod light", line([at(0), at(0.86)]), ` stroke-width="6"`) +
          el("ms-rod ink", line([at(0.05), at(0.86)]), ` stroke-width="6" stroke-dasharray="6 7"`);
        const x = -0.35 + 0.75 * from(p, 0.29, 0.57);
        const going = p > 0 && p < 0.6 ? packet(x, 0) : "";
        return (
          shadow(44) +
          box(-0.24, -0.72, 0.24, -0.26, 0, 44, 0.05) +
          box(-0.31, -0.79, 0.31, -0.19, 44, 6, 0.05) +
          lamp(face(-0.26, rect(-0.15, 20, 0.15, 36)), pulse(p, 0, 0.43)) +
          box(-0.05, 0.6, 0.09, 0.74, 0, 16, 0.03) +
          (x < 0.05 ? going + bar : bar + going)
        );
      },
    },
  };

  /** What is no pattern: code by what it declares, and a concept by its type. */
  const KINDS = {
    "code:function": plain("Function", 29, 60),
    "code:action": plain("Action", 29, 60),
    "code:om": plain("Om", 29, 60),
    "code:class": plain("Class", 34, 80),
    "code:interface": plain("Interface", 34, 56),
    "code:type": plain("Type", 30, 38),
    "code:enum": plain("Enum", 30, 38),
    "code:method": plain("Method", 22, 46),
    "code:getter": plain("Getter", 22, 46),
    "code:property": plain("Property", 22, 46),
    "code:const": plain("Constant", 29, 28),
    "code:variable": plain("Variable", 29, 28),
    "code:module": plain("Module", 37, 49),
    code: plain("Code", 29, 60),
    service: plain("Service", 26, 84),
    process: plain("Process", 26, 84),
    environment: plain("Environment", 38, 24),
    command: plain("Command", 38, 24),
    actor: {
      word: "Actor",
      wide: 24,
      tall: 68,
      draw(p) {
        const body = "M-24,0C-24,-48 24,-48 24,0A24,10 0 0 1 -24,0Z";
        const person = `${side(body, 0.5)}<circle class="map-top" cy="-52" r="16"/>`;
        return shadow(34) + person + show(pulse(p) * 0.75, lit(person));
      },
    },
    ui: {
      word: "Screen",
      wide: 32,
      tall: 80,
      draw(p) {
        const y = 0.08;
        const area = (x0, z0, x1, z1) => path(face(y, rect(x0, z0, x1, z1)));
        const dot = (x) => el("ms-ink", path(face(y, round(x, 59.5, 0.035, 0, Math.PI * 2, 10))));
        const text =
          area(-0.52, 42, 0.1, 46) + area(-0.52, 34, 0.4, 38) + area(-0.52, 26, 0.24, 30);
        const frame = [
          [-0.7, 16],
          [-0.7, 66],
          [0.7, 66],
          [0.7, 16],
        ];
        return (
          shadow(40) +
          block(0.28, 0.2, 0, 5, 0.06) +
          block(0.06, 0.05, 5, 12, 0.02) +
          upright(frame, -y, y) +
          el("ms-ink", area(-0.64, 20, 0.64, 53)) +
          show(pulse(p) * 0.85, el("ms-lit", area(-0.64, 20, 0.64, 53))) +
          [-0.58, -0.47, -0.36].map(dot).join("") +
          el("ms-light", text)
        );
      },
    },
    external: {
      word: "Outside system",
      wide: 34,
      tall: 75,
      draw(p) {
        const [s, h] = [0.44, 58];
        const wall = (...pts) => el("ms-dash", path(pts));
        return (
          shadow(42) +
          wall(iso(-s, s, 0), iso(s, s, 0), iso(s, s, h), iso(-s, s, h)) +
          wall(iso(s, s, 0), iso(s, -s, 0), iso(s, -s, h), iso(s, s, h)) +
          wall(iso(-s, -s, h), iso(s, -s, h), iso(s, s, h), iso(-s, s, h)) +
          lamp(face(s, rect(-0.13, 0, 0.13, 24)), pulse(p))
        );
      },
    },
    concept: {
      word: "Concept",
      wide: 22,
      tall: 66,
      draw(p) {
        const gem = el("map-top", "M0,-66L-22,-36L0,-6Z") + el("map-wall", "M0,-66L22,-36L0,-6Z");
        return shadow(32) + gem + show(pulse(p) * 0.75, lit(gem));
      },
    },
  };
  KINDS.storage = PATTERNS.database; // `Concept("Orders table", { type: "storage" })`

  const SHAPES = { ...KINDS, ...PATTERNS };

  /** The key of the shape a landmark has: its pattern's, else what it is. */
  function keyOf(spec) {
    if (spec.pattern && Object.hasOwn(PATTERNS, spec.pattern)) return spec.pattern;
    const kind = spec.code ? `code:${spec.code.symbolKind}` : spec.kind;
    if (Object.hasOwn(KINDS, kind)) return kind;
    return spec.kind === "code" ? "code" : "concept";
  }

  /** The room a shape takes at its most, rings and smoke included: the box it is drawn in. */
  const ROOM = [-64, -112, 128, 142].map((v) => v * STYLE.scale);
  const sized = (svg) => `<g transform="scale(${STYLE.scale})">${svg}</g>`;

  globalThis.omkitShapes = {
    STYLE,
    /** Every pattern's name, as `pattern` in `omkit/maps` takes it. */
    PATTERNS: Object.keys(PATTERNS),
    /** The `viewBox` that holds any shape all through its reaction: `[x, y, width, height]`. */
    ROOM,
    /** Every shape there is, for the page that shows them all. */
    KEYS: Object.keys(SHAPES),
    /** A landmark's shape: its key, the word for it, and how wide and tall it stands, px. */
    of(spec) {
      const key = keyOf(spec);
      const { word, wide, tall } = SHAPES[key];
      return { key, word, wide: wide * STYLE.scale, tall: tall * STYLE.scale };
    },
    /** The shape `key` at moment `p` of its `n`th reaction, as SVG text; at 0 it is at rest. */
    draw(key, p = 0, n = 0) {
      return sized(SHAPES[key].draw(p >= 1 ? 0 : p, n));
    },
    /** The thing that travels a path, as SVG text. */
    packet: () => packet(0, 0, 0, STYLE.packet),
    defs,
    box,
    iso,
    outline,
    path,
  };
})();
