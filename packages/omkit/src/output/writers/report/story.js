/* omkit run report — the Story tab (spike), drawn with d3 and stepped through:
 *   the run  — what ran: the om, then its tasks as boxes in the order they ran, side by side
 *              where they ran at once. A task that ran tasks of its own can be opened in place.
 *   a path   — opened from the run (its card, or the step that proved it): a product flow on
 *              the run's map, who hands what to whom, with a way back to the run.
 * Plain script, loaded before report.js; report.js mounts it with `window.omkitStory(host)`. */
(function () {
  "use strict";

  const KIND_WORD = { actor: "person", storage: "data", environment: "outside" };
  const MARK = { ok: "✓", failed: "✗", cancelled: "■", running: "…" };
  const VERDICT = { works: "✓ Proven", broken: "✗ Broken", unchecked: "Not proven" };
  const VERDICT_MARK = { works: "✓", broken: "✗", unchecked: "○" };
  // execution layout: box width, gaps between boxes, an opened task's padding and header gap
  const BOX_W = 300,
    GAP_X = 28,
    GAP_Y = 44,
    PAD = 18,
    INNER_GAP = 30,
    MARGIN = 32;

  window.omkitStory = function mount(host) {
    const {
      model,
      root,
      esc,
      fmtDur,
      svgIcon,
      iconOf,
      iconPath,
      promptOf,
      propLabel,
      openNode,
      openPath,
    } = host;
    const run = model.run;
    const reduce = matchMedia("(prefers-reduced-motion: reduce)").matches;
    const cap = (s) => (s ? s.charAt(0).toUpperCase() + s.slice(1) : s);
    const rich = (s) => esc(s).replace(/`([^`]+)`/g, "<code>$1</code>");
    const plain = (s) => String(s).replace(/`/g, "");
    const plural = (n, w) => `${n} ${w}${n === 1 ? "" : "s"}`;
    // the arrow keys, told only where there is a keyboard to press them on
    const STEP_HOW = `Step through it with Start and Next${matchMedia("(hover: hover)").matches ? ", or the arrow keys" : ""}.`;

    // ── scenarios: the trajectory paths, with the proofs that checked them ──
    const scen = [];
    for (const t of run.trajectories || [])
      for (const p of t.paths) {
        const proofs = (run.proofs || []).filter(
          (x) => x.trajectory === t.name && x.path === p.name
        );
        const evidence = [];
        for (const pr of proofs)
          for (const e of pr.evidence)
            if (!evidence.some((x) => x.text === (e.assert ?? e.snapshot)))
              evidence.push(
                e.assert !== undefined
                  ? { text: e.assert, ok: e.passed }
                  : { text: `Captured ${e.snapshot}`, ok: true, snap: true }
              );
        scen.push({
          t,
          p,
          proofs,
          evidence,
          status: !proofs.length ? "unchecked" : proofs.every((x) => x.ok) ? "works" : "broken",
        });
      }
    const scenOf = (trajectory, path) =>
      scen.findIndex((s) => s.t.name === trajectory && s.p.name === path);
    const scenName = (i) => {
      const s = scen[i];
      return s ? s.t.name + (s.t.paths.length > 1 ? `: ${s.p.name}` : "") : "";
    };

    // ── the run's tasks: every node but the proofs, which are checks, not work ──
    const assertsBy = new Map();
    for (const it of model.asserts) {
      if (!it.node) continue;
      const l = assertsBy.get(it.node.id) || [];
      l.push({ text: it.label, ok: it.kind === "pass" });
      assertsBy.set(it.node.id, l);
    }
    const isProof = (n) => n.v.kind === "proof";
    const tasks = (n) => n.children.filter((c) => !isProof(c));
    const deep = (n) => [n, ...n.children.flatMap(deep)];
    const checksIn = (n) => deep(n).flatMap((d) => assertsBy.get(d.id) || []);
    const provedIn = (n) => {
      const out = [];
      for (const d of deep(n))
        if (isProof(d) && d.v.proof) {
          const i = scenOf(d.v.proof.trajectory, d.v.proof.path);
          if (i >= 0 && !out.includes(i)) out.push(i);
        }
      return out;
    };
    // a task in plain words: its question, its intent, or its name made readable; a command line
    // too long to read says only that it is one
    const technical = (s) => (/[\\/]/.test(s) && /\s/.test(s)) || s.length > 60;
    const summaryOf = (n) => {
      const sum = n.v.description && n.v.description.summary;
      return sum ? cap(plain(sum).replace(/\.$/, "")) : "";
    };
    /** An identifier as a title: `buildPlatform` → "Build Platform", `build_platform` too. */
    const readable = (id) =>
      id
        .replace(/([a-z0-9])([A-Z])/g, "$1 $2")
        .replace(/[_$]+/g, " ")
        .trim()
        .replace(/(^|\s)(\S)/g, (_, s, c) => s + c.toUpperCase());
    /** The variable or function the task's action is bound to in its source, as the writer read it. */
    const bindingOf = (n) => {
      const c = n.v.definedAt && model.data.code ? model.data.code[n.v.definedAt] : null;
      return c && c.binding ? c.binding : "";
    };
    /**
     * A task's title: the name its action is bound to in the code, readable (`proveBareRun` →
     * "Prove Bare Run"), with its string name under it ({@link nameOf}) and its tags as chips.
     * An action bound to nothing has only its string name: as written, or "Run Command" for a
     * command line too long to read.
     */
    function labelOf(n) {
      if (n.depth === 0) return model.data.name;
      const p = promptOf(n);
      if (p && p.message) return `Asks “${plain(p.message)}”`;
      if (n.v.kind === "intent") return cap(plain(n.name));
      const b = bindingOf(n);
      if (b) return readable(b);
      const name = n.name.trim();
      return technical(name) ? "Run Command" : name;
    }
    /** The action's string name, shown under a title taken from its binding: "(group:bare-run)". */
    function nameOf(n) {
      if (n.depth === 0 || n.v.kind === "intent" || !bindingOf(n)) return "";
      const name = n.name.trim();
      return name && readable(name) !== labelOf(n) ? name : "";
    }
    /** Tags as chips, as they are written, in rows that fit `width`, the first row's top at `top`. */
    function chipsOf(tags, width, top) {
      const out = [];
      let x = 0,
        y = top;
      for (const tag of tags) {
        const text = clip(tag, 11, width - 16, 500);
        const w = measure(text, 11, 500) + 16;
        if (x > 0 && x + w > width) {
          x = 0;
          y += 22;
        }
        out.push({ text, full: tag, x, y, w });
        x += w + 6;
      }
      return out;
    }
    /** What the task says it does, under its title, when the title is something else. */
    const aboutOf = (n) => {
      const sum = summaryOf(n);
      return sum && sum !== labelOf(n) ? sum : "";
    };
    /** `idle` for a task that ran none of its steps (report.js marks them), else its status. */
    const lookOf = (n) => (n.idle ? "idle" : n.status);
    const outcome = (n) =>
      n.idle
        ? `Ran no steps${n.idle.why ? `: “${plain(n.idle.why).split("\n")[0]}”` : ""}`
        : n.status === "ok"
          ? `Finished in ${fmtDur(n.duration)}`
          : n.status === "failed"
            ? `Failed after ${fmtDur(n.duration)}`
            : keptOn(n)
              ? `Kept running until the run ended (${fmtDur(n.duration)})`
              : n.status === "cancelled"
                ? `Stopped after ${fmtDur(n.duration)}`
                : "Still running";
    /** A task left running that the run stopped as it ended: a watcher, a server. */
    const keptOn = (n) =>
      n.status === "cancelled" && !!n.parent && n.endAbs >= n.parent.endAbs - 100;
    const hue = (n) =>
      n.depth === 0 ? "var(--accent)" : `var(--p${(Math.max(0, n.branch) % 6) + 1})`;

    // ── state ──
    const S = {
      story: "exec",
      si: 0,
      k: -1,
      M: null,
      zoom: null,
      svg: null,
      g: null,
      open: new Set(),
      checks: false,
    };
    const top0 = tasks(model.root);
    if (top0.length === 1 && tasks(top0[0]).length) S.open.add(top0[0].id); // one task wrapping all: open it

    // ── text measuring and wrapping ──
    const ctx2d = document.createElement("canvas").getContext("2d");
    const family = getComputedStyle(document.body).fontFamily || "system-ui, sans-serif";
    function measure(text, px, weight) {
      ctx2d.font = `${weight || 400} ${px}px ${family}`;
      return ctx2d.measureText(text).width;
    }
    function wrap(text, px, maxW, weight, maxLines, firstW) {
      const lines = [];
      let line = "";
      for (const w of plain(text).split(/\s+/).filter(Boolean)) {
        const next = line ? `${line} ${w}` : w;
        if (measure(next, px, weight) <= (lines.length ? maxW : (firstW ?? maxW)) || !line)
          line = next;
        else {
          lines.push(line);
          line = w;
        }
      }
      if (line) lines.push(line);
      if (maxLines && lines.length > maxLines) {
        const keep = lines.slice(0, maxLines);
        let last = keep[maxLines - 1];
        while (last.length > 1 && measure(`${last}…`, px, weight) > maxW) last = last.slice(0, -1);
        keep[maxLines - 1] = `${last}…`;
        return keep;
      }
      return lines;
    }
    const widest = (lines, px, weight) => Math.max(0, ...lines.map((l) => measure(l, px, weight)));

    /** One line of `text`, cut short with "…" to fit `maxW`: a web address has no spaces to wrap at. */
    function clip(text, px, maxW, weight) {
      let s = text;
      while (s.length > 1 && measure(s === text ? s : `${s}…`, px, weight) > maxW)
        s = s.slice(0, -1);
      return s === text ? s : `${s}…`;
    }

    // ── what `.describe()` says besides the summary: needs, side effects, writes, owner, … ──
    // A list: each name in a column of its own, what it says wrapped beside it.
    function propsOf(d, width) {
      if (!d) return [];
      const list = Object.entries(d)
        .filter(([k, v]) => k !== "summary" && v !== undefined && v !== null && v !== "")
        .map(([k, v]) => ({
          key: propLabel(k),
          text: plain(Array.isArray(v) ? v.join(", ") : String(v)),
        }));
      const keyW = Math.min(
        width * 0.4,
        widest(
          list.map((p) => p.key),
          11.5,
          600
        ) + 12
      );
      for (const p of list) {
        p.dx = keyW;
        p.url = /^https?:\/\/\S+$/.test(p.text);
        p.lines = p.url
          ? [clip(p.text, 12, width - keyW, 400)]
          : wrap(p.text, 12, width - keyW, 400, 4);
      }
      return list;
    }
    /** Baselines for props stacked under the line at `y` (`gap` more before the first); the last one's. */
    function stackProps(props, y, gap) {
      props.forEach((p, i) => {
        p.y = y += i ? 21 : 17 + (gap || 0);
        y += (p.lines.length - 1) * 15;
      });
      return y;
    }
    function drawProps(sel, props, x) {
      for (const p of props) {
        const pg = sel.append("g").attr("class", "st-propg");
        pg.append("title").text(`${p.key}: ${p.text}`);
        pg.append("text").attr("class", "st-prop-k").attr("x", x).attr("y", p.y).text(p.key);
        // a web address (a docs link) opens
        const at = p.url
          ? pg.append("a").attr("href", p.text).attr("target", "_blank").attr("rel", "noopener")
          : pg;
        p.lines.forEach((l, i) =>
          at
            .append("text")
            .attr("class", `st-prop${p.url ? " url" : ""}`)
            .attr("x", x + p.dx)
            .attr("y", p.y + i * 15)
            .text(l)
        );
      }
    }

    /** A card on top of a story: what it is, what it says of itself, and, for a path, its verdict. */
    function card(c, w) {
      const stampW = c.stamp ? measure(c.stamp.text, 12.5, 700) + 28 : 0;
      c.stampW = stampW;
      c.w = Math.max(w, measure(c.title, 17, 700) + stampW + 56);
      c.lines = c.desc ? wrap(c.desc, 13, c.w - 36, 400, 3) : [];
      c.props = propsOf(c.d, c.w - 36);
      let y = 48 + (c.lines.length ? 22 + (c.lines.length - 1) * 17 : 0);
      if (c.props.length) {
        // under a rule: what it says it is above, what it needs and changes below
        c.propRule = y + 12;
        y = stackProps(c.props, c.propRule, 3);
      }
      c.metaY = c.meta ? y + 24 : y + 4; // no meta line, no room kept for one
      c.h = c.metaY + 16;
      if (c.paths && c.paths.length) {
        // its paths, under a rule: each a line that opens it
        c.rule = c.metaY + 16;
        c.pathsY = c.rule + 24;
        c.rows = c.paths.slice(0, 10).map((i, j) => ({
          i,
          y: c.pathsY + 21 + j * 20,
          name: wrap(scenName(i), 12.5, c.w - 60, 500, 1)[0],
        }));
        c.more = c.paths.length - c.rows.length;
        c.h = c.rows[c.rows.length - 1].y + (c.more ? 20 : 0) + 16;
      }
      return c;
    }
    function drawCard(g, c, cls) {
      const sg = g
        .append("g")
        .attr("class", `st-node card ${cls}`)
        .attr("transform", `translate(${c.x},${c.y})`);
      sg.append("rect").attr("width", c.w).attr("height", c.h).attr("rx", 14);
      sg.append("text").attr("class", "st-kicker").attr("x", 18).attr("y", 26).text(c.kicker);
      sg.append("text").attr("class", "st-start-t").attr("x", 18).attr("y", 48).text(c.title);
      c.lines.forEach((l, i) =>
        sg
          .append("text")
          .attr("class", "st-start-s")
          .attr("x", 18)
          .attr("y", 70 + i * 17)
          .text(l)
      );
      if (c.propRule)
        sg.append("line")
          .attr("class", "st-rule")
          .attr("x1", 18)
          .attr("x2", c.w - 18)
          .attr("y1", c.propRule)
          .attr("y2", c.propRule);
      drawProps(sg, c.props, 18);
      if (c.meta)
        sg.append("text").attr("class", "st-meta-t").attr("x", 18).attr("y", c.metaY).text(c.meta);
      if (c.rows) {
        sg.append("line")
          .attr("class", "st-rule")
          .attr("x1", 18)
          .attr("x2", c.w - 18)
          .attr("y1", c.rule)
          .attr("y2", c.rule);
        const proven = c.paths.filter((i) => scen[i].status === "works").length;
        sg.append("text")
          .attr("class", "st-meta-t")
          .attr("x", 18)
          .attr("y", c.pathsY)
          .text(`Paths proven · ${proven} of ${c.paths.length} · open one to walk it`);
        for (const r of c.rows) {
          const rg = sg
            .append("g")
            .attr("class", `st-pathrow ${scen[r.i].status}`)
            .attr("transform", `translate(12,${r.y - 14})`);
          rg.append("rect")
            .attr("width", c.w - 24)
            .attr("height", 19)
            .attr("rx", 6);
          rg.append("text")
            .attr("class", "st-pathrow-m")
            .attr("x", 8)
            .attr("y", 14)
            .text(VERDICT_MARK[scen[r.i].status]);
          rg.append("text").attr("class", "st-pathrow-t").attr("x", 26).attr("y", 14).text(r.name);
          rg.append("title").text(`Walk through “${scenName(r.i)}”`);
          rg.on("click", (ev) => {
            ev.stopPropagation();
            openScenario(r.i);
          });
        }
        if (c.more)
          sg.append("text")
            .attr("class", "st-meta-t")
            .attr("x", 38)
            .attr("y", c.rows[c.rows.length - 1].y + 20)
            .text(`+${c.more} more: pick them from the path's own view`);
      }
      if (c.stamp) {
        const st = sg
          .append("g")
          .attr("class", `st-stamp ${c.stamp.status}`)
          .attr("transform", `translate(${c.w - c.stampW - 14},14)`);
        st.append("rect").attr("width", c.stampW).attr("height", 26).attr("rx", 13);
        st.append("text")
          .attr("x", c.stampW / 2)
          .attr("y", 17.5)
          .attr("text-anchor", "middle")
          .text(c.stamp.text);
      }
      return sg;
    }

    // ── execution: the tasks as a graph, in the order they ran ──
    /**
     * One level of tasks, laid out. A task follows the tasks that had finished when it started
     * (the latest of them: not ones those already follow); a task that started while another
     * still ran sits beside it. Rows are those steps; each task sits under what it follows.
     */
    function group(list) {
      const its = list
        .slice()
        .sort((a, b) => a.start - b.start)
        .map(task);
      its.forEach((it, i) => {
        const ended = its.slice(0, i).filter((s) => s.n.end <= it.n.start);
        it.preds = ended.filter((s) => !ended.some((t) => t !== s && t.anc.has(s)));
        it.anc = new Set(it.preds.flatMap((p) => [p, ...p.anc]));
        it.layer = it.preds.length ? Math.max(...it.preds.map((p) => p.layer)) + 1 : 0;
      });
      const rows = [];
      for (const it of its) (rows[it.layer] = rows[it.layer] || []).push(it);
      let y = 0;
      for (const row of rows) {
        const mean = (a) => a.reduce((s, v) => s + v, 0) / a.length;
        for (const it of row)
          it.want = it.preds.length ? mean(it.preds.map((p) => p.x + p.w / 2)) : 0;
        row.sort((a, b) => a.want - b.want || a.n.start - b.n.start);
        let right = -Infinity;
        for (const it of row) {
          it.x = Math.max(it.want - it.w / 2, right + GAP_X);
          right = it.x + it.w;
        }
        const shift = mean(row.map((it) => it.want - (it.x + it.w / 2)));
        for (const it of row) {
          it.x += shift;
          it.y = y;
        }
        y += Math.max(...row.map((it) => it.h)) + GAP_Y;
      }
      const x0 = Math.min(0, ...its.map((it) => it.x));
      const x1 = Math.max(0, ...its.map((it) => it.x + it.w));
      for (const it of its) it.x -= x0;
      return { items: its, w: x1 - x0, h: Math.max(0, y - GAP_Y) };
    }
    /** A task's box, or, opened, its frame around its own tasks. */
    function task(n) {
      const inner = tasks(n);
      const it = {
        n,
        title: labelOf(n),
        kids: inner.length,
        open: inner.length > 0 && S.open.has(n.id),
        checks: checksIn(n),
        proved: provedIn(n),
      };
      if (it.open) it.inner = group(inner);
      it.w = it.open ? Math.max(BOX_W, it.inner.w + PAD * 2) : BOX_W;
      it.lines = wrap(it.title, 13.5, it.w - 62, 600, it.open ? 2 : 3);
      // what it says it does, in a few lines under its title
      const about = aboutOf(n);
      it.about = about ? wrap(about, 12, it.w - 62, 400, 3) : [];
      let y = 26 + (it.lines.length - 1) * 17;
      // its string name, when the title came from its binding: one line, cut short to fit
      const name = nameOf(n);
      it.name = name ? clip(`(${name})`, 11.5, it.w - 62, 400) : "";
      it.nameFull = name;
      if (it.name) y = it.nameY = y + 16;
      // its tags, under the title: what the om called it where it ran it
      it.chips = chipsOf(n.v.tags || [], it.w - 62, y + 8);
      if (it.chips.length) y = it.chips[it.chips.length - 1].y + 17;
      if (it.about.length) {
        it.aboutY = y + 17;
        y = it.aboutY + (it.about.length - 1) * 15;
      }
      it.props = propsOf(n.v.description, it.w - 62);
      it.metaY = stackProps(it.props, y, 5) + 20;
      it.head = it.metaY + 12;
      it.h = it.open ? it.head + INNER_GAP + it.inner.h + PAD : it.head;
      return it;
    }

    function execModel() {
      const top = group(top0);
      const d = model.root.v.description;
      const cardW = Math.min(520, Math.max(380, top.w));
      const start = card(
        {
          kicker: "THE RUN",
          title: model.data.name,
          desc: d && d.summary,
          d,
          meta: `${plural(top.items.length, "task")} · ${fmtDur(run.duration)}`,
        },
        cardW
      );
      // the result, and under it the paths the run proved: after the tasks, not before them
      const a = run.assertions || { passed: 0, failed: 0 };
      const failedTask = model.nodes.find(
        (x) =>
          x.depth > 0 &&
          x.status === "failed" &&
          !isProof(x) &&
          !tasks(x).some((c) => c.status === "failed")
      );
      const status = run.ok ? "ok" : model.root.status === "cancelled" ? "cancelled" : "failed";
      const end = card(
        {
          kind: "end",
          status,
          kicker: "THE RESULT",
          title:
            status === "ok"
              ? `${MARK.ok} Passed`
              : status === "cancelled"
                ? `${MARK.cancelled} Stopped before the end`
                : `${MARK.failed} Failed`,
          meta:
            status === "ok"
              ? `Every task finished${a.passed ? ` · all ${plural(a.passed, "check")} held` : ""}`
              : a.failed
                ? `${a.failed} of ${plural(a.passed + a.failed, "check")} failed`
                : failedTask
                  ? `“${labelOf(failedTask)}” failed`
                  : "",
          paths: scen.map((_, i) => i),
        },
        scen.length ? cardW : 300
      );

      const W = Math.max(start.w, top.w, end.w);
      start.x = MARGIN + (W - start.w) / 2;
      start.y = MARGIN;
      const ox = MARGIN + (W - top.w) / 2,
        oy = start.y + start.h + GAP_Y + 4;
      end.x = MARGIN + (W - end.w) / 2;
      end.y = oy + top.h + (top.items.length ? GAP_Y + 4 : 0);

      // absolute positions; the boxes and frames in drawing order (outer frames first)
      const all = [];
      const place = (g, gx, gy, depth) => {
        for (const it of g.items) {
          it.ax = gx + it.x;
          it.ay = gy + it.y;
          it.depth = depth;
          all.push(it);
          if (it.open)
            place(
              it.inner,
              it.ax + (it.w - it.inner.w) / 2,
              it.ay + it.head + INNER_GAP,
              depth + 1
            );
        }
      };
      place(top, ox, oy, 0);

      // what follows what: from the task (or the run, or the opened task's header) to the next
      const edges = [];
      const edge = (x0, y0, x1, y1, to) => {
        const dy = Math.max(14, (y1 - y0) / 2);
        edges.push({ to, d: `M${x0},${y0} C${x0},${y0 + dy} ${x1},${y1 - dy} ${x1},${y1}` });
      };
      // inside an opened task the first tasks hang straight off its header
      const wireOpen = (g) => {
        for (const it of g.items) {
          if (!it.open) continue;
          for (const c of it.inner.items) {
            if (c.preds.length)
              for (const p of c.preds) edge(p.ax + p.w / 2, p.ay + p.h, c.ax + c.w / 2, c.ay, c);
            else edge(c.ax + c.w / 2, it.ay + it.head, c.ax + c.w / 2, c.ay, c);
          }
          wireOpen(it.inner);
        }
      };
      for (const it of top.items) {
        if (it.preds.length)
          for (const p of it.preds) edge(p.ax + p.w / 2, p.ay + p.h, it.ax + it.w / 2, it.ay, it);
        else edge(start.x + start.w / 2, start.y + start.h, it.ax + it.w / 2, it.ay, it);
      }
      wireOpen(top);
      const ends = top.items.filter((it) => !top.items.some((o) => o.preds.includes(it)));
      const done = ends.filter((it) => !keptOn(it.n));
      const leaves = done.length ? done : ends;
      if (leaves.length) {
        const cx = leaves.reduce((s, l) => s + l.ax + l.w / 2, 0) / leaves.length;
        end.x = Math.max(MARGIN, Math.min(MARGIN + W - end.w, cx - end.w / 2));
      }
      if (!leaves.length)
        edge(start.x + start.w / 2, start.y + start.h, end.x + end.w / 2, end.y, end);
      for (const l of leaves) edge(l.ax + l.w / 2, l.ay + l.h, end.x + end.w / 2, end.y, end);

      const steps = [];
      const walk = (g) =>
        g.items.forEach((it) => {
          it.k = steps.length;
          steps.push(it);
          if (it.open) walk(it.inner);
        });
      walk(top);
      return {
        kind: "exec",
        start,
        end,
        all,
        edges,
        steps,
        top,
        failedTask,
        width: W + MARGIN * 2,
        height: end.y + end.h + MARGIN,
      };
    }

    // ── paths: who hands what to whom, in where it runs ──
    function pathsModel() {
      const sc = scen[S.si];
      const nodes = new Map();
      const links = new Map();
      const steps = [];
      sc.p.steps.forEach((s, i) => {
        for (const x of [s.from, s.to])
          if (!nodes.has(x.id))
            nodes.set(x.id, {
              id: `n${nodes.size}`,
              place: x.boundary,
              kind: x.kind,
              title: x.label,
              sub: KIND_WORD[x.kind] || "",
              first: i,
            });
        const a = nodes.get(s.from.id),
          b = nodes.get(s.to.id);
        if (a === b) return;
        // both ways between the same two: one line, its hand-offs listed on one label
        const key = [a.id, b.id].sort().join("|");
        if (!links.has(key))
          links.set(key, { a, b, rows: [], fwd: false, back: false, i: links.size });
        const L = links.get(key);
        const back = L.a !== a;
        L[back ? "back" : "fwd"] = true;
        const st = { link: L, back, a, b, via: s.via || "", no: steps.length + 1 };
        L.rows.push(st);
        steps.push(st);
      });
      const list = [...nodes.values()];
      for (const n of list) {
        n.lines = wrap(n.title, 13.5, 186, 600, 3);
        n.w = Math.max(
          130,
          Math.ceil(Math.max(widest(n.lines, 13.5, 600), n.sub ? measure(n.sub, 12) : 0)) + 30
        );
        n.h = 18 + n.lines.length * 17 + (n.sub ? 16 : 0);
      }

      // a column (or a few) per place, in the order the path first reaches it; one frame each
      const places = [];
      for (const n of list.slice().sort((x, y) => x.first - y.first))
        if (!places.includes(n.place)) places.push(n.place);
      const columns = places.map((p) => list.filter((n) => n.place === p));
      columns.forEach((c, i) => c.forEach((n) => (n.col = i)));
      // rows follow the story: a part sits one row under the part that first hands to it
      const linkList = [...links.values()];
      const row = new Map([[steps.length ? steps[0].a : list[0], 0]]);
      for (const st of steps) if (!row.has(st.b)) row.set(st.b, row.get(st.a) + 1);
      for (const n of list) n.row = row.has(n) ? row.get(n) : 0;
      const nRows = Math.max(...list.map((n) => n.row)) + 1;

      const GAP = 110,
        GAP_IN = 28,
        ROW_GAP = 110,
        TOP = 58;
      const cells = (c, r) => list.filter((n) => n.col === c && n.row === r);
      const colW = columns.map((_, c) => {
        let w = 150;
        for (let r = 0; r < nRows; r++) {
          const cs = cells(c, r);
          if (cs.length)
            w = Math.max(w, cs.reduce((s, n) => s + n.w, 0) + GAP_IN * (cs.length - 1));
        }
        return w;
      });
      const rowH = Array.from({ length: nRows }, (_, r) =>
        Math.max(40, ...list.filter((n) => n.row === r).map((n) => n.h))
      );
      const colX = [];
      let x = 56;
      colW.forEach((w, c) => {
        colX[c] = x;
        x += w + GAP;
      });
      // the path's card on top, its verdict stamped on it; the places start under it
      const span = x - GAP; // the frames run from x = 28 to 28 + span
      const top = card(
        {
          kicker: "THE PATH",
          title: scenName(S.si),
          desc: sc.t.desc,
          // the stamp says whether it works; only a path nothing checked says why it has none
          meta: sc.proofs.length ? "" : "Nothing in this run checked it",
          stamp: { text: VERDICT[sc.status], status: sc.status },
        },
        Math.min(560, Math.max(380, span))
      );
      const OFF = top.h + 34;
      top.x = Math.max(16, 28 + (span - top.w) / 2);
      top.y = 14;
      const rowY = [];
      let y = TOP + OFF;
      rowH.forEach((h, r) => {
        rowY[r] = y;
        y += h + ROW_GAP;
      });
      for (let c = 0; c < columns.length; c++)
        for (let r = 0; r < nRows; r++) {
          const cs = cells(c, r);
          let cx =
            colX[c] + (colW[c] - (cs.reduce((s, n) => s + n.w, 0) + GAP_IN * (cs.length - 1))) / 2;
          for (const n of cs) {
            n.x = cx;
            n.y = rowY[r] + (rowH[r] - n.h) / 2;
            cx += n.w + GAP_IN;
          }
        }
      const bottom = y - ROW_GAP;
      const frames = places.map((p, c) => ({
        place: p,
        desc: ((run.map && run.map.boundaries) || []).find((b) => b.id === p)?.desc || "",
        x: colX[c] - 28,
        y: 14 + OFF,
        w: colW[c] + 56,
        h: bottom + 24 - 14 - OFF,
      }));
      for (const L of linkList) route(L, list);
      placeLabels(linkList, list);
      const width = Math.max(
        x - GAP + 56,
        top.x + top.w + 16,
        ...frames.map((f) => f.x + f.w + 16),
        ...linkList.map((e) => e.lx + e.lw / 2 + 16)
      );
      const height = Math.max(bottom + 44, ...linkList.map((e) => e.ly + e.lh / 2 + 16));
      return {
        kind: "paths",
        sc,
        card: top,
        nodes: list,
        links: linkList,
        frames,
        width,
        height,
        steps,
      };
    }

    /** A line between two boxes: down or up between rows, across within one, around what is in the way. */
    function route(e, list) {
      const A = e.a,
        B = e.b;
      const cxA = A.x + A.w / 2,
        cxB = B.x + B.w / 2;
      const between = (n) => n !== A && n !== B;
      let p0, p3, c1, c2;
      if (
        A.col === B.col &&
        Math.abs(A.row - B.row) > 1 &&
        list.some(
          (n) =>
            between(n) &&
            n.col === A.col &&
            n.row > Math.min(A.row, B.row) &&
            n.row < Math.max(A.row, B.row)
        )
      ) {
        const side = Math.max(A.x + A.w, B.x + B.w) + 46;
        p0 = [A.x + A.w, A.y + A.h / 2];
        p3 = [B.x + B.w, B.y + B.h / 2];
        c1 = [side, p0[1]];
        c2 = [side, p3[1]];
      } else if (B.row !== A.row) {
        const down = B.row > A.row;
        p0 = [cxA, down ? A.y + A.h : A.y];
        p3 = [cxB, down ? B.y : B.y + B.h];
        const dy = (p3[1] - p0[1]) * 0.55;
        c1 = [p0[0], p0[1] + dy];
        c2 = [p3[0], p3[1] - dy];
      } else {
        const right = B.x > A.x;
        const blocked = list.some(
          (n) =>
            between(n) &&
            n.row === A.row &&
            (right ? n.x > A.x && n.x < B.x : n.x < A.x && n.x > B.x)
        );
        if (blocked) {
          p0 = [cxA, A.y];
          p3 = [cxB, B.y];
          const lift = Math.min(A.y, B.y) - 62;
          c1 = [p0[0], lift];
          c2 = [p3[0], lift];
        } else {
          p0 = [right ? A.x + A.w : A.x, A.y + A.h / 2];
          p3 = [right ? B.x : B.x + B.w, B.y + B.h / 2];
          const dx = (p3[0] - p0[0]) * 0.5;
          c1 = [p0[0] + dx, p0[1]];
          c2 = [p3[0] - dx, p3[1]];
        }
      }
      e.d = `M${p0[0]},${p0[1]} C${c1[0]},${c1[1]} ${c2[0]},${c2[1]} ${p3[0]},${p3[1]}`;
      e.at = (t) => {
        const u = 1 - t;
        return [0, 1].map(
          (i) =>
            u * u * u * p0[i] + 3 * u * u * t * c1[i] + 3 * u * t * t * c2[i] + t * t * t * p3[i]
        );
      };
    }

    /**
     * Each line's label (its hand-offs, one row each) on its line where that covers no box or
     * other label: its middle first, then along it, then a little to the side, then further.
     */
    function placeLabels(links, list) {
      const hit = (a, b) =>
        a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + b.h && b.y < a.y + a.h;
      const taken = list.map((n) => ({ x: n.x - 6, y: n.y - 6, w: n.w + 12, h: n.h + 12 }));
      for (const e of links) {
        let h = 6;
        for (const r of e.rows) {
          r.lines = wrap(r.via, 12.5, 180, 500, 2);
          r.y = h;
          // a hand-off with nothing said about it still holds its number
          r.h = 6 + Math.max(1, r.lines.length) * 15;
          h += r.h;
        }
        e.lh = h + 4;
        const text = Math.max(...e.rows.map((r) => widest(r.lines, 12.5, 500)));
        // only numbers: a box just around them, not an empty pill beside them
        e.lw = text ? text + 42 : 30;
        const sy = e.lh / 2 + 5,
          sx = e.lw / 2 + 6;
        const offs = [];
        for (let i = -4; i <= 4; i++) for (let j = -2; j <= 2; j++) offs.push([j * sx, i * sy]);
        offs.sort((a, b) => Math.hypot(a[0] * 0.8, a[1]) - Math.hypot(b[0] * 0.8, b[1]));
        const along = [0.5, 0.4, 0.6, 0.3, 0.7, 0.22, 0.78].map(e.at);
        const tries = offs.flatMap((o) => along.map((p) => [p[0] + o[0], p[1] + o[1]]));
        let best = tries[0];
        for (const t of tries) {
          const r = { x: t[0] - e.lw / 2, y: t[1] - e.lh / 2, w: e.lw, h: e.lh };
          if (!taken.some((o) => hit(r, o))) {
            best = t;
            break;
          }
        }
        e.lx = best[0];
        e.ly = best[1];
        taken.push({ x: e.lx - e.lw / 2 - 3, y: e.ly - e.lh / 2 - 3, w: e.lw + 6, h: e.lh + 6 });
      }
    }

    // ── markup ──
    root.innerHTML = `
      <nav class="st-head" aria-label="Where you are" hidden>
        <span class="st-here run" title="What the run did, task by task">${svgIcon("play")}<span>The run</span></span>
        <button class="btn st-jump run" data-scen="0" title="The paths through the product this run's checks proved: open them to walk through each">${svgIcon("proof")}<span>Paths it proved</span><b class="st-count"></b>${svgIcon("chevron")}</button>
        <button class="st-back path" data-back title="Back to what the run did (Esc)">${svgIcon("chevron", ' style="transform:scaleX(-1)"')}<span>The run</span></button>
        <span class="st-sep path">/</span>
        <select class="st-pick path" aria-label="Path">${scen.map((s, i) => `<option value="${i}">${VERDICT_MARK[s.status]} ${esc(scenName(i))}</option>`).join("")}</select>
        <span class="st-of path">
          <button class="btn" data-path="-1" aria-label="Previous path">${svgIcon("chevron", ' style="transform:scaleX(-1)"')}</button>
          <span></span>
          <button class="btn" data-path="1" aria-label="Next path">${svgIcon("chevron")}</button>
        </span>
        ${openPath ? `<button class="btn st-onmap path" data-map title="See this path on the Map tab, across the whole product">${svgIcon("map")}<span>On the map</span></button>` : ""}
      </nav>
      <div class="st-canvas"></div>
      <div class="st-checks" hidden><ul></ul></div>
      <div class="st-ctl">
        <button class="btn" data-go="-1" aria-label="Previous step">${svgIcon("chevron", ' style="transform:scaleX(-1)"')}</button>
        <button class="btn st-next" data-go="1"><span>Start</span>${svgIcon("chevron")}</button>
        <div class="st-cap" aria-live="polite"><div class="st-who"></div><div class="st-what"></div><div class="st-how"></div></div>
        <div class="st-links"></div>
      </div>`;
    const $ = (s) => root.querySelector(s);

    // ── drawing ──
    function draw(keepView) {
      const before = S.svg ? S.aim || d3.zoomTransform(S.svg.node()) : null;
      if (S.svg) S.svg.interrupt(); // a pan still under way would read the size of a removed svg
      S.M = S.story === "exec" ? execModel() : pathsModel();
      const M = S.M;
      // where you are: the run, with the way to its paths; or a path, with the way back
      $(".st-head").hidden = !scen.length;
      root.querySelectorAll(".st-head .run").forEach((x) => (x.hidden = S.story !== "exec"));
      root.querySelectorAll(".st-head .path").forEach((x) => (x.hidden = S.story !== "paths"));
      $(".st-count").textContent =
        `${scen.filter((s) => s.status === "works").length}/${scen.length}`;
      $(".st-pick").value = String(S.si);
      $(".st-of span").textContent = `${S.si + 1} of ${scen.length}`;
      $("[data-path='-1']").disabled = S.si <= 0;
      $("[data-path='1']").disabled = S.si >= scen.length - 1;

      const box = $(".st-canvas");
      box.innerHTML = "";
      const svg = d3.select(box).append("svg").attr("class", `st-svg ${M.kind}`);
      const defs = svg.append("defs");
      for (const [id, cls] of [
        ["st-arrow", "st-tip"],
        ["st-arrow-now", "st-tip now"],
      ])
        defs
          .append("marker")
          .attr("id", id)
          .attr("viewBox", "0 0 10 10")
          .attr("refX", 9)
          .attr("refY", 5)
          .attr("markerWidth", 9)
          .attr("markerHeight", 9)
          .attr("markerUnits", "userSpaceOnUse")
          .attr("orient", "auto-start-reverse")
          .append("path")
          .attr("d", "M0,0 L10,5 L0,10 z")
          .attr("class", cls);
      const g = svg.append("g");
      S.aim = null;
      S.svg = svg;
      S.g = g;
      if (M.kind === "exec") drawExec(g, M);
      else drawPaths(g, M);

      // pan by dragging, scroll to move, ctrl + wheel to zoom
      S.zoom = d3
        .zoom()
        .scaleExtent([0.3, 2.2])
        .extent(() => [
          [0, 0],
          [box.clientWidth || 1, box.clientHeight || 1],
        ])
        .interpolate(d3.interpolate) // pan straight: the default zooms out on the way
        .filter((ev) => (ev.type === "wheel" ? ev.ctrlKey || ev.metaKey : !ev.button))
        // d3 steps 10× when Ctrl is held (for a pinch), and Ctrl is how this canvas zooms: a notch went 4×
        .wheelDelta((ev) => -ev.deltaY * (ev.deltaMode === 1 ? 0.05 : 0.0025))
        .on("zoom", (ev) => g.attr("transform", ev.transform));
      svg.call(S.zoom).on("dblclick.zoom", null);
      svg.on("wheel.pan", (ev) => {
        if (ev.ctrlKey || ev.metaKey) return;
        ev.preventDefault();
        const k = d3.zoomTransform(svg.node()).k;
        S.zoom.translateBy(svg, -ev.deltaX / k, -ev.deltaY / k);
      });
      if (keepView && before) svg.call(S.zoom.transform, before);
      else fitStory(false);
      show();
    }

    const icon = (sel, name, x, y, size) =>
      sel
        .append("path")
        .attr("class", "st-ico")
        .attr("d", iconPath(name) || iconPath("play"))
        .attr("transform", `translate(${x},${y}) scale(${size / 24})`);

    function drawExec(g, M) {
      drawCard(g, M.start, "start");

      // opened tasks' frames, outer first, so their own tasks draw over them
      const frames = M.all.filter((it) => it.open).sort((a, b) => a.depth - b.depth);
      for (const it of frames) {
        const fg = g
          .append("g")
          .attr("class", `st-node frame ${it.n.status}`)
          .attr("data-k", it.k)
          .attr("transform", `translate(${it.ax},${it.ay})`);
        fg.append("rect")
          .attr("class", "st-shape")
          .attr("width", it.w)
          .attr("height", it.h)
          .attr("rx", 12)
          .style("--hue", hue(it.n));
        fg.append("line")
          .attr("class", "st-rule")
          .attr("x1", 12)
          .attr("x2", it.w - 12)
          .attr("y1", it.head)
          .attr("y2", it.head);
        taskText(fg, it);
      }
      M.edges.forEach((e, i) =>
        g
          .append("path")
          .attr("class", "st-edge")
          .attr("data-i", i)
          .attr("d", e.d)
          .attr("marker-end", "url(#st-arrow)")
      );
      for (const it of M.all) {
        if (it.open) continue;
        const bg = g
          .append("g")
          .attr("class", `st-node box ${lookOf(it.n)}`)
          .attr("data-k", it.k)
          .attr("transform", `translate(${it.ax},${it.ay})`);
        bg.append("rect")
          .attr("class", "st-shape")
          .attr("width", it.w)
          .attr("height", it.h)
          .attr("rx", 10);
        taskText(bg, it);
      }
      drawCard(g, M.end, `end ${M.end.status}`);

      // the result card: its paths open themselves; the rest of it is the last step
      g.select(".st-node.end")
        .style("cursor", "pointer")
        .on("click", () => go(M.steps.length));
      g.selectAll(".st-node[data-k]")
        .style("cursor", "pointer")
        .on("click", function (ev) {
          if (ev.target.closest(".st-more")) return;
          go(+this.dataset.k);
        });
    }

    /** A task's icon, words and outcome; with its "N steps" toggle when it ran tasks of its own. */
    function taskText(sel, it) {
      const n = it.n;
      sel
        .append("rect")
        .attr("class", "st-tile")
        .attr("x", 12)
        .attr("y", 13)
        .attr("width", 28)
        .attr("height", 28)
        .attr("rx", 8)
        .style("--hue", hue(n));
      icon(sel, iconOf(n), 18, 19, 16).style("--hue", hue(n));
      it.lines.forEach((l, i) =>
        sel
          .append("text")
          .attr("class", "st-node-t")
          .attr("x", 50)
          .attr("y", 26 + i * 17)
          .text(l)
      );
      if (it.name)
        sel
          .append("text")
          .attr("class", "st-node-n")
          .attr("x", 50)
          .attr("y", it.nameY)
          .text(it.name);
      for (const c of it.chips) {
        const cg = sel
          .append("g")
          .attr("class", "st-chip")
          .attr("transform", `translate(${50 + c.x},${c.y})`);
        cg.append("rect").attr("width", c.w).attr("height", 18).attr("rx", 9);
        cg.append("text").attr("x", 8).attr("y", 12.5).text(c.text);
        if (c.text !== c.full) cg.append("title").text(c.full);
      }
      it.about.forEach((l, i) =>
        sel
          .append("text")
          .attr("class", "st-node-d")
          .attr("x", 50)
          .attr("y", it.aboutY + i * 15)
          .text(l)
      );
      drawProps(sel, it.props, 50);
      const my = it.metaY;
      const meta = sel.append("text").attr("class", "st-meta-t").attr("x", 50).attr("y", my);
      meta
        .append("tspan")
        .attr("class", `st-mark ${lookOf(n)}`)
        .text(`${MARK[lookOf(n)] || "–"} `);
      meta
        .append("tspan")
        .text(
          `${keptOn(n) ? "kept running" : n.idle ? "ran no steps" : fmtDur(n.duration)}${it.checks.length ? ` · ${plural(it.checks.length, "check")}` : ""}`
        );
      if (it.kids) {
        const label = it.open ? "Hide steps" : `${plural(it.kids, "step")} inside`;
        const w = measure(label, 11.5, 600) + 30;
        const mg = sel
          .append("g")
          .attr("class", `st-more${it.open ? " open" : ""}`)
          .attr("transform", `translate(${it.w - w - 10},${my - 14})`);
        mg.append("rect").attr("width", w).attr("height", 20).attr("rx", 10);
        mg.append("text").attr("x", 10).attr("y", 14).text(label);
        mg.append("path")
          .attr("d", it.open ? "M0,4 L4,0 L8,4" : "M0,0 L4,4 L8,0")
          .attr("transform", `translate(${w - 16},${it.open ? 8 : 8})`);
        mg.append("title").text(
          it.open ? "Fold its steps back in" : "Show the steps this task ran inside it"
        );
        mg.style("cursor", "pointer").on("click", (ev) => {
          ev.stopPropagation();
          toggle(n.id);
        });
      }
      sel
        .append("title")
        .text(
          `${it.title}${it.nameFull ? ` (${it.nameFull})` : ""}${aboutOf(n) ? `\n${aboutOf(n)}` : ""}\n${outcome(n)}`
        );
    }

    function drawPaths(g, M) {
      drawCard(g, M.card, "path");
      for (const f of M.frames) {
        const fg = g.append("g").attr("class", "st-frame");
        fg.append("rect")
          .attr("x", f.x)
          .attr("y", f.y)
          .attr("width", f.w)
          .attr("height", f.h)
          .attr("rx", 12);
        const t = fg
          .append("text")
          .attr("class", "st-frame-t")
          .attr("x", f.x + f.w / 2)
          .attr("y", f.y + 22)
          .attr("text-anchor", "middle")
          .text(f.place);
        if (f.desc) t.append("title").text(f.desc);
      }
      M.links.forEach((L, i) => {
        g.append("path")
          .attr("class", "st-edge")
          .attr("data-i", i)
          .attr("d", L.d)
          .attr("marker-end", L.fwd ? "url(#st-arrow)" : null)
          .attr("marker-start", L.back ? "url(#st-arrow)" : null);
      });
      for (const n of M.nodes) {
        const ng = g
          .append("g")
          .attr("class", `st-node ${n.kind}`)
          .attr("data-id", n.id)
          .attr("transform", `translate(${n.x},${n.y})`);
        const { w, h } = n;
        if (n.kind === "actor")
          ng.append("rect")
            .attr("class", "st-shape")
            .attr("width", w)
            .attr("height", h)
            .attr("rx", Math.min(h / 2, 22));
        else if (n.kind === "storage") {
          ng.append("path")
            .attr("class", "st-shape")
            .attr("d", `M0,8 A${w / 2},8 0 0 1 ${w},8 V${h - 8} A${w / 2},8 0 0 1 0,${h - 8} Z`);
          ng.append("path")
            .attr("class", "st-rim")
            .attr("d", `M0,8 A${w / 2},8 0 0 0 ${w},8`);
        } else if (n.kind === "environment")
          ng.append("path")
            .attr("class", "st-shape")
            .attr("d", `M10,0 H${w} L${w - 10},${h} H0 Z`);
        else
          ng.append("rect")
            .attr("class", "st-shape")
            .attr("width", w)
            .attr("height", h)
            .attr("rx", 8);
        const top = (h - (n.lines.length * 17 + (n.sub ? 16 : 0))) / 2 + 13;
        n.lines.forEach((l, i) =>
          ng
            .append("text")
            .attr("class", "st-node-t")
            .attr("x", w / 2)
            .attr("y", top + i * 17)
            .attr("text-anchor", "middle")
            .text(l)
        );
        if (n.sub)
          ng.append("text")
            .attr("class", "st-node-s")
            .attr("x", w / 2)
            .attr("y", top + n.lines.length * 17 + 1)
            .attr("text-anchor", "middle")
            .text(n.sub);
      }
      M.links.forEach((L, i) => {
        const lg = g
          .append("g")
          .attr("class", "st-label")
          .attr("data-i", i)
          .attr("transform", `translate(${L.lx - L.lw / 2},${L.ly - L.lh / 2})`);
        lg.append("rect").attr("width", L.lw).attr("height", L.lh).attr("rx", 10);
        for (const r of L.rows) {
          const rg = lg
            .append("g")
            .attr("class", "st-row")
            .attr("data-no", r.no)
            .attr("transform", `translate(0,${r.y})`);
          rg.append("circle")
            .attr("cx", 15)
            .attr("cy", 3 + 7.5)
            .attr("r", 8.5);
          rg.append("text")
            .attr("class", "st-label-n")
            .attr("x", 15)
            .attr("y", 3 + 11.5)
            .attr("text-anchor", "middle")
            .text(r.no);
          r.lines.forEach((l, j) =>
            rg
              .append("text")
              .attr("class", "st-label-t")
              .attr("x", 30)
              .attr("y", 3 + 11.5 + j * 15)
              .text(l)
          );
        }
      });
      g.selectAll(".st-row")
        .style("cursor", "pointer")
        .on("click", function () {
          go(+this.dataset.no - 1);
        });
    }

    /** The whole story when it still reads (scale ≥ 0.8); else its width, from the top. */
    function fitStory(animate) {
      const box = $(".st-canvas");
      const M = S.M;
      const W = box.clientWidth || 800,
        H = box.clientHeight || 600;
      const whole = Math.min(1, (W - 24) / M.width, (H - 16) / M.height);
      const fits = whole >= 0.8;
      const k = fits ? whole : Math.max(0.6, Math.min(1, (W - 24) / M.width));
      const t = d3.zoomIdentity
        .translate(
          Math.max(12, (W - M.width * k) / 2),
          fits ? Math.max(8, (H - M.height * k) / 2) : 8
        )
        .scale(k);
      S.aim = null;
      S.svg.interrupt();
      (animate ? S.svg.transition().duration(300) : S.svg).call(S.zoom.transform, t);
    }

    // ── stepping ──
    function show() {
      const M = S.M,
        n = M.steps.length,
        k = S.k,
        st = M.steps[k];
      const g = S.g;
      const stepping = k >= 0 && k < n;
      S.svg.classed("stepping", stepping);
      g.selectAll(".st-mover").remove();
      let path = null,
        back = false,
        focus = [];

      if (M.kind === "exec") {
        g.selectAll(".st-node[data-k]").each(function () {
          const i = +this.dataset.k;
          this.classList.toggle("now", i === k);
          this.classList.toggle("lit", i <= k || k >= n);
        });
        g.select(".st-node.end")
          .classed("now", k >= n)
          .classed("lit", k >= n || k < 0);
        g.selectAll(".st-edge").each(function () {
          const e = M.edges[+this.dataset.i];
          const to = e.to.kind === "end" ? n : e.to.k;
          this.classList.toggle("now", to === k);
          this.classList.toggle("lit", to <= k);
          this.setAttribute("marker-end", to === k ? "url(#st-arrow-now)" : "url(#st-arrow)");
        });
        const into = M.edges.find((e) => (e.to.kind === "end" ? n : e.to.k) === k);
        if (into) path = into.d;
        if (stepping) focus = [{ x: st.ax, y: st.ay, w: st.w, h: Math.min(st.h, st.head + 60) }];
        else if (k >= n) focus = [M.end];
      } else {
        const lit = new Set(M.steps.slice(0, k + 1).flatMap((s) => [s.a.id, s.b.id]));
        g.select(".st-node.card").classed("now", k >= n);
        g.selectAll(".st-node[data-id]").each(function () {
          this.classList.toggle("lit", lit.has(this.dataset.id));
          this.classList.toggle(
            "now",
            !!st && (st.a.id === this.dataset.id || st.b.id === this.dataset.id)
          );
        });
        const pastLinks = new Set(M.steps.slice(0, Math.max(0, k)).map((s) => s.link.i));
        g.selectAll(".st-edge").each(function () {
          const i = +this.dataset.i,
            L = M.links[i];
          const now = !!st && st.link === L;
          this.classList.toggle("now", now);
          this.classList.toggle("lit", pastLinks.has(i) || k >= n);
          if (L.fwd)
            this.setAttribute(
              "marker-end",
              now && !st.back ? "url(#st-arrow-now)" : "url(#st-arrow)"
            );
          if (L.back)
            this.setAttribute(
              "marker-start",
              now && st.back ? "url(#st-arrow-now)" : "url(#st-arrow)"
            );
        });
        g.selectAll(".st-label").each(function () {
          const i = +this.dataset.i;
          const now = !!st && st.link.i === i;
          this.classList.toggle("now", now);
          this.classList.toggle("lit", pastLinks.has(i) || k >= n);
          if (now) this.parentNode.appendChild(this);
        });
        g.selectAll(".st-row").each(function () {
          this.classList.toggle("now", !!st && +this.dataset.no === st.no);
        });
        if (st) {
          path = st.link.d;
          back = st.back;
          focus = [st.a, st.b];
        } else if (k >= n) focus = [M.card];
      }
      if (path && !reduce) {
        const dot = g.append("circle").attr("class", "st-mover").attr("r", 5.5);
        const am = dot
          .append("animateMotion")
          .attr("dur", "1.1s")
          .attr("repeatCount", "indefinite")
          .attr("path", path);
        if (back) am.attr("keyPoints", "1;0").attr("keyTimes", "0;1").attr("calcMode", "linear");
      }
      if (focus.length) centreOn(focus);
      caption();
      $("[data-go='-1']").disabled = k < 0;
      $(".st-next").disabled = k >= n;
      $(".st-next span").textContent = k < 0 ? "Start" : "Next";
    }

    /** The bar under the diagram: where we are, what happened, and what to open next. */
    function caption() {
      const M = S.M,
        n = M.steps.length,
        k = S.k,
        st = M.steps[k];
      const links = [];
      let who,
        what,
        how = "",
        checks = null,
        checksHead = "",
        broke = [];
      if (M.kind === "exec") {
        const a = run.assertions || { passed: 0, failed: 0 };
        if (k < 0) {
          who = `What ran · ${M.start.meta}`;
          what = STEP_HOW;
          how = scen.length
            ? `Or click any box. It ends with the ${plural(scen.length, "path")} it proved.`
            : "Or click any box.";
        } else if (k < n) {
          const parent = st.n.parent && st.n.parent.depth > 0 ? labelOf(st.n.parent) : "";
          who = `Step ${k + 1} of ${n}${parent ? ` · inside “${parent}”` : ""}`;
          what = st.title;
          how = `<span class="st-mark ${lookOf(st.n)}">${MARK[lookOf(st.n)] || "–"}</span> ${esc(outcome(st.n))}`;
          checks = st.checks;
          checksHead = checks.length
            ? `${checks.filter((c) => c.ok).length} of ${plural(checks.length, "check")} passed`
            : "";
          if (st.kids)
            links.push(
              `<button class="st-link" data-open="${esc(st.n.id)}">${svgIcon(st.open ? "up" : "down")}<span>${st.open ? "Hide its steps" : `Show its ${plural(st.kids, "step")}`}</span></button>`
            );
          for (const si of st.proved)
            links.push(
              `<button class="st-link" data-scen="${si}">${svgIcon("proof")}<span>Proves “${esc(scenName(si))}”</span></button>`
            );
          links.push(
            `<button class="st-link" data-node="${esc(st.n.id)}">${svgIcon("timeline")}<span>Open in the timeline</span></button>`
          );
        } else {
          who = "Result";
          what = run.ok
            ? "It passed."
            : model.root.status === "cancelled"
              ? "It was stopped before the end."
              : "It failed.";
          how = run.ok
            ? `Every task finished${a.passed ? ` and all ${plural(a.passed, "check")} held` : ""}.`
            : M.failedTask
              ? `“${esc(labelOf(M.failedTask))}” failed.`
              : "";
          checks = checksIn(model.root);
          checksHead = checks.length
            ? `${checks.filter((c) => c.ok).length} of ${plural(checks.length, "check")} passed`
            : "";
          if (M.failedTask)
            links.push(
              `<button class="st-link" data-node="${esc(M.failedTask.id)}">${svgIcon("timeline")}<span>Open the failure in the timeline</span></button>`
            );
          if (scen.length)
            links.push(
              `<button class="st-link" data-scen="0">${svgIcon("proof")}<span>Walk the paths it proved</span></button>`
            );
        }
      } else {
        const sc = M.sc;
        // the verdict is enough: only a check that failed is told, as what broke the path
        if (k < 0 || k >= n) broke = sc.evidence.filter((c) => !c.ok);
        if (k < 0) {
          who = `Path ${S.si + 1} of ${scen.length} · ${plural(n, "step")}`;
          what = STEP_HOW;
          how = sc.proofs.length
            ? "A path is one route through the product: who hands what to whom. Proven: a check in this run showed it works."
            : "A path is one route through the product: who hands what to whom. Nothing in this run checked this one.";
        } else if (k < n) {
          who = `Step ${k + 1} of ${n} · ${st.a.title} → ${st.b.title}`;
          what = cap(st.via);
        } else {
          who = "Result";
          what =
            sc.status === "works"
              ? "Proven: this path works."
              : sc.status === "broken"
                ? "Broken: a check on this path failed."
                : "Not proven: nothing in this run checked this path.";
          how = "";
        }
        // one way back to the run: the first task that checked this path
        const where = [
          ...new Set(
            sc.proofs
              .map((pr) => model.nodes.find((x) => x.v.path === pr.node))
              .filter((x) => x && x.parent)
              .map((x) => x.parent)
          ),
        ];
        if ((k < 0 || k >= n) && where.length)
          links.push(
            `<button class="st-link" data-exec="${esc(where[0].id)}" title="${esc(where.map(labelOf).join("\n"))}">${svgIcon("play")}<span>Checked in “${esc(labelOf(where[0]))}”${where.length > 1 ? ` +${where.length - 1}` : ""}</span></button>`
          );
        if ((k < 0 || k >= n) && openPath)
          links.push(
            `<button class="st-link" data-map>${svgIcon("map")}<span>See it on the map</span></button>`
          );
      }
      $(".st-who").textContent = who;
      $(".st-what").innerHTML = rich(cap(what));
      const bad = checks ? checks.filter((c) => !c.ok) : broke;
      const tog =
        checks && checks.length
          ? `<button class="st-tog" data-checks aria-expanded="${S.checks}">${esc(checksHead)} ${svgIcon(S.checks ? "up" : "down")}</button>`
          : "";
      $(".st-how").innerHTML =
        [how, tog].filter(Boolean).join(" · ") +
        (bad.length
          ? `<div class="st-bad">${bad
              .slice(0, 2)
              .map((c) => `✗ ${rich(cap(c.text))}`)
              .join("<br>")}</div>`
          : "");
      $(".st-links").innerHTML = [...new Set(links)].join("");
      const panel = $(".st-checks");
      panel.hidden = !(S.checks && checks && checks.length);
      if (!panel.hidden)
        $(".st-checks ul").innerHTML = checks
          .map(
            (c) =>
              `<li class="${c.ok ? "ok" : "bad"}${c.snap ? " snap" : ""}"><b>${c.snap ? "◎" : c.ok ? "✓" : "✗"}</b><span>${rich(cap(c.text))}</span></li>`
          )
          .join("");
    }

    /** Pan (keeping the zoom) so these boxes are in view, when they are not. */
    function centreOn(boxes) {
      const box = $(".st-canvas");
      // while a pan is under way, judge from where it is going, not from where it is now
      const t = S.aim || d3.zoomTransform(S.svg.node());
      const x0 = Math.min(...boxes.map((b) => b.ax ?? b.x)),
        x1 = Math.max(...boxes.map((b) => (b.ax ?? b.x) + b.w));
      const y0 = Math.min(...boxes.map((b) => b.ay ?? b.y)),
        y1 = Math.max(...boxes.map((b) => (b.ay ?? b.y) + b.h));
      const W = box.clientWidth,
        H = box.clientHeight;
      if (
        t.applyX(x0) >= 10 &&
        t.applyX(x1) <= W - 10 &&
        t.applyY(y0) >= 10 &&
        t.applyY(y1) <= H - 10
      )
        return;
      // the boxes' top in view when they are taller than the canvas (an opened task)
      const cy = y1 - y0 > H / t.k - 40 ? y0 - 20 / t.k + H / 2 / t.k : (y0 + y1) / 2;
      const next = d3.zoomIdentity
        .translate(W / 2 - ((x0 + x1) / 2) * t.k, H / 2 - cy * t.k)
        .scale(t.k);
      S.svg.interrupt();
      if (reduce) return S.svg.call(S.zoom.transform, next);
      S.aim = next;
      S.svg
        .transition()
        .duration(380)
        .on("end interrupt", () => {
          if (S.aim === next) S.aim = null;
        })
        .call(S.zoom.transform, next);
    }

    function go(k) {
      S.k = Math.max(-1, Math.min(S.M.steps.length, k));
      show();
    }
    /** Open or fold a task's own steps, staying on the step you were on. */
    function toggle(id) {
      const cur = S.M.steps[S.k];
      const curId = cur && cur.n ? cur.n.id : null;
      if (S.open.has(id)) {
        S.open.delete(id);
        for (const d of deep(model.byId.get(id))) S.open.delete(d.id);
      } else S.open.add(id);
      const k = S.k;
      draw(true);
      const i = S.M.steps.findIndex((s) => s.n.id === (curId || id));
      S.k = curId
        ? i >= 0
          ? i
          : S.M.steps.findIndex((s) => s.n.id === id)
        : k >= S.M.steps.length
          ? S.M.steps.length
          : -1;
      show();
      const it = S.M.steps.find((s) => s.n.id === id);
      if (it) centreOn([{ x: it.ax, y: it.ay, w: it.w, h: Math.min(it.h, 320) }]);
    }
    function openScenario(i) {
      if (S.story === "exec") S.runK = S.k;
      S.story = "paths";
      S.si = Math.max(0, Math.min(scen.length - 1, i));
      S.k = -1;
      draw();
    }
    /** Back to the run, on the step you left it from. */
    function backToRun() {
      S.story = "exec";
      S.k = S.runK ?? -1;
      draw();
    }
    /** Execution, opened down to this task, on its step. */
    function openExec(nodeId) {
      S.story = "exec";
      for (let p = model.byId.get(nodeId); p && p.parent && p.parent.depth > 0; p = p.parent)
        S.open.add(p.parent.id);
      S.k = -1;
      draw();
      go(S.M.steps.findIndex((s) => s.n.id === nodeId));
    }

    // ── controls ──
    root.addEventListener("click", (ev) => {
      const b = ev.target.closest("button");
      if (!b || !root.contains(b)) return;
      if (b.hasAttribute("data-back")) backToRun();
      else if (b.dataset.path) openScenario(S.si + +b.dataset.path);
      else if (b.dataset.go) go(S.k + +b.dataset.go);
      else if (b.hasAttribute("data-checks")) {
        S.checks = !S.checks;
        caption();
      } else if (b.dataset.open) toggle(b.dataset.open);
      else if (b.dataset.scen) openScenario(+b.dataset.scen);
      else if (b.dataset.exec) openExec(b.dataset.exec);
      else if (b.dataset.node) openNode(b.dataset.node);
      else if (b.hasAttribute("data-map") && openPath)
        openPath(scen[S.si].t.name, scen[S.si].p.name);
    });
    $(".st-pick").addEventListener("change", (ev) => openScenario(+ev.target.value));

    return {
      render() {
        if (!S.M) draw();
        else fitStory(false);
      },
      /** The header's zoom buttons and +/−: about the middle of the canvas. */
      zoomBy(by) {
        if (!S.svg) return;
        S.aim = null;
        S.svg.interrupt();
        S.svg
          .transition()
          .duration(reduce ? 0 : 200)
          .call(S.zoom.scaleBy, by);
      },
      fit() {
        if (S.svg) fitStory(true);
      },
      /** A key the Story tab takes while it shows: ←/→ (and ↑/↓) step, 0 fits, Esc leaves a path. */
      key(ev) {
        if (ev.target.closest && ev.target.closest("select, input, textarea")) return false;
        if (ev.key === "Escape" && S.story === "paths") backToRun();
        else if (ev.key === "ArrowRight" || ev.key === "ArrowDown") go(S.k + 1);
        else if (ev.key === "ArrowLeft" || ev.key === "ArrowUp") go(S.k - 1);
        else if (ev.key === "0") fitStory(true);
        else return false;
        ev.preventDefault();
        return true;
      },
    };
  };
})();
