/* omkit run report — the viewer. Runs in the browser against the JSON block the writer
 * inlined (`#omkit-data`) and the global `d3`. Plain script, no build step: the writer
 * reads this file and pastes it into report.html as-is. */
(function () {
  "use strict";

  const TIP_TAGS = 6; // tag chips a hover tooltip shows before "+N"
  const TREE_TAGS = 4; // …and a timeline tree row
  const ROW_H = 42;
  const BAR_Y = 6;
  const BAR_H = 20;

  // ── icons (24×24, stroked) ───────────────────────────────
  const ICON = {
    timeline: "M3 17l5-5 4 4 8-8M3 21h18",
    flow: "M4 4h7v6H4zM13 14h7v6h-7zM7.5 10v4h9v0M16.5 14v-1",
    map: "M12 3l9 5-9 5-9-5zM3 13l9 5 9-5M3 17.5l9 5 9-5",
    zoomIn: "M11 4a7 7 0 1 0 0 14 7 7 0 0 0 0-14zM20 20l-4-4M11 8v6M8 11h6",
    zoomOut: "M11 4a7 7 0 1 0 0 14 7 7 0 0 0 0-14zM20 20l-4-4M8 11h6",
    more: "M5 12h.01M12 12h.01M19 12h.01",
    close: "M6 6l12 12M18 6L6 18",
    chevron: "M9 6l6 6-6 6",
    play: "M8 5v14l11-7z",
    terminal: "M4 5h16v14H4zM7 9l3 3-3 3M12 15h5",
    globe: "M12 3a9 9 0 1 0 0 18 9 9 0 0 0 0-18zM3 12h18M12 3c3 3 3 15 0 18M12 3c-3 3-3 15 0 18",
    window: "M3 5h18v14H3zM3 9h18M6 7h.01M9 7h.01",
    pulse: "M3 12h4l2-5 4 10 2-5h6",
    cursor: "M5 3l14 7-6 2-2 6z",
    box: "M12 3l8 4.5v9L12 21l-8-4.5v-9zM4 7.5l8 4.5 8-4.5M12 12v9",
    camera: "M4 8h3l2-3h6l2 3h3v11H4zM12 10a3.5 3.5 0 1 0 0 7 3.5 3.5 0 0 0 0-7z",
    file: "M6 3h8l4 4v14H6zM14 3v4h4",
    check: "M5 12l4 4 10-10",
    proof: "M12 3l8 3v6c0 4.5-3.5 8-8 9-4.5-1-8-4.5-8-9V6zM8.5 12l2.5 2.5 4.5-5",
    circle: "M12 5a7 7 0 1 0 0 14 7 7 0 0 0 0-14z",
    x: "M6 6l12 12M18 6L6 18",
    alert: "M12 4l9 16H3zM12 10v4M12 17h.01",
    root: "M12 8a4 4 0 1 0 0 8 4 4 0 0 0 0-8zM12 2v3M12 19v3M2 12h3M19 12h3",
    chat: "M4 5h16v11H9l-5 4z",
    flask: "M9 3h6M10 3v6l-5 9a2 2 0 0 0 2 3h10a2 2 0 0 0 2-3l-5-9V3",
    braces:
      "M8 4c-2 0-3 1-3 3v2c0 1-1 2-2 3 1 1 2 2 2 3v2c0 2 1 3 3 3M16 4c2 0 3 1 3 3v2c0 1 1 2 2 3-1 1-2 2-2 3v2c0 2-1 3-3 3",
    image: "M4 5h16v14H4zM4 16l5-5 4 4 2-2 5 5M15 9h.01",
    sun: "M12 8a4 4 0 1 0 0 8 4 4 0 0 0 0-8zM12 2v2M12 20v2M4.9 4.9l1.4 1.4M17.7 17.7l1.4 1.4M2 12h2M20 12h2M4.9 19.1l1.4-1.4M17.7 6.3l1.4-1.4",
    download: "M12 4v11M7 10l5 5 5-5M5 20h14",
    copy: "M9 9h11v11H9zM5 15V4h11",
    stop: "M6 6h12v12H6z",
    info: "M12 3a9 9 0 1 0 0 18 9 9 0 0 0 0-18zM12 11v5M12 8h.01",
    locate:
      "M12 5a7 7 0 1 0 0 14 7 7 0 0 0 0-14zM12 2v3M12 19v3M2 12h3M19 12h3M12 10.5a1.5 1.5 0 1 0 0 3 1.5 1.5 0 0 0 0-3z",
    code: "M8 7l-5 5 5 5M16 7l5 5-5 5",
    external: "M14 4h6v6M20 4l-9 9M18 14v6H4V6h6",
    eye: "M2 12s3.5-7 10-7 10 7 10 7-3.5 7-10 7S2 12 2 12zM12 9a3 3 0 1 0 0 6 3 3 0 0 0 0-6z",
    eyeOff:
      "M3 3l18 18M10.6 5.1A10 10 0 0 1 12 5c6.5 0 10 7 10 7a17 17 0 0 1-2.9 3.9M6.6 6.6C3.9 8.4 2 12 2 12s3.5 7 10 7a9.7 9.7 0 0 0 5.4-1.6M9.9 9.9a3 3 0 0 0 4.2 4.2",
  };
  const svgIcon = (name, extra) =>
    `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"${
      extra || ""
    }><path d="${ICON[name]}"/></svg>`;

  // Hue means one thing in each view: which top-level action (timeline, flow) or which path
  // (map). Everything else is neutral, or a status: --ok, --fail, --cancel. The order is what
  // keeps neighbours apart for colour-blind readers: don't shuffle it.
  const PALETTE = ["--p1", "--p2", "--p3", "--p4", "--p5", "--p6", "--p7"];
  const css = (v) => getComputedStyle(document.documentElement).getPropertyValue(v).trim();

  const MARK = {
    event: { color: "--text-3", icon: "check", label: "Process event" },
    snapshot: { color: "--text-2", icon: "camera", label: "Snapshot" },
    artifact: { color: "--text-2", icon: "file", label: "Artifact" },
    pass: { color: "--ok", icon: "check", label: "Assertion passed" },
    fail: { color: "--fail", icon: "alert", label: "Assertion failed" },
    error: { color: "--fail", icon: "x", label: "Error" },
    cancel: { color: "--cancel", icon: "stop", label: "Cancelled" },
    lifecycle: { color: "--text-2", icon: "play", label: "Lifecycle" },
    run: { color: "--text-3", icon: "root", label: "Run" },
    link: { color: "--text-3", icon: "flow", label: "Link" },
  };

  // ── formatting ───────────────────────────────────────────
  const fmtDur = (ms) => {
    if (!isFinite(ms)) return "–";
    if (ms < 1000) return `${Math.round(ms)}ms`;
    if (ms < 10000) return `${(ms / 1000).toFixed(1)}s`;
    if (ms < 60000) return `${(ms / 1000).toFixed(1)}s`;
    const m = Math.floor(ms / 60000);
    const s = Math.round((ms % 60000) / 1000);
    return `${m}m ${String(s).padStart(2, "0")}s`;
  };
  const fmtRel = (ms) => `+${fmtDur(Math.max(0, ms)).replace(/^0ms$/, "0ms")}`;
  const pad2 = (n) => String(n).padStart(2, "0");
  const fmtDate = (ts) => {
    const d = new Date(ts);
    return `${d.getFullYear()}-${pad2(d.getMonth() + 1)}-${pad2(d.getDate())} ${pad2(d.getHours())}:${pad2(d.getMinutes())}:${pad2(d.getSeconds())}`;
  };
  const fmtSize = (b) =>
    b < 1024
      ? `${b} B`
      : b < 1048576
        ? `${Math.round(b / 1024)} KB`
        : `${(b / 1048576).toFixed(1)} MB`;
  const fmtTick = (ms) => {
    if (ms === 0) return "0s";
    const a = Math.abs(ms);
    if (a < 1000) return `${Math.round(ms)}ms`;
    if (a < 60000) return `${+(ms / 1000).toFixed(a < 10000 ? 2 : 1)}s`;
    return `${Math.floor(ms / 60000)}m${pad2(Math.round((ms % 60000) / 1000))}s`;
  };
  const esc = (s) =>
    String(s).replace(
      /[&<>"']/g,
      (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]
    );
  /** A description key as a label: `docsUrl` / `docs-url` / `docs_url` → `Docs url`. */
  const propLabel = (key) => {
    const words = String(key)
      .replace(/([a-z0-9])([A-Z])/g, "$1 $2")
      .replace(/[-_]+/g, " ")
      .trim()
      .toLowerCase();
    return words.charAt(0).toUpperCase() + words.slice(1);
  };
  /**
   * Key/value rows for a `.describe(…)`: the summary, then every further prop in the order it
   * was written. A list reads as its items joined; a web address becomes a link.
   */
  const descriptionRows = (d) =>
    Object.entries(d)
      .filter(([, v]) => v !== undefined && v !== null && v !== "")
      .sort(([a], [b]) => (a === "summary" ? -1 : b === "summary" ? 1 : 0))
      .map(([k, v]) => {
        const text = Array.isArray(v) ? v.join(", ") : String(v);
        const value = /^https?:\/\/\S+$/.test(text)
          ? `<a href="${esc(text)}" target="_blank" rel="noopener">${esc(text)}</a>`
          : esc(text);
        return `<div class="k">${esc(propLabel(k))}</div><div class="v">${value}</div>`;
      })
      .join("");
  const basename = (p) => String(p).split(/[\\/]/).pop();
  const fileUrl = (p) =>
    "file:///" +
    String(p)
      .replace(/\\/g, "/")
      .replace(/^\/+/, "")
      .split("/")
      .map(encodeURIComponent)
      .join("/")
      .replace(/^([A-Za-z])%3A/, "$1:");
  const editorUrl = (site) => {
    const m = /^(.*):(\d+)$/.exec(site);
    const file = (m ? m[1] : site).replace(/\\/g, "/");
    return `vscode://file/${file.replace(/^\/+/, "")}${m ? ":" + m[2] : ""}`;
  };
  const json = (v) => {
    try {
      return JSON.stringify(v, null, 2);
    } catch {
      return String(v);
    }
  };

  // ── model ────────────────────────────────────────────────
  function buildModel(data) {
    const run = data.run;
    const t0 = run.startedAt;
    const nodes = [];
    const byId = new Map();
    let tEnd = run.endedAt || t0;
    let topIndex = 0;
    (function walk(v, parent, depth, branch) {
      const isTop = depth === 1;
      const b = depth === 0 ? 0 : isTop ? topIndex++ % PALETTE.length : branch;
      const n = {
        v,
        id: v.id,
        name: v.name,
        parent,
        depth,
        branch: depth === 0 ? -1 : b,
        children: [],
        status: ["ok", "failed", "cancelled"].includes(v.status)
          ? v.status
          : v.endedAt
            ? v.status
            : "running",
        startAbs: v.startedAt || t0,
        endAbs: v.endedAt || 0,
        entries: [],
        marks: [],
      };
      nodes.push(n);
      byId.set(n.id, n);
      if (parent) parent.children.push(n);
      if (n.endAbs > tEnd) tEnd = n.endAbs;
      for (const c of v.children || []) walk(c, n, depth + 1, b);
    })(run.root, null, 0, 0);

    for (const e of data.entries) if (e.ts > tEnd) tEnd = e.ts;
    for (const n of nodes) {
      if (!n.endAbs) n.endAbs = tEnd;
      n.start = n.startAbs - t0;
      n.end = Math.max(n.start, n.endAbs - t0);
      n.duration = n.v.duration || n.end - n.start;
    }

    const items = [];
    const runEntries = [];
    for (const e of data.entries) {
      if (e.level === "child" || e.level === "tag") continue;
      const kind = kindOf(e);
      const item = {
        idx: items.length,
        e,
        kind,
        t: e.ts - t0,
        label: labelOf(e, kind),
        node: byId.get(e.nodeId) || null,
      };
      items.push(item);
      if (item.node) {
        item.node.entries.push(item);
        if (kind !== "info" && kind !== "lifecycle" && kind !== "link") item.node.marks.push(item);
      } else runEntries.push(item);
    }

    const assets = new Map();
    const gallery = [];
    for (const f of data.files) {
      gallery.push({
        type: "file",
        f,
        name: f.name,
        t: f.ts ? f.ts - t0 : null,
        node: f.nodeId ? byId.get(f.nodeId) || null : null,
        image: f.mime.startsWith("image/") && !!f.asset,
      });
    }
    for (const s of data.snapshots) {
      gallery.push({
        type: "snapshot",
        s,
        name: s.name,
        t: s.ts - t0,
        node: byId.get(s.nodeId) || null,
        image: false,
      });
    }
    gallery.sort((a, b) => (a.t ?? Infinity) - (b.t ?? Infinity));
    // Let a mark find its gallery item (snapshot by file, artifact by file).
    const galleryByFile = new Map();
    for (const g of gallery)
      galleryByFile.set(String(g.type === "file" ? g.f.file : g.s.file).toLowerCase(), g);
    for (const it of items) {
      if (it.kind === "snapshot" || it.kind === "artifact") {
        const i = it.e.message.lastIndexOf(" → ");
        if (i >= 0) it.gallery = galleryByFile.get(it.e.message.slice(i + 3).toLowerCase()) || null;
      }
    }

    // cross-node interactions, recorded on their target: who waited on, cancelled, or called into whom
    const links = [];
    for (const it of items) {
      const l = it.kind === "link" && it.node && it.e.link;
      const from = l && byId.get(l.from);
      if (!from) continue;
      links.push({
        item: it,
        op: l.op,
        from,
        to: it.node,
        t: it.t,
        t0: it.t - (l.ms || 0),
        key: l.key || "",
        ms: l.ms,
        outcome: l.outcome || "",
        site: l.site || "",
      });
    }
    // …drawn as a point on the row of the action that made it: what it did, when it did it
    for (const l of links) {
      l.label = linkLabel(l);
      l.from.marks.push({
        idx: l.item.idx,
        e: l.item.e,
        kind: "link",
        t: l.t,
        label: l.label,
        node: l.from,
        link: l,
      });
    }
    for (const l of links) l.from.marks.sort((a, b) => a.t - b.t);

    const asserts = items.filter((i) => i.kind === "pass" || i.kind === "fail");
    const errors = collectErrors(items, nodes, run, tEnd - t0);
    const errorsBy = new Map();
    const errPath = new Set();
    for (const e of errors) {
      if (!e.node) continue;
      errorsBy.set(e.node, (errorsBy.get(e.node) || 0) + 1);
      for (let p = e.node.parent; p; p = p.parent) errPath.add(p.id);
    }
    const errNodes = new Set([...errorsBy.keys()].map((n) => n.id));
    return {
      errors,
      errorsBy,
      errNodes,
      errPath,
      data,
      run,
      t0,
      span: Math.max(1, tEnd - t0),
      nodes,
      byId,
      root: nodes[0],
      items,
      links,
      runEntries,
      gallery,
      asserts,
      assets,
      asset(id) {
        if (!assets.has(id)) {
          const el = document.getElementById(id);
          assets.set(id, el ? `data:${el.dataset.mime};base64,${el.textContent.trim()}` : "");
        }
        return assets.get(id);
      },
    };
  }

  /**
   * Everything that went wrong, in time order, as three kinds:
   * - `failure` — an action threw: its error (with stack), one per failed node;
   * - `assert`  — a failed `assert(…)`;
   * - `output`  — error output (stderr, console.error). A process's consecutive lines arrive as
   *   separate entries; lines from one source within a short gap are one block, so a stack
   *   trace reads as one error rather than thirty.
   */
  function collectErrors(items, nodes, run, span) {
    const out = [];
    const open = new Map(); // `${nodeId}\0${source}` → the output block still accepting lines
    for (const it of items) {
      if (it.kind === "fail") {
        out.push({
          type: "assert",
          node: it.node,
          t: it.t,
          title: it.label,
          text: it.e.message,
          items: [it],
        });
      } else if (it.kind === "error" && it.e.source === "error") {
        out.push({
          type: "failure",
          node: it.node,
          t: it.t,
          title: firstLine(it.e.message),
          text: it.e.message,
          items: [it],
        });
      } else if (it.kind === "error") {
        const key = `${it.e.nodeId}\0${it.e.source}`;
        const block = open.get(key);
        if (block && it.t - block.tEnd <= 300) {
          block.lines.push(it.e.message);
          block.items.push(it);
          block.tEnd = it.t;
          block.text = block.lines.join("\n");
          continue;
        }
        const fresh = {
          type: "output",
          node: it.node,
          t: it.t,
          tEnd: it.t,
          source: it.e.source,
          title: firstLine(it.e.message),
          lines: [it.e.message],
          text: it.e.message,
          items: [it],
        };
        open.set(key, fresh);
        out.push(fresh);
      }
    }
    // a failure the verdict holds but no node logged (e.g. the body threw outside any action)
    for (const f of run.failures || []) {
      const n =
        nodes.find((x) => x.v.path === f.action || x.id === f.action || x.name === f.action) ||
        null;
      if (out.some((e) => e.type === "failure" && e.node === n)) continue;
      // a failed assert is already its own entry; the verdict just lists it again as a fault
      if (out.some((e) => e.type === "assert" && e.node === n && String(f.error).includes(e.title)))
        continue;
      out.push({
        type: "failure",
        node: n,
        t: n ? n.end : span,
        title: firstLine(f.error),
        text: f.error,
        items: [],
      });
    }
    out.sort((a, b) => a.t - b.t);
    out.forEach((e, i) => (e.idx = i));
    return out;
  }
  /** A link's short label, as its point or chip shows it. */
  function linkLabel(l) {
    if (l.op === "once") return `waited ${l.key}`;
    if (l.op === "cancel") return `cancel ${displayName(l.to)}`;
    return `${displayName(l.to)}.${l.key}()`;
  }
  function firstLine(s) {
    return String(s).split("\n")[0];
  }
  function kindOf(e) {
    if (e.level === "link") return "link";
    if (e.level === "assert") return e.message.startsWith("⊭") ? "fail" : "pass";
    if (e.level === "snapshot") return "snapshot";
    if (e.level === "artifact") return "artifact";
    if (e.level === "error") return "error";
    if (e.level === "run") return "run";
    if (e.level === "event" && e.source === "cancel") return "cancel";
    if (e.level === "event" && e.source === "lifecycle") return "lifecycle";
    if (e.level === "event") return "event";
    return "info";
  }

  function labelOf(e, kind) {
    const m = e.message;
    if (kind === "snapshot" || kind === "artifact") {
      const i = m.lastIndexOf(" → ");
      return i >= 0 ? m.slice(0, i) : m;
    }
    if (kind === "pass" || kind === "fail") return m.replace(/^[⊨⊭]\s*(pass|FAIL)\s*·\s*/, "");
    if (kind === "error") return m.split("\n")[0];
    if (kind === "event") {
      // Command events repeat their source as a prefix — drop it.
      let s = m.startsWith(e.source + " · ") ? m.slice(e.source.length + 3) : m;
      s = s.split(" · ")[0];
      return s;
    }
    return m;
  }

  // ── app ──────────────────────────────────────────────────
  function App(model) {
    const app = document.getElementById("app");
    const state = {
      view: "timeline",
      selected: model.root.id,
      collapsed: new Set(),
      zoom: d3.zoomIdentity,
      detailOpen: new Set(["errors"]), // details-panel sections left open
      errFilter: "all",
      errHl: false,
      errOpen: new Set(),
      lowerTab: "snapshots",
      filter: "",
      pin: null,
      trajFocus: null, // the one path picked on the Map tab, by name; null draws them all
      nodeFocus: null, // …or a node, by id (every placement of it)
      boundaryFocus: null, // …or a boundary, by name
      mapZoom: null,
    };
    // Only the om itself starts open: its top-level actions are listed, each one collapsed.
    for (const n of model.nodes) if (n.depth >= 1 && n.children.length) state.collapsed.add(n.id);

    app.innerHTML = shellHtml(model);
    const el = {
      main: app.querySelector(".main"),
      timeline: app.querySelector(".timeline"),
      head: app.querySelector(".tl-head"),
      axis: app.querySelector(".tl-head svg"),
      body: app.querySelector(".tl-body"),
      tree: app.querySelector(".tree"),
      chart: app.querySelector(".chart"),
      flow: app.querySelector(".flow-view"),
      map: app.querySelector(".map-view"),
      details: app.querySelector(".details"),
      lower: app.querySelector(".lower"),
      windowSel: app.querySelector("#window"),
    };
    const tip = document.createElement("div");
    tip.className = "tip";
    tip.hidden = true;
    document.body.appendChild(tip);

    let W = 600; // chart pixel width
    let baseX = d3.scaleLinear();
    const xz = () => state.zoom.rescaleX(baseX);

    // ── header controls ──
    app
      .querySelectorAll("[data-view]")
      .forEach((b) => b.addEventListener("click", () => setView(b.dataset.view)));
    app.querySelector("#zin").addEventListener("click", () => zoomBy(1.6));
    app.querySelector("#zout").addEventListener("click", () => zoomBy(1 / 1.6));
    app.querySelector("#fit").addEventListener("click", fit);
    el.windowSel.addEventListener("change", () => {
      const ms = +el.windowSel.value;
      if (!ms) return fit();
      const [d0] = xz().domain();
      zoomToDomain(Math.max(0, d0), Math.max(0, d0) + ms);
    });
    app.querySelector("#more").addEventListener("click", (ev) => openMenu(ev.currentTarget));
    const goErrors = app.querySelector("#go-errors");
    if (goErrors) goErrors.addEventListener("click", () => openErrors(true));
    const info = app.querySelector("#om-info");
    info.addEventListener("mouseenter", (ev) => showTip(ev, omTip(), true));
    info.addEventListener("mousemove", (ev) => moveTip(ev));
    info.addEventListener("mouseleave", hideTip);
    info.addEventListener("click", () => select(model.root.id));
    const legendBtn = app.querySelector("#legend-btn");
    const legend = app.querySelector("#legend");
    const toggleLegend = (open) => {
      legend.hidden = !open;
      legendBtn.setAttribute("aria-expanded", String(open));
      legendBtn.classList.toggle("active", open);
    };
    legendBtn.addEventListener("click", () => toggleLegend(legend.hidden));
    document.addEventListener("mousedown", (e) => {
      if (!legend.hidden && !legend.contains(e.target) && !legendBtn.contains(e.target))
        toggleLegend(false);
    });
    document.addEventListener(
      "keydown",
      (e) => e.key === "Escape" && !legend.hidden && toggleLegend(false)
    );

    // ── zoom behaviours ──
    const chartZoom = d3
      .zoom()
      .scaleExtent([1, 5000])
      .filter((e) =>
        e.type === "wheel" ? e.ctrlKey || e.metaKey : !e.button && e.type !== "dblclick"
      )
      .on("zoom", (e) => onZoom(e.transform));
    const flowZoom = d3
      .zoom()
      .scaleExtent([0.1, 4])
      .on("zoom", (e) => flowG && flowG.attr("transform", e.transform));

    function activeZoom() {
      return { z: chartZoom, sel: d3.select(el.chart).select("svg") };
    }
    function onZoom(t) {
      state.zoom = t;
      redrawX();
    }
    function zoomBy(k) {
      if (state.view === "map")
        return d3.select(el.map).select("svg").transition().duration(200).call(mapZoom.scaleBy, k);
      if (state.view === "flow")
        return d3
          .select(el.flow)
          .select("svg")
          .transition()
          .duration(200)
          .call(flowZoom.scaleBy, k);
      const { z, sel } = activeZoom();
      const [cx] = state.pin != null ? [xz()(state.pin)] : [W / 2];
      sel.transition().duration(200).call(z.scaleBy, k, [cx, 0]);
    }
    function fit() {
      if (state.view === "flow") return fitFlow();
      if (state.view === "map") return fitMap();
      const { z, sel } = activeZoom();
      sel.transition().duration(250).call(z.transform, d3.zoomIdentity);
    }
    function zoomToDomain(a, b) {
      const x0 = baseX(a);
      const x1 = baseX(b);
      if (!(x1 > x0)) return;
      const k = Math.max(1, W / (x1 - x0));
      const t = d3.zoomIdentity.scale(k).translate(-x0, 0);
      const { z, sel } = activeZoom();
      sel.call(z.transform, t);
    }

    // ── layout ──
    function measure() {
      const sb = el.body.offsetWidth - el.body.clientWidth;
      el.head.style.paddingRight = `${sb}px`;
      W = Math.max(200, el.chart.clientWidth);
      const span = model.span;
      baseX = d3
        .scaleLinear()
        .domain([-span * 0.01, span * 1.015])
        .range([0, W]);
      chartZoom
        .translateExtent([
          [0, -1e6],
          [W, 1e6],
        ])
        .extent([
          [0, 0],
          [W, 1],
        ]);
    }

    function setView(v) {
      // the Map tab has panels of its own: the paths to pick from at the right, the picked one below
      const panels = (state.view === "map") !== (v === "map");
      state.view = v;
      app
        .querySelectorAll("[data-view]")
        .forEach((b) => b.classList.toggle("active", b.dataset.view === v));
      el.body.hidden = v !== "timeline";
      el.head.hidden = v !== "timeline";
      el.timeline.classList.toggle("is-flow", v === "flow");
      el.timeline.classList.toggle("is-map", v === "map");
      el.flow.hidden = v !== "flow";
      el.map.hidden = v !== "map";
      el.windowSel.disabled = v !== "timeline";
      renderAll();
      if (panels) {
        closeCode();
        renderDetails();
        renderLower();
      }
    }

    // ── tree + timeline ──
    function visible() {
      const out = [];
      (function walk(n) {
        out.push(n);
        if (!state.collapsed.has(n.id)) n.children.forEach(walk);
      })(model.root);
      return out;
    }

    function renderTree(rows) {
      el.tree.innerHTML = rows.map((n) => treeRowHtml(n)).join("");
      el.tree.querySelectorAll(".row").forEach((r) => {
        const n = model.byId.get(r.dataset.id);
        r.addEventListener("click", (ev) => {
          if (ev.target.closest(".twist")) {
            toggle(n);
            return;
          }
          select(n.id);
        });
        r.addEventListener("dblclick", () => focusNode(n));
        r.addEventListener("mouseenter", (ev) => showTip(ev, nodeTip(n), true, 280));
        r.addEventListener("mousemove", (ev) => moveTip(ev));
        r.addEventListener("mouseleave", hideTip);
      });
    }
    function treeRowHtml(n) {
      const guides = Array.from({ length: n.depth }, () => '<span class="guide"></span>').join("");
      const open = !state.collapsed.has(n.id);
      const twist = n.children.length
        ? `<button class="twist ${open ? "open" : ""}" aria-label="${open ? "Collapse" : "Expand"}">${svgIcon("chevron")}</button>`
        : '<span class="twist"></span>';
      const color = colorOf(n);
      const tags = chipsHtml(n.v.tags, TREE_TAGS, 18);
      return `<div class="row ${state.selected === n.id ? "selected" : ""}" data-id="${esc(n.id)}">
        <div class="name" style="padding-left:${n.depth ? 4 : 10}px">${guides}${twist}
          <span class="icon" style="color:${color};background:${alpha(color, 0.16)}">${svgIcon(iconOf(n))}</span>
          <span class="lines">
            <span class="l1"><span class="label">${labelHtml(n)}</span>${
              model.errorsBy.get(n)
                ? `<span class="errbadge" title="${model.errorsBy.get(n)} error${model.errorsBy.get(n) > 1 ? "s" : ""}">${model.errorsBy.get(n)}</span>`
                : ""
            }</span>
            <span class="l2">${tags}<span class="meta"><span class="st"><span class="dot ${n.status}"></span>${esc(n.status)}</span><span class="sep">·</span><span class="du">${fmtDur(n.duration)}</span></span></span>
          </span>
        </div>
      </div>`;
    }
    function toggle(n) {
      if (state.collapsed.has(n.id)) state.collapsed.delete(n.id);
      else state.collapsed.add(n.id);
      renderTimeline();
    }

    let chartSvg = null;
    let rowsNow = [];
    function renderTimeline() {
      rowsNow = visible();
      renderTree(rowsNow);
      const H = rowsNow.length * ROW_H + 8;
      d3.select(el.chart).selectAll("svg").remove();
      chartSvg = d3
        .select(el.chart)
        .append("svg")
        .attr("width", W)
        .attr("height", H)
        .on("mousemove", (ev) => moveCursor(d3.pointer(ev)[0]))
        .on("mouseleave", () => moveCursor(null));
      chartSvg.append("g").attr("class", "grid");
      chartSvg.append("g").attr("class", "links");
      chartSvg.append("g").attr("class", "xwires");
      chartSvg.append("g").attr("class", "rows");
      chartSvg
        .append("line")
        .attr("class", "pin")
        .attr("stroke", css("--accent"))
        .attr("stroke-width", 1.5)
        .attr("y1", 0)
        .attr("y2", H);
      chartSvg
        .append("line")
        .attr("class", "cursor")
        .attr("y1", 0)
        .attr("y2", H)
        .attr("visibility", "hidden");
      chartSvg.call(chartZoom).call(chartZoom.transform, state.zoom);
      redrawX();
    }

    function redrawX() {
      const x = xz();
      updateAxis(x);
      updateWindowLabel(x);
      if (state.view === "timeline" && chartSvg) drawRows(x);
    }

    function drawRows(x) {
      const H = rowsNow.length * ROW_H + 8;
      const ticks = x.ticks(Math.max(2, Math.floor(W / 90)));
      chartSvg
        .select(".grid")
        .selectAll("line")
        .data(ticks)
        .join("line")
        .attr("x1", (d) => x(d))
        .attr("x2", (d) => x(d))
        .attr("y1", 0)
        .attr("y2", H);
      const index = new Map(rowsNow.map((n, i) => [n.id, i]));
      // parent → child elbows
      const links = rowsNow.filter((n) => n.parent && index.has(n.parent.id));
      chartSvg
        .select(".links")
        .selectAll("path")
        .data(links, (n) => n.id)
        .join("path")
        .attr("class", "link")
        .attr("d", (n) => {
          const pi = index.get(n.parent.id);
          const ci = index.get(n.id);
          const cx = x(n.start);
          const px = Math.max(x(n.parent.start) + 6, cx - 12);
          const py = pi * ROW_H + BAR_Y + BAR_H;
          const cy = ci * ROW_H + BAR_Y + BAR_H / 2;
          return `M${px},${py}V${cy - 4}Q${px},${cy} ${px + 4},${cy}H${cx}`;
        });

      const g = chartSvg
        .select(".rows")
        .selectAll("g.r")
        .data(rowsNow, (n) => n.id)
        .join((enter) => {
          const r = enter.append("g").attr("class", "r");
          // A transparent target spanning the bar *and* its label, so a 2px bar is still hoverable.
          r.append("rect")
            .attr("class", "hit")
            .attr("y", BAR_Y - 4)
            .attr("height", BAR_H + 8);
          r.append("rect")
            .attr("class", "bar")
            .attr("rx", 7)
            .attr("y", BAR_Y)
            .attr("height", BAR_H);
          r.append("text")
            .attr("class", "bar-label")
            .attr("y", BAR_Y + BAR_H / 2 + 4);
          r.append("g").attr("class", "marks");
          const cb = r.append("g").attr("class", "code-btn src");
          cb.append("circle").attr("r", 9);
          cb.append("text").attr("text-anchor", "middle").attr("y", 3.5).text("<>");
          return r;
        })
        .attr("transform", (_n, i) => `translate(0,${i * ROW_H})`)
        .classed("sel", (n) => n.id === state.selected);

      g.select("rect.bar")
        .attr("x", (n) => x(n.start))
        .attr("width", (n) => Math.max(3, x(n.end) - x(n.start)))
        .attr("fill", (n) => colorOf(n))
        .attr("fill-opacity", (n) => (n.status === "cancelled" ? 0.55 : 1))
        .attr("stroke", (n) => (n.status === "failed" ? css("--fail") : null))
        .attr("stroke-width", (n) => (n.status === "failed" ? 2 : null))
        .attr("stroke-dasharray", (n) => (n.status === "cancelled" ? "4 3" : null))
        .classed("selected", (n) => n.id === state.selected)
        .call(bindNode);

      g.select("text.bar-label").each(function (n) {
        const t = d3.select(this);
        const x0 = x(n.start);
        const w = x(n.end) - x0;
        const text = `${boxLabel(n)} (${fmtDur(n.duration)})`;
        const need = text.length * 6.6 + 14;
        const inside = w >= need;
        const clipX = Math.max(x0, 0);
        // outside, too, when inside would cut it to a stub (`port =…`): a call label needs room
        const outside = !inside && w < 16 * 6.6 + 14;
        const shown = inside || outside ? text : truncate(text, (w - 14) / 6.6);
        const tw = shown.length * 6.6;
        // an outside label that would run off the chart hangs left of its bar instead
        const flip = outside && x0 + Math.max(w, 3) + 6 + tw > W;
        const lx = flip
          ? x0 - 6
          : outside
            ? x0 + Math.max(w, 3) + 6
            : Math.min(clipX + 8, x0 + w - 20);
        t.text(shown)
          .classed("outside", outside)
          // a cancelled bar is see-through, so its label sits on the page as much as on the bar
          .style("fill", outside || n.status === "cancelled" ? null : inkOn(colorOf(n)))
          .attr("x", lx)
          .attr("text-anchor", flip ? "end" : "start");
        // the hit target covers bar + label, padded so a sliver of a bar is still easy to reach
        const left = Math.min(x0, flip ? lx - tw : lx) - 6;
        const right = Math.max(x0 + Math.max(w, 3), flip ? x0 : lx + tw) + 6;
        d3.select(this.parentNode)
          .select("rect.hit")
          .attr("x", left)
          .attr("width", Math.max(16, right - left));
        // the <> sits just past the block (or just before it, when that would leave the chart)
        // …and, for a block spanning the chart, inside it right after its label
        const cx =
          right + 8 <= W - 10
            ? right + 8
            : left - 8 >= 10
              ? left - 8
              : Math.min(W - 12, (flip ? x0 : lx + tw) + 14);
        d3.select(this.parentNode)
          .select("g.code-btn.src")
          .style("display", hasPopup(n) ? null : "none")
          .attr("transform", `translate(${cx},${BAR_Y + BAR_H / 2})`);
      });
      g.select("g.code-btn.src")
        .on("click", (ev, n) => {
          ev.stopPropagation();
          toggleCode(n, ev);
        })
        .on("mouseenter", (ev, n) => showTip(ev, popupTip(n)))
        .on("mouseleave", hideTip);
      g.selectAll("rect.hit, text.bar-label").call(bindNode);

      g.select("g.marks").each(function (n) {
        drawMarks(d3.select(this), n, x);
      });
      rowIndex = index;
      drawWires(x);

      chartSvg
        .select("line.pin")
        .attr("x1", state.pin != null ? x(state.pin) : -10)
        .attr("x2", state.pin != null ? x(state.pin) : -10);
      if (app.classList.contains("hl-on") || state.errHl) applyHl();
    }

    function linkColor(l) {
      return l.op === "cancel" ? css("--cancel") : colorOf(l.to);
    }
    /** A link in words: who did what to whom, how it ended, and the line that did it. */
    function linkTip(l, count) {
      const from = esc(displayName(l.from));
      const to = esc(displayName(l.to));
      const title =
        l.op === "once"
          ? `once · ${esc(l.key)}`
          : l.op === "cancel"
            ? "cancel"
            : `ref · ${esc(l.key)}()`;
      const what =
        l.op === "once"
          ? `<b>${from}</b> waited for <b>${esc(l.key)}</b> on <b>${to}</b>`
          : l.op === "cancel"
            ? `<b>${from}</b> cancelled <b>${to}</b>`
            : `<b>${from}</b> called <b>${esc(l.key)}()</b> on <b>${to}</b>'s ref`;
      const meta = [
        count > 1 ? `×${count}` : "",
        l.outcome ? esc(l.outcome) : "",
        l.ms != null ? (l.op === "once" ? `after ${fmtDur(l.ms)}` : fmtDur(l.ms)) : "",
        fmtRel(l.t),
      ].filter(Boolean);
      const line = (/:(\d+)$/.exec(l.site) || [])[1];
      return `<div class="tt">${title}</div><div class="summary">${what}</div>
        <div class="tmeta">${meta.join('<span class="sep">·</span>')}</div>
        ${l.site ? `<div class="mono small" style="margin-top:6px">${esc(relOf(l.site))}${line ? ":" + line : ""}</div>` : ""}`;
    }

    let rowIndex = new Map();
    /** The visible row standing in for `n`: its own, or its nearest expanded ancestor's. */
    function rowOf(n) {
      for (let p = n; p; p = p.parent) if (rowIndex.has(p.id)) return rowIndex.get(p.id);
      return -1;
    }
    /**
     * A link's wire: straight down (or up) the timeline at the moment it happened, from the
     * caller's point to the target's row — both ends share the instant, so the line reads as
     * "this, then, to that". Waits and cancels always have one; a ref call's shows on hover only,
     * since a chatty handle would otherwise hatch the chart.
     */
    function wireOf(l, x) {
      const a = rowOf(l.from);
      const b = rowOf(l.to);
      if (a < 0 || b < 0 || a === b) return null;
      const cy = BAR_Y + BAR_H / 2;
      return { l, x: x(l.t), y1: a * ROW_H + cy, y2: b * ROW_H + cy };
    }
    function drawWires(x, extra) {
      const shown = model.links.filter((l) => l.op !== "ref" || l === extra);
      chartSvg
        .select(".xwires")
        .selectAll("line")
        .data(shown.map((l) => wireOf(l, x)).filter(Boolean))
        .join("line")
        .attr("class", (w) => `xwire ${w.l.op}${w.l === extra ? " hot" : ""}`)
        .attr("x1", (w) => w.x)
        .attr("x2", (w) => w.x)
        .attr("y1", (w) => w.y1)
        .attr("y2", (w) => w.y2)
        .attr("stroke", (w) => linkColor(w.l));
    }

    function drawMarks(g, n, x) {
      const cy = BAR_Y + BAR_H / 2;
      // cluster marks closer than 4px so a chatty node draws a readable line of dots
      const marks = [];
      let last = -Infinity;
      for (const m of n.marks) {
        const px = x(m.t);
        if (px - last < 4 && marks.length) {
          marks[marks.length - 1].more.push(m);
          continue;
        }
        marks.push({ m, px, more: [] });
        last = px;
      }
      g.selectAll("circle.mark")
        .data(marks)
        .join("circle")
        .attr("class", (d) => `mark ${worst(d)}`)
        .attr("cx", (d) => d.px)
        .attr("cy", cy)
        .attr("r", (d) => (d.more.length ? 6 : 5))
        .attr("fill", (d) => css(MARK[worst(d)].color))
        // a link is a ring in its target's colour — set as styles, over the `.mark` stroke rule
        .style("fill", (d) => (worst(d) === "link" ? "var(--panel)" : null))
        .style("stroke", (d) => (worst(d) === "link" ? linkColor(d.m.link) : null))
        .on("click", (ev, d) => {
          ev.stopPropagation();
          openItem(d.m);
        })
        .on("mouseenter", (ev, d) => {
          showTip(ev, markTip(d), d.m.kind === "link");
          if (d.m.kind === "link") drawWires(xz(), d.m.link);
        })
        .on("mousemove", (ev) => moveTip(ev))
        .on("mouseleave", (ev, d) => {
          hideTip();
          if (d.m.kind === "link") drawWires(xz());
        });
      // labels under the bar, skipped where they would collide
      const labels = [];
      let edge = -Infinity;
      for (const d of marks) {
        const text = truncate(d.more.length ? `${d.m.label} +${d.more.length}` : d.m.label, 22);
        const w = text.length * 6 + 8;
        if (d.px - 6 < edge) continue;
        labels.push({ d, text });
        edge = d.px + w;
      }
      // a label that would run off the right edge hangs left of its mark instead
      const flip = (l) => l.d.px - 4 + l.text.length * 6 > W;
      g.selectAll("text.mark-label")
        .data(labels)
        .join("text")
        .attr("class", "mark-label")
        .attr("x", (l) => (flip(l) ? l.d.px + 4 : l.d.px - 4))
        .attr("text-anchor", (l) => (flip(l) ? "end" : "start"))
        .attr("y", BAR_Y + BAR_H + 13)
        .text((l) => l.text)
        .on("click", (ev, l) => {
          ev.stopPropagation();
          openItem(l.d.m);
        })
        .on("mouseenter", (ev, l) => showTip(ev, markTip(l.d)))
        .on("mousemove", (ev) => moveTip(ev))
        .on("mouseleave", hideTip);
    }
    function worst(d) {
      const all = [d.m, ...d.more].map((m) => m.kind);
      for (const k of ["fail", "error", "cancel", "snapshot", "artifact", "pass", "event"])
        if (all.includes(k)) return k;
      return all[0];
    }

    // ── axis + cursor ──
    function updateAxis(x) {
      const svg = d3.select(el.axis);
      if (state.view === "flow") return;
      const w = el.chart.clientWidth || W;
      svg.attr("viewBox", null);
      const g = svg
        .selectAll("g.axis")
        .data([0])
        .join("g")
        .attr("class", "axis")
        .attr("transform", "translate(0,33)");
      g.call(
        d3
          .axisTop(x)
          .ticks(Math.max(2, Math.floor(w / 90)))
          .tickFormat(fmtTick)
          .tickSizeOuter(0)
      );
      g.selectAll(".tick text").attr("dy", "-0.5em");
      svg
        .selectAll("text.cursor-t")
        .data([0])
        .join("text")
        .attr("class", "cursor-t")
        .attr("y", 12)
        .attr("fill", css("--accent"))
        .attr("font-size", 11);
    }
    function moveCursor(px) {
      if (chartSvg) {
        chartSvg
          .select("line.cursor")
          .attr("visibility", px == null ? "hidden" : "visible")
          .attr("x1", px)
          .attr("x2", px);
      }
      const label = d3.select(el.axis).select("text.cursor-t");
      if (px == null) label.text("");
      else {
        const t = xz().invert(px);
        label.attr("x", px + 4).text(fmtTick(Math.max(0, t)));
      }
    }
    function updateWindowLabel(x) {
      const [a, b] = x.domain();
      const span = b - a;
      const opt = el.windowSel.querySelector("option[value='0']");
      opt.textContent = `${fmtTick(span)} window`;
      el.windowSel.value = "0";
    }

    // ── flow view ──
    //
    // Each node's children form one *lane*: a column to its right, in start order, joined by
    // dashed down-arrows — the direction the run went. The node's own snapshots sit on those
    // arrows, between the children they happened between, so "when, relative to what" reads
    // off the picture. A leaf has no lane; its snapshots sit in a strip under its card.
    let flowG = null;
    let flowPos = new Map();
    let flowBounds = null;
    // Lanes shown at full strength, by parent id; the rest are dimmed to cut the noise. Only the
    // root's starts that way. Showing a lane shows the lanes on its path up to the root; hiding
    // one hides every lane nested under it.
    const flowOpen = new Set([model.root.id]);
    function toggleLane(n) {
      if (flowOpen.has(n.id)) {
        (function hide(m) {
          flowOpen.delete(m.id);
          m.children.forEach(hide);
        })(n);
      } else {
        for (let m = n; m; m = m.parent) flowOpen.add(m.id);
      }
      applyFlowDim();
    }
    /** Dims every lane element (`data-lane` = its parent's id) whose lane is not open. */
    function applyFlowDim() {
      d3.select(el.flow)
        .selectAll("[data-lane]")
        .classed("dim", function () {
          return !flowOpen.has(this.dataset.lane);
        });
      d3.select(el.flow)
        .selectAll("g.lane-btn")
        .classed("open", function () {
          return flowOpen.has(this.dataset.for);
        })
        .select("path")
        .attr("d", function () {
          return ICON[flowOpen.has(this.parentNode.parentNode.dataset.for) ? "eye" : "eyeOff"];
        });
    }
    const FLOW = { CW: 250, CH: 58, TAGS_H: 18, GX: 64, GY: 26, LANE_DX: 22, TW: 46, TH: 28 };
    /** A tag chip in SVG, matching the HTML `.chip`; returns its group and width. */
    function svgChip(parent, x, label) {
      const g = parent.append("g").attr("class", "tchip").attr("transform", `translate(${x},0)`);
      const rect = g.append("rect").attr("height", 16).attr("rx", 4);
      const text = g.append("text").attr("x", 6).attr("y", 11.5).text(label);
      const w = (text.node().getComputedTextLength() || label.length * 6) + 12;
      rect.attr("width", w);
      return { g, w };
    }
    /** A link chip's text: what kind of interaction, at a glance. */
    function linkGlyph(x2) {
      if (x2.l.op === "once") return "wait";
      if (x2.l.op === "cancel") return "stop";
      return x2.n > 1 ? `()×${x2.n}` : "()";
    }
    /** "3 snapshots", "2 links", or "4 items" for a mix. */
    function chipCount(shots) {
      const links = shots.filter((x2) => x2.type === "link").length;
      if (!links) return `${shots.length} snapshots`;
      return links === shots.length ? `${links} links` : `${shots.length} items`;
    }
    function renderFlow() {
      d3.select(el.flow).selectAll("svg").remove();
      const svg = d3.select(el.flow).append("svg");
      svg
        .append("defs")
        .append("marker")
        .attr("id", "flow-arrow")
        .attr("viewBox", "0 0 10 10")
        .attr("refX", 9)
        .attr("refY", 5)
        .attr("markerWidth", 7)
        .attr("markerHeight", 7)
        .attr("orient", "auto")
        .append("path")
        .attr("class", "flow-arrowhead")
        .attr("d", "M0,1 L10,5 L0,9 z");
      flowG = svg.append("g");
      const { CW, GX, GY, LANE_DX, TW, TH } = FLOW;
      // every card gets the tag row when any is tagged, so lanes stay on one rhythm
      const CH = FLOW.CH + (model.nodes.some((n) => n.v.tags && n.v.tags.length) ? FLOW.TAGS_H : 0);

      const shotsBy = new Map();
      for (const g of model.gallery) {
        if (!g.node) continue;
        if (!shotsBy.has(g.node)) shotsBy.set(g.node, []);
        shotsBy.get(g.node).push(g);
      }
      // a node's links sit with its snapshots, in time order; a run of identical ref calls is one chip
      for (const l of model.links) {
        const list = shotsBy.get(l.from) || shotsBy.set(l.from, []).get(l.from);
        const prev = list[list.length - 1];
        if (
          l.op === "ref" &&
          prev &&
          prev.type === "link" &&
          prev.l.op === "ref" &&
          prev.l.to === l.to &&
          prev.l.key === l.key
        ) {
          prev.n++;
          continue;
        }
        // Placed by when the wait / call began, and never before its target started. By its end, a
        // wait ties with the next step's start (the target ends, the next step launches); by its
        // start alone, it ties with its target's. Clamping to the target, with ties sorting after
        // a card, puts it right under what it waited on.
        list.push({ type: "link", l, n: 1, t: l.t, at: Math.max(l.t0, l.to.start), name: l.label });
      }
      const at = (x) => x.at ?? x.t ?? Infinity; // where a chip sits in its lane
      const byTime = (a, b) => at(a) - at(b);
      const pos = new Map();
      const lanes = [];
      const chipRows = [];
      const strips = [];
      const STRIP_H = 6 + TH;
      const cardBottom = (n, y) => y + CH + (!n.children.length && shotsBy.has(n) ? STRIP_H : 0);

      // Lays `n` out with its card's top-left at (x, y); returns the bottom of its whole subtree.
      const lay = (n, x, y) => {
        pos.set(n.id, { x, y });
        const shots = [...(shotsBy.get(n) || [])].sort(byTime);
        if (!n.children.length) {
          if (shots.length) strips.push({ n, x: x + 6, y: y + CH + 6, shots });
          return cardBottom(n, y);
        }
        const cx = x + CW + GX;
        const kids = [...n.children].sort((a, b) => a.start - b.start);
        const seq = [];
        let si = 0;
        for (const k of kids) {
          const before = [];
          while (si < shots.length && at(shots[si]) < k.start) before.push(shots[si++]);
          if (before.length) seq.push({ shots: before });
          seq.push({ node: k });
        }
        if (si < shots.length) seq.push({ shots: shots.slice(si) });
        const items = [];
        let cy = y;
        for (const it of seq) {
          if (it.shots) {
            const row = { x: cx + LANE_DX - TW / 2, y: cy, shots: it.shots };
            chipRows.push(row);
            items.push({ top: cy, bottom: cy + TH, row });
            cy += TH + GY;
          } else {
            const bottom = lay(it.node, cx, cy);
            items.push({ top: cy, bottom: cardBottom(it.node, cy), node: it.node });
            cy = bottom + GY;
          }
        }
        lanes.push({ parent: n, x: cx + LANE_DX, cardX: cx, items });
        return Math.max(cardBottom(n, y), cy - GY);
      };
      const total = lay(model.root, 0, 0);

      let maxX = CW;
      for (const p of pos.values()) maxX = Math.max(maxX, p.x + CW);
      for (const r of chipRows) maxX = Math.max(maxX, r.x + r.shots.length * (TW + 4) + 60);
      flowBounds = { x0: -24, y0: -24, x1: maxX + 24, y1: total + 24 };

      // parent → its lane: across from the card, then down into the first item
      const links = flowG.append("g").attr("class", "flow-links");
      for (const lane of lanes) {
        const p = pos.get(lane.parent.id);
        const first = lane.items[0];
        const mid = p.y + CH / 2;
        const d =
          first.node && first.top === p.y
            ? `M${p.x + CW},${mid}H${lane.cardX}`
            : `M${p.x + CW},${mid}H${lane.x - 8}Q${lane.x},${mid} ${lane.x},${mid + 8}V${first.top - 2}`;
        const laneId = lane.parent.id;
        links.append("path").attr("class", "flow-link").attr("data-lane", laneId).attr("d", d);
        // sibling → next sibling: the flow direction. Overlapping siblings ran in parallel.
        let prevNode = null;
        for (let i = 0; i + 1 < lane.items.length; i++) {
          const a = lane.items[i];
          const b = lane.items[i + 1];
          if (a.node) prevNode = a.node;
          const parallel = !!(b.node && prevNode && b.node.start < prevNode.end - 1);
          links
            .append("path")
            .attr("class", `flow-seq${parallel ? " parallel" : ""}`)
            .attr("data-lane", laneId)
            .attr("d", `M${lane.x},${a.bottom + 2}V${b.top - 3}`)
            .attr("marker-end", parallel ? null : "url(#flow-arrow)");
          if (parallel) {
            links
              .append("text")
              .attr("class", "flow-par")
              .attr("data-lane", laneId)
              .attr("x", lane.x + 6)
              .attr("y", (a.bottom + b.top) / 2 + 3)
              .text("∥ parallel");
          }
        }
      }

      const nodes = [...pos.keys()].map((id) => model.byId.get(id));
      const card = flowG
        .append("g")
        .selectAll("g.flow-card")
        .data(nodes, (n) => n.id)
        .join("g")
        .attr("class", (n) => `flow-card ${n.id === state.selected ? "selected" : ""}`)
        .attr("data-lane", (n) => (n.parent ? n.parent.id : null))
        .attr("transform", (n) => `translate(${pos.get(n.id).x},${pos.get(n.id).y})`)
        .style("cursor", "pointer")
        .on("click", (ev, n) => select(n.id))
        .on("mouseenter", (ev, n) => showTip(ev, nodeTip(n), true))
        .on("mousemove", (ev) => moveTip(ev))
        .on("mouseleave", hideTip);
      card.append("rect").attr("class", "box").attr("width", CW).attr("height", CH).attr("rx", 9);
      // which top-level action it belongs to, down its left edge: the same hue as its bar
      card
        .append("rect")
        .attr("class", "flow-hue")
        .attr("x", 3)
        .attr("y", 9)
        .attr("width", 4)
        .attr("height", CH - 18)
        .attr("rx", 2)
        .attr("fill", (n) => hueOf(n));
      card
        .append("rect")
        .attr("class", "icon-bg")
        .attr("x", 10)
        .attr("y", 10)
        .attr("width", 24)
        .attr("height", 24)
        .attr("rx", 6)
        .attr("fill", (n) => alpha(colorOf(n), 0.16));
      card
        .append("g")
        .attr("class", "flow-icon")
        .attr("transform", "translate(15,15) scale(0.58)")
        .attr("color", (n) => colorOf(n))
        .html(
          (n) =>
            `<path d="${ICON[iconOf(n)]}" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"/>`
        );
      card.each(function (n) {
        const lines = wrapName(boxLabel(n), 31);
        const t = d3.select(this);
        lines.forEach((line, i) =>
          t
            .append("text")
            .attr("class", "nm")
            .attr("x", 42)
            .attr("y", (lines.length > 1 ? 17 : 22) + i * 14)
            .text(line)
        );
        t.append("text")
          .attr("class", "sub")
          .attr("x", 42)
          .attr("y", lines.length > 1 ? 49 : 41)
          .text(`${nodeKind(n)} · ${n.status} · ${fmtDur(n.duration)} · +${fmtTick(n.start)}`);
        const tags = n.v.tags || [];
        if (!tags.length) return;
        const row = t
          .append("g")
          .attr("class", "tchips")
          .attr("transform", `translate(42,${lines.length > 1 ? 56 : 51})`);
        const room = CW - 42 - 10;
        let x = 0;
        for (let i = 0; i < tags.length; i++) {
          const c = svgChip(row, x, truncate(tags[i], 22));
          // keep room for a "+N" after it, unless it is the last
          if (i > 0 && x + c.w > room - (i < tags.length - 1 ? 30 : 0)) {
            c.g.remove();
            svgChip(row, x, `+${tags.length - i}`).g.classed("more", true);
            break;
          }
          x += c.w + 4;
        }
      });
      card
        .append("circle")
        .attr("cx", CW - 12)
        .attr("cy", 12)
        .attr("r", 4)
        .attr("fill", (n) => css(statusVar(n.status)));
      const fcb = card
        .filter((n) => hasPopup(n))
        .append("g")
        .attr("class", "code-btn")
        .attr("transform", `translate(${CW / 2},0)`)
        .on("click", (ev, n) => {
          ev.stopPropagation();
          toggleCode(n, ev);
        })
        .on("mouseenter", (ev, n) => {
          ev.stopPropagation();
          showTip(ev, popupTip(n));
        });
      fcb.append("circle").attr("r", 9);
      fcb.append("text").attr("text-anchor", "middle").attr("y", 3.5).text("<>");

      // a lane's toggle sits on its parent link, between the card and its children
      const laneBtn = flowG
        .append("g")
        .attr("class", "flow-lane-btns")
        .selectAll("g.lane-btn")
        .data(lanes)
        .join("g")
        .attr("class", "lane-btn")
        .attr("data-for", (l) => l.parent.id)
        .attr("transform", (l) => {
          const p = pos.get(l.parent.id);
          return `translate(${p.x + CW + GX / 2},${p.y + CH / 2})`;
        })
        .on("click", (ev, l) => {
          ev.stopPropagation();
          toggleLane(l.parent);
          hideTip();
        })
        .on("dblclick", (ev) => ev.stopPropagation())
        .on("mouseenter", (ev, l) =>
          showTip(
            ev,
            `${flowOpen.has(l.parent.id) ? "Hide" : "Show"} ${l.parent.children.length} child action${l.parent.children.length === 1 ? "" : "s"}`
          )
        )
        .on("mousemove", (ev) => moveTip(ev))
        .on("mouseleave", hideTip);
      laneBtn.append("circle").attr("r", 9);
      laneBtn
        .append("g")
        .attr("class", "eye")
        .attr("transform", "translate(-6,-6) scale(0.5)")
        .append("path");

      // snapshot chips — on lane arrows, and in strips under leaf cards
      const chipLayer = flowG.append("g").attr("class", "flow-shots");
      // A link chip's wire, drawn under everything else: out of the chip to a gutter right of the
      // column, along it, and into the target card's right edge — so it never runs behind the cards
      // between. Waits and cancels always have one; a ref call's shows while hovered.
      const wireLayer = flowG.insert("g", ":first-child").attr("class", "flow-wires");
      const linkChips = [];
      const drawFlowWires = (hot) => {
        const wires = [];
        for (const c of linkChips) {
          const p = pos.get(c.x2.l.to.id);
          if (!p || (c.x2.l.op === "ref" && c.x2 !== hot)) continue;
          wires.push({ c, p });
        }
        wireLayer
          .selectAll("path")
          .data(wires)
          .join("path")
          .attr("class", (w) => `fwire ${w.c.x2.l.op}${w.c.x2 === hot ? " hot" : ""}`)
          .attr("d", (w, i) => {
            const tx = w.p.x + CW;
            const ty = w.p.y + CH / 2;
            const gx = Math.max(tx, w.c.cx + TW / 2) + 12 + (i % 6) * 6; // staggered within the column gap
            return `M${w.c.cx + TW / 2},${w.c.cy} H${gx} V${ty} H${tx}`;
          })
          .attr("stroke", (w) => linkColor(w.c.x2.l));
      };
      const drawChips = (x, y, shots, max, owner, laneId) => {
        const shown = shots.length > max ? shots.slice(0, max - 1) : shots;
        const g = chipLayer
          .append("g")
          .attr("data-lane", laneId)
          .attr("transform", `translate(${x},${y})`);
        const cell = g
          .selectAll("g.shot")
          .data(shown)
          .join("g")
          .attr("class", "shot")
          .attr("transform", (_x, i) => `translate(${i * (TW + 4)},0)`)
          .on("click", (ev, x2) => {
            ev.stopPropagation();
            if (x2.type !== "link") return openGallery(x2);
            setPin(x2.t);
            select(x2.l.from.id, "links");
          })
          .on("mouseenter", (ev, x2) => {
            showTip(
              ev,
              x2.type === "link" ? linkTip(x2.l, x2.n) : galleryTip(x2),
              x2.type === "link"
            );
            if (x2.type === "link") drawFlowWires(x2);
          })
          .on("mousemove", (ev) => moveTip(ev))
          .on("mouseleave", (ev, x2) => {
            hideTip();
            if (x2.type === "link") drawFlowWires(null);
          });
        shown.forEach((x2, i) => {
          if (x2.type === "link")
            linkChips.push({ x2, cx: x + i * (TW + 4) + TW / 2, cy: y + TH / 2 });
        });
        cell
          .append("rect")
          .attr("width", TW)
          .attr("height", TH)
          .attr("rx", 5)
          .attr("stroke", (x2) => (x2.type === "link" ? linkColor(x2.l) : null));
        cell
          .filter((x2) => x2.image)
          .append("image")
          .attr("href", (x2) => model.asset(x2.f.asset))
          .attr("x", 1)
          .attr("y", 1)
          .attr("width", TW - 2)
          .attr("height", TH - 2)
          .attr("preserveAspectRatio", "xMidYMid slice");
        cell
          .filter((x2) => !x2.image)
          .append("text")
          .attr("x", TW / 2)
          .attr("y", TH / 2 + 3.5)
          .attr("text-anchor", "middle")
          .text((x2) =>
            x2.type === "link" ? linkGlyph(x2) : x2.type === "snapshot" ? "{ }" : "file"
          );
        let end = shown.length * (TW + 4);
        if (shots.length > shown.length) {
          const more = g
            .append("g")
            .attr("class", "shot more")
            .attr("transform", `translate(${end},0)`)
            .on("click", (ev) => {
              ev.stopPropagation();
              select(owner.id, "snapshots");
            });
          more.append("rect").attr("width", TW).attr("height", TH).attr("rx", 5);
          more
            .append("text")
            .attr("x", TW / 2)
            .attr("y", TH / 2 + 3.5)
            .attr("text-anchor", "middle")
            .text(`+${shots.length - shown.length}`);
          end += TW + 4;
        }
        const t = shots[0].t;
        if (t != null) {
          g.append("text")
            .attr("class", "flow-shot-t")
            .attr("x", end + 2)
            .attr("y", TH / 2 + 4)
            .text(
              `${fmtRel(t)} · ${shots.length > 1 ? chipCount(shots) : truncate(shots[0].name, 22)}`
            );
        }
      };
      for (const r of chipRows) {
        const owner = lanes.find((l) => l.items.some((i) => i.row === r)).parent;
        drawChips(r.x, r.y, r.shots, 6, owner, owner.id);
      }
      // a leaf's strip goes with its card
      for (const s of strips)
        drawChips(s.x, s.y, s.shots, Math.floor((CW - 12) / (TW + 4)), s.n, s.n.parent?.id ?? null);
      drawFlowWires(null);
      applyFlowDim();

      flowPos = new Map([...pos].map(([id, p]) => [id, { x: p.x + CW / 2, y: p.y + CH / 2 }]));
      svg.call(flowZoom).on("dblclick.zoom", null);
      fitFlow(true, "start");
      if (state.errHl) applyHl();
    }
    /**
     * `"start"` (the first view): a readable zoom, anchored at the run's beginning — a large run
     * fit whole is a field of unreadable dots. Otherwise (the Fit button): everything on screen.
     */
    function fitFlow(instant, mode) {
      const svg = d3.select(el.flow).select("svg");
      if (svg.empty() || !flowBounds) return;
      const w = el.flow.clientWidth;
      const h = el.flow.clientHeight;
      const b = flowBounds;
      const fitK = Math.min(w / (b.x1 - b.x0), h / (b.y1 - b.y0)) * 0.95;
      const k = mode === "start" ? Math.max(0.62, Math.min(1, fitK)) : Math.min(1.2, fitK);
      const fits = (b.x1 - b.x0) * k <= w && (b.y1 - b.y0) * k <= h;
      const t = fits
        ? d3.zoomIdentity
            .translate(w / 2 - (k * (b.x0 + b.x1)) / 2, h / 2 - (k * (b.y0 + b.y1)) / 2)
            .scale(k)
        : d3.zoomIdentity.translate(-k * b.x0, -k * b.y0).scale(k);
      (instant ? svg : svg.transition().duration(250)).call(flowZoom.transform, t);
    }

    // ── map: the one map the run's trajectories are drawn on ──
    // An isometric drawing of the whole map: each boundary a platform (a nested one raised on its
    // parent's), each landmark a shape by its kind — once in every boundary it is placed in — and
    // each trajectory path an animated route through its numbered steps. `run.map` is absent when
    // the run has no trajectories, and so is the Map button.
    const runMap = model.run.map && drawableMap(model.run.map);

    /** The record's map in the drawing's terms: boundaries by `name`, `kind`, `description`. */
    function drawableMap(m) {
      return {
        ...m,
        boundaries: m.boundaries.map((b) => ({
          ...b,
          name: b.id,
          kind: b.type,
          description: b.desc,
        })),
        // a desc taken from JSDoc may hold `{@link X}`: read it as `X`
        nodes: m.nodes.map((n) => ({
          ...n,
          description: n.desc?.replace(/\{@link\s+([^}\s|]+)[^}]*\}/g, "$1"),
        })),
      };
    }
    const ISO_W = 76; // a world unit's projected width…
    const ISO_H = 38; // …and height: the 2:1 isometric diamond
    // declarations whose members (`Owner["member"]`) are drawn beside them
    const OWNER_KINDS = new Set(["class", "interface", "type", "enum"]);
    const STEP = 6.6; // world units between two nodes of one boundary — room for their labels and arrows
    const RAISE = 36; // how far a nested boundary's platform stands above its parent's (`z`, px)
    const LIP = 32; // how thick a top-level boundary's platform is, px
    const FAR = 0.75; // zoomed out past this, a node shows its name alone, held at a readable size
    /**
     * Where a node's label stands: over its shape, never smaller on screen than at `FAR` — but a
     * greyed-out node's shrinks with the map, leaving the room to the ones in focus.
     */
    function labelAt() {
      const k = state.mapZoom?.k || 1;
      const grow = this.parentNode.classList.contains("dim") ? 1 : Math.max(1, FAR / k);
      return `translate(0,${this.dataset.y}) scale(${grow})`;
    }
    const iso = (x, y, z = 0) => [((x - y) * ISO_W) / 2, ((x + y) * ISO_H) / 2 - z];
    let mapG = null;
    let mapBounds = null;
    let mapLay = null;
    const mapZoom = d3
      .zoom()
      .scaleExtent([0.15, 4])
      .on("zoom", (e) => {
        state.mapZoom = e.transform;
        if (mapG) mapG.attr("transform", e.transform);
        const k = e.transform.k;
        el.map.classList.toggle("far", k < FAR);
        el.map.classList.toggle("farther", k < FAR * 0.65);
        // …and the lines thicken as the map shrinks, so they never thin to a hair
        el.map.style.setProperty("--grow", Math.max(1, FAR / k));
        d3.select(el.map).selectAll(".map-label").attr("transform", labelAt);
        // step numbers, their labels and boundary names keep one size on screen, whatever the zoom
        d3.select(el.map)
          .selectAll(".map-step, .map-blabel[data-at]")
          .attr("transform", function () {
            const rot = this.dataset.rot ? ` rotate(${this.dataset.rot})` : "";
            return `translate(${this.dataset.at})${rot} scale(${1 / e.transform.k})`;
          });
        placeEnds();
      })
      .on("end", () => settleSteps());

    /** One drawn copy of a node: its id and the boundary it stands in (`""` outside every one). */
    const instKey = (end) => `${end.id}@${end.boundary ?? ""}`;

    /**
     * What the map draws: one entry per trajectory path, in the order the trajectories were
     * listed or first proven, then their paths in the order written. Each is named
     * `<trajectory> · <path>`; its edges are the path's steps (numbered as written), between landmark copies (`instKey`), so the same code placed in two boundaries is
     * two steps. `proofs` are this run's proofs of the path; `status` is `proven`, `failed`
     * (an assert in a proof failed) or `"unproven"`, which is drawn grey.
     */
    function trajectoriesOf() {
      const out = [];
      for (const tr of model.run.trajectories || []) {
        for (const p of tr.paths) {
          const proofs = (model.run.proofs || []).filter(
            (x) => x.trajectory === tr.name && x.path === p.name
          );
          const edges = p.steps.map((st) => ({
            from: instKey(st.from),
            to: instKey(st.to),
            ids: [st.from.id, st.to.id],
            label: st.via,
            no: st.no,
          }));
          out.push({
            name: `${tr.name} · ${p.name}`,
            trajectory: tr.name,
            desc: tr.desc,
            path: p.name,
            pathNo: p.no,
            definedAt: tr.definedAt,
            edges,
            proofs,
            steps: [...new Set(edges.flatMap((e) => [e.from, e.to]))],
            ids: [...new Set(edges.flatMap((e) => e.ids))],
          });
        }
      }
      return out.map((t, i) => {
        const status = !t.proofs.length
          ? "unproven"
          : t.proofs.every((x) => x.ok)
            ? "proven"
            : "failed";
        return {
          ...t,
          index: i,
          status,
          ok: status !== "failed",
          color: css(
            status === "failed"
              ? "--fail"
              : status === "unproven"
                ? "--text-3"
                : PALETTE[i % PALETTE.length]
          ),
          // past the last hue they repeat, as broken lines: never two paths drawn the same
          broken: i >= PALETTE.length,
        };
      });
    }

    /** The paths this run has proofs of (held or failed), and the ones it has none of. */
    const byProof = (trajs) => ({
      ran: trajs.filter((t) => t.status !== "unproven"),
      unproven: trajs.filter((t) => t.status === "unproven"),
    });

    /** A code node's file, relative to the project (forward slashes); `null` when unresolved. */
    const codeFile = (n) => (n.code ? relOf(n.code.site).replace(/\\/g, "/") : null);

    /** `Owner.member`, or `Owner["a.b"]` for a member whose name is not an identifier. */
    function memberRef(c) {
      if (!c.container) return c.symbol;
      return /^[A-Za-z_$][\w$]*$/.test(c.symbol)
        ? `${c.container}.${c.symbol}`
        : `${c.container}["${c.symbol}"]`;
    }

    /**
     * What a node is, in one short line under its label: the symbol it stands for for code
     * (`ƒ runOm()`, `class ExecutionTree`, `ExecutionTree.finalize()`), its kind otherwise.
     */
    function symbolLine(n) {
      const c = n.code;
      if (!c) return n.kind;
      switch (c.symbolKind) {
        case "function":
          return `ƒ ${c.symbol}()`;
        case "class":
          return `class ${c.symbol}`;
        case "method":
          return `${memberRef(c)}()`;
        case "getter":
          return `get ${memberRef(c)}`;
        case "property":
          return memberRef(c);
        case "module":
          return `module ${c.symbol}`;
        default:
          return `${c.symbolKind} ${c.symbol}`;
      }
    }

    /**
     * The code nodes of one boundary as the folders and files they live in: a tree under the
     * deepest folder they all share (`rootPath`). Folder chains with nothing else in them
     * collapse into one (`writers/report`), so the tree is only as deep as the code makes it.
     */
    function codeTree(specs) {
      const files = specs.map(codeFile);
      const dirs = files.map((f) => f.split("/").slice(0, -1));
      let common = dirs[0].length;
      for (const d of dirs)
        for (let i = 0; i < common; i++)
          if (d[i] !== dirs[0][i]) {
            common = i;
            break;
          }
      const folder = (name) => ({ name, dirs: new Map(), files: new Map() });
      const root = folder("");
      specs.forEach((n, i) => {
        let at = root;
        for (const seg of dirs[i].slice(common)) {
          if (!at.dirs.has(seg)) at.dirs.set(seg, folder(seg));
          at = at.dirs.get(seg);
        }
        const name = files[i].split("/").pop();
        if (!at.files.has(name)) at.files.set(name, { name, path: files[i], nodes: [] });
        at.files.get(name).nodes.push(n);
      });
      const collapse = (d) => {
        for (const [k, c] of [...d.dirs]) {
          collapse(c);
          if (c.files.size === 0 && c.dirs.size === 1) {
            const [only] = c.dirs.values();
            d.dirs.delete(k);
            const name = `${c.name}/${only.name}`;
            d.dirs.set(name, { ...only, name });
          }
        }
      };
      collapse(root);
      return { root, rootPath: dirs[0].slice(0, common).join("/") };
    }

    /** A file's nodes in reading order: each class or interface, then its members, then the rest. */
    function fileOrder(nodes) {
      const byLine = [...nodes].sort((a, b) => a.code.line - b.code.line);
      const out = [];
      for (const c of byLine.filter((n) => OWNER_KINDS.has(n.code.symbolKind))) {
        out.push(c);
        for (const m of byLine) if (m.code.container === c.code.symbol) out.push(m);
      }
      for (const n of byLine) if (!out.includes(n)) out.push(n);
      return out;
    }

    const CELL = STEP; // one node's square
    const PAD = 0.32; // inside a folder plate
    const TAB = 0.55; // a plate's label strip, along its back edge
    const GAP = 0.3; // between siblings

    /** `kids` (each `{ w, d, place }`) packed into shelves no wider than about a square. */
    function shelves(kids) {
      const area = kids.reduce((k, c) => k + c.w * c.d, 0);
      const maxW = Math.max(Math.sqrt(area) * 1.5, ...kids.map((c) => c.w));
      const rows = [];
      let row = null;
      for (const c of kids) {
        if (!row || row.w + GAP + c.w > maxW + 1e-6) rows.push((row = { w: -GAP, d: 0, kids: [] }));
        row.kids.push(c);
        row.w += GAP + c.w;
        row.d = Math.max(row.d, c.d);
      }
      return {
        w: Math.max(0, ...rows.map((r) => r.w)),
        d: rows.reduce((k, r) => k + r.d, 0) + GAP * Math.max(0, rows.length - 1),
        place(x, y, depth) {
          let cy = y;
          for (const r of rows) {
            let cx = x;
            for (const c of r.kids) {
              c.place(cx, cy, depth);
              cx += c.w + GAP;
            }
            cy += r.d + GAP;
          }
        },
      };
    }

    const LEVEL = 1.3; // between a folder's area and its children's column — room for the lines

    /**
     * A folder as a tree that reads left to right, the way the tskb graph draws one: the folder
     * is an area holding its own files' nodes, and its subfolders stand in a column to its right,
     * each joined to it by a line. Returns the subtree's size and a `place(x, y)` that records
     * the areas, the nodes and the lines.
     */
    function treeFolder(d, label, out) {
      const files = shelves(
        [...d.files.values()]
          .sort((a, b) => a.name.localeCompare(b.name))
          .map((f) => packFile(f, out))
      );
      const kids = [...d.dirs.values()]
        .sort((a, b) => a.name.localeCompare(b.name))
        .map((c) => treeFolder(c, `${c.name}/`, out));
      // a folder with no files of its own is just its name — a tab the lines run through
      const empty = files.w === 0;
      const w = empty ? Math.max(2.4, label.length * 0.2 + 0.6) : files.w + PAD * 2;
      const dd = empty ? TAB + 0.5 : files.d + PAD * 2 + TAB;
      const kidsD = kids.reduce((k, c) => k + c.d, 0) + GAP * 2 * Math.max(0, kids.length - 1);
      const kidsW = Math.max(0, ...kids.map((c) => c.w));
      return {
        w: w + (kids.length ? LEVEL + kidsW : 0),
        d: Math.max(dd, kidsD),
        place(x, y) {
          out.plates.push({ type: "folder", name: label, x, y, w, d: dd, depth: 0 });
          files.place(x + PAD, y + PAD + TAB, 1);
          let cy = y;
          const from = [x + w, y + Math.min(dd, TAB + 0.5) / 2];
          for (const c of kids) {
            const cx = x + w + LEVEL;
            c.place(cx, cy);
            // parent's right edge → across → down the column → into the child's left edge
            const to = [cx, cy + Math.min(c.areaD, TAB + 0.5) / 2];
            const mid = from[0] + LEVEL / 2;
            out.edges.push([from, [mid, from[1]], [mid, to[1]], to]);
            cy += c.d + GAP * 2;
          }
        },
        areaD: dd,
      };
    }

    /** One file: its nodes in a row (wrapping at three), on a plate of its own when it holds several. */
    function packFile(f, out) {
      const nodes = fileOrder(f.nodes);
      const cols = Math.min(3, nodes.length);
      const rows = Math.ceil(nodes.length / cols);
      const plated = nodes.length > 1;
      const inset = plated ? 0.18 : 0;
      const tab = plated ? TAB * 0.8 : 0;
      const w = cols * CELL + inset * 2;
      const dd = rows * CELL + inset * 2 + tab;
      return {
        w,
        d: dd,
        place(x, y, depth) {
          if (plated) out.plates.push({ type: "file", name: f.name, x, y, w, d: dd, depth });
          nodes.forEach((n, i) =>
            out.nodes.push({
              spec: n,
              x: x + inset + (i % cols) * CELL + CELL / 2,
              y: y + inset + tab + Math.floor(i / cols) * CELL + CELL / 2,
            })
          );
        },
      };
    }

    /**
     * One boundary's own nodes, laid out flat from (0, 0). The code nodes keep the shape of the
     * code — folders, then files, then classes and their members — and the nodes that are not
     * code (actors, storage, channels, processes…) stand in a row along its front edge. Empty
     * when the boundary holds no nodes of its own.
     */
    function packContent(specs) {
      const code = specs.filter((n) => codeFile(n));
      const loose = specs.filter((n) => !codeFile(n));
      const out = { plates: [], nodes: [], edges: [] };
      const tree = code.length ? codeTree(code) : null;
      const packed = tree
        ? treeFolder(tree.root, `${tree.rootPath || "."}/`, out)
        : { w: 0, d: 0, place() {} };
      // The tree is laid out flat — depth along `u`, a column of children along `v` — then
      // turned onto the platform so it reads left to right: the root at the platform's left
      // corner, each level further right-up (world −y), each column running down-right (+x).
      const TU = packed.w;
      const TV = packed.d;
      const cols = Math.max(1, Math.min(loose.length, Math.max(3, Math.floor(TV / CELL))));
      const frontW = Math.min(loose.length, cols) * CELL;
      const frontD = Math.ceil(loose.length / cols) * CELL;
      const between = TU && loose.length ? GAP * 2 : 0;
      return {
        root: tree ? tree.rootPath : "",
        w: Math.max(TV, frontW),
        d: TU + between + frontD,
        place(x, y) {
          packed.place(0, 0);
          const at = (u, v) => [x + v, y + TU - u];
          for (const p of out.plates) {
            const [px, py] = at(p.x + p.w, p.y);
            Object.assign(p, { x: px, y: py, w: p.d, d: p.w });
          }
          for (const n of out.nodes) [n.x, n.y] = at(n.x, n.y);
          out.edges = out.edges.map((e) => e.map(([u, v]) => at(u, v)));
          // the nodes that are not code, along the front edge
          const fy = y + TU + between;
          loose.forEach((n, i) =>
            out.nodes.push({
              spec: n,
              x: x + (i % cols) * CELL + CELL / 2,
              y: fy + Math.floor(i / cols) * CELL + CELL / 2,
            })
          );
          return out;
        },
      };
    }

    const BGAP = 2.4; // between two boundaries side by side — room for the front one's label
    const NEST = 0.9; // a boundary's margin around the boundaries nested in it

    /**
     * World positions for the whole map. Layout runs bottom-up: a boundary's footprint is its
     * nested boundaries in a row at the back, then its own nodes (`packContent`) in front of
     * them — so a child's size is known before its parent's. A nested boundary is drawn as a
     * platform raised `RAISE` above its parent's, after it. The top-level boundaries are blocks
     * on a grid, ordered by where the trajectories first reach them, so a path reads across the
     * scene; the nodes outside every boundary stand in a last row in front, on no platform.
     * A node placed in several boundaries is laid out in each — every copy keyed `id@boundary`.
     */
    function layoutMap(map, trajs) {
      const seen = new Map();
      for (const t of trajs) for (const k of t.steps) if (!seen.has(k)) seen.set(k, seen.size);
      const groups = map.boundaries.map((b, i) => ({
        ...b,
        specs: map.nodes.filter((n) => n.placements.includes(b.name)),
        shadeId: `map-shade-${i}`,
        platform: true,
      }));
      const byName = new Map(groups.map((g) => [g.name, g]));
      const outside = {
        name: "",
        specs: map.nodes.filter((n) => n.outside),
        platform: false,
        kids: [],
        pad: 0,
        y0: 0,
      };
      const out = { plates: [], edges: [], nodes: [] };
      const lay = (g, x, y, z) => {
        const o = g.content.place(x + g.pad, y + g.y0);
        for (const p of o.plates) out.plates.push({ ...p, group: g });
        for (const e of o.edges) out.edges.push({ points: e, group: g });
        for (const n of o.nodes) {
          const key = instKey({ id: n.spec.id, boundary: g.name || undefined });
          const [px, py] = iso(n.x, n.y, z);
          out.nodes.push({ ...n, key, group: g, px, py });
        }
      };
      // bottom-up: each boundary's size from its children's
      const size = (g, depth) => {
        g.depth = depth;
        g.kids = g.children.map((c) => byName.get(c));
        for (const k of g.kids) size(k, depth + 1);
        g.subtree = new Set([g.name, ...g.kids.flatMap((k) => [...k.subtree])]);
        g.count = g.specs.length;
        g.untouched = !groups.some((o) => g.subtree.has(o.name) && o.specs.length);
        g.content = packContent(g.specs);
        g.root = g.content.root;
        const pad = g.kids.length ? NEST : 0;
        const rowW = g.kids.reduce((k, c) => k + c.w, 0) + BGAP * Math.max(0, g.kids.length - 1);
        const rowD = g.kids.length ? Math.max(...g.kids.map((c) => c.d)) + BGAP : 0;
        g.w = Math.max(rowW, g.content.w, CELL) + pad * 2;
        g.d = Math.max(rowD + g.content.d, CELL) + pad * 2;
        g.pad = pad;
        g.y0 = pad + rowD; // where its own nodes start: in front of its children's row
      };
      const place = (g, x, y, z) => {
        Object.assign(g, { x, y, z });
        lay(g, x, y, z);
        let cx = x + g.pad;
        for (const k of g.kids) {
          place(k, cx, y + g.pad, z + RAISE);
          cx += k.w + BGAP;
        }
      };
      const top = groups.filter((g) => !g.parent);
      top.forEach((g) => size(g, 0));
      const rank = (g, gi) => {
        const ranks = [];
        for (const [k, r] of seen)
          if (g.subtree.has(k.slice(k.lastIndexOf("@") + 1))) ranks.push(r);
        return ranks.length ? Math.min(...ranks) : 2e6 + gi;
      };
      const ordered = top
        .map((g, i) => ({ g, r: rank(g, i), i }))
        .sort((a, b) => a.r - b.r || a.i - b.i)
        .map((x) => x.g);
      const perRow = Math.max(1, Math.ceil(Math.sqrt(ordered.length)));
      let y = 0;
      for (let r = 0; r < ordered.length; r += perRow) {
        let x = 0;
        let depth = 0;
        for (const g of ordered.slice(r, r + perRow)) {
          place(g, x, y, 0);
          x += g.w + BGAP;
          depth = Math.max(depth, g.d);
        }
        y += depth + BGAP;
      }
      if (outside.specs.length) {
        outside.content = packContent(outside.specs);
        Object.assign(outside, {
          w: outside.content.w,
          d: outside.content.d,
          count: outside.specs.length,
        });
        place(outside, 0, y, 0);
      }
      return {
        // every boundary, parents before children — the order they are drawn and listed in
        groups: [...groups, ...(outside.specs.length ? [outside] : [])],
        ...out,
        byKey: new Map(out.nodes.map((n) => [n.key, n])),
      };
    }

    function renderMap() {
      hideTip();
      if (!runMap) return;
      const trajs = trajectoriesOf();
      const lay = layoutMap(runMap, trajs);
      mapLay = lay;
      el.map.innerHTML = `<svg></svg><div class="map-ends"></div>`;
      el.map.classList.remove("far"); // labels are measured as they are drawn: none may be hidden

      const svg = d3.select(el.map).select("svg");
      const defs = svg.append("defs");
      for (const t of trajs)
        defs
          .append("marker")
          .attr("id", `map-arrow-${t.index}`)
          .attr("viewBox", "0 0 10 10")
          .attr("refX", 8)
          .attr("refY", 5)
          .attr("markerWidth", 4.8)
          .attr("markerHeight", 4.8)
          .attr("orient", "auto-start-reverse")
          .append("path")
          .attr("d", "M1.5,1.5 L8.5,5 L1.5,8.5 z")
          .attr("stroke", t.color)
          .attr("stroke-width", 2)
          .attr("stroke-linejoin", "round")
          .attr("fill", t.color);
      // the light comes from the left: one shading per boundary, and one for every box on them
      shading(defs, "map-shade-box", 0.5, 0.3);
      for (const g of lay.groups) if (g.platform) shading(defs, g.shadeId, g.w / (g.w + g.d), 0.18);
      mapG = svg.append("g");
      const floor = mapG.append("g").attr("class", "map-floor");
      for (const g of lay.groups)
        if (g.platform && !g.parent)
          floor.append("path").attr("d", path(outline(...platformBox(g), -LIP - 26, 1.4)));
      const scene = mapG.append("g");
      // each boundary with its folders on it, parents first — a nested one stands on its parent
      for (const g of lay.groups) {
        const pg = g.platform ? drawPlatform(scene, g) : scene.append("g");
        for (const p of lay.plates.filter((p) => p.group === g).sort((a, b) => a.depth - b.depth))
          drawPlate(pg, p);
        for (const e of lay.edges)
          if (e.group === g)
            pg.append("polyline")
              .attr("class", "map-fedge")
              .attr("points", pts(e.points.map(([x, y]) => iso(x, y, g.z))));
      }
      drawMembership(scene.append("g"), lay);
      const edges = scene.append("g");
      const steps = scene.append("g"); // their numbers, moved over the parts below
      // the unproven ones first, so they lie beneath the ones this run proved
      const { ran, unproven } = byProof(trajs);
      for (const t of [...unproven, ...ran]) drawTrajectory(edges, steps, t, lay);
      // over the paths, so a line never runs through a name
      const names = scene.append("g");
      for (const g of lay.groups) if (g.platform) drawBoundaryName(names, g);
      const things = scene.append("g");
      for (const n of [...lay.nodes].sort(
        (a, b) => a.x + a.y - (b.x + b.y) || a.group.z - b.group.z
      ))
        drawMapNode(things, n, trajs);
      steps.raise();

      svg.call(mapZoom).on("dblclick.zoom", null);
      svg.on("click", (ev) => {
        if (ev.target.closest(".map-node") || ev.target.closest(".map-traj")) return;
        // clears a focused node or boundary; which paths are drawn is the list's to change
        if (state.nodeFocus || state.boundaryFocus !== null) {
          state.nodeFocus = null;
          state.boundaryFocus = null;
          applyMapFocus(trajs);
        }
      });
      const box = scene.node().getBBox(); // the content, not the shadow under it
      mapBounds = { x0: box.x, y0: box.y, x1: box.x + box.width, y1: box.y + box.height };
      if (state.mapZoom) svg.call(mapZoom.transform, state.mapZoom);
      else fitMap(true);
      applyMapFocus(trajs);
    }

    const pts = (a) => a.map((p) => p.join(",")).join(" ");
    const path = (a) => `M${a.map((p) => p.map((v) => v.toFixed(2)).join(",")).join("L")}Z`;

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

    /** A solid under an `outline`: its side, `h` down, shaded by `shadeId`, then its top. */
    function solid(g, top, h, shadeId) {
      const by = (better) => top.reduce((k, p, i) => (better(p[0], top[k][0]) ? i : k), 0);
      const front = top.slice(
        by((a, b) => a > b),
        by((a, b) => a < b) + 1
      );
      const side = path([...front, ...front.map(([x, y]) => [x, y + h]).reverse()]);
      g.append("path").attr("class", "map-wall").attr("d", side);
      g.append("path").attr("class", "map-shade").attr("d", side).attr("fill", `url(#${shadeId})`);
      g.append("path").attr("class", "map-top").attr("d", path(top));
    }

    /** A side's shading: lit on the left face, dark on the right, turning at its front corner. */
    function shading(defs, id, front, depth) {
      const grad = defs.append("linearGradient").attr("id", id);
      const turn = Math.min(0.06, front / 2, (1 - front) / 2);
      for (const [at, dark] of [
        [front - turn, 0],
        [front + turn, depth],
      ])
        grad
          .append("stop")
          .attr("offset", at)
          .attr("stop-color", "#000")
          .attr("stop-opacity", dark);
    }

    /** A boundary's platform on the ground: a little wider than what stands on it. */
    const platformBox = (g) => {
      const pad = 0.3;
      return [g.x - pad, g.y - pad, g.x + g.w + pad, g.y + g.d + pad];
    };

    /**
     * A boundary's platform; returns its group, for the folders that lie on it. A nested one is raised on its parent's: its sides reach down to it. One that
     * no proof placed a node in (itself or nested) is drawn dimmed.
     */
    function drawPlatform(parent, g) {
      const [x0, y0, x1, y1] = platformBox(g);
      const c = [iso(x0, y0, g.z), iso(x1, y0, g.z), iso(x1, y1, g.z), iso(x0, y1, g.z)];
      const lip = g.parent ? RAISE : LIP;
      const pg = parent
        .append("g")
        .attr("class", `map-plat${g.parent ? " nested" : ""}${g.untouched ? " untouched" : ""}`)
        .attr("data-boundary", g.name);
      solid(pg, outline(x0, y0, x1, y1, g.z, 1), lip, g.shadeId);
      return pg;
    }

    /** A boundary's name, running along its platform's front-left edge up to the front corner. */
    function drawBoundaryName(parent, g) {
      const [x0, , x1, y1] = platformBox(g);
      const left = iso(x0, y1, g.z);
      const front = iso(x1 - 2.2, y1, g.z);
      const lip = g.parent ? RAISE : LIP;
      // on the platform's front-left edge, below its lip: clear of the nodes and paths on top
      const angle = (Math.atan2(front[1] - left[1], front[0] - left[0]) * 180) / Math.PI;
      // anchored under the lip. A boundary this run touched keeps its name one size on screen
      // (and the gap below the lip); one it never touched stays at map scale, receding with it
      const at = [front[0], front[1] + lip];
      const label = parent
        .append("text")
        .attr("class", `map-blabel${g.untouched ? " untouched" : ""}`)
        .attr("transform", `translate(${at}) rotate(${angle})`)
        .attr("y", 12)
        .attr("text-anchor", "end");
      if (!g.untouched)
        label
          .attr("data-at", at.join(","))
          .attr("data-rot", angle)
          .attr(
            "transform",
            `translate(${at}) rotate(${angle}) scale(${1 / (state.mapZoom?.k || 1)})`
          )
          .attr("y", 16);
      if (g.kind) label.append("tspan").attr("class", "map-bkind").text(`${g.kind} · `);
      label.append("tspan").text(g.name);
      label
        .on("mouseenter", (ev) => showTip(ev, boundaryTip(g), true))
        .on("mousemove", (ev) => moveTip(ev))
        .on("mouseleave", hideTip)
        .on("click", (ev) => {
          ev.stopPropagation();
          focusBoundary(g.name);
        });
    }

    /**
     * A folder or a file under a boundary's code: a faint inset plate, its name along its back
     * edge. Kept quiet on purpose — the nodes are the subject; the folders are where a reader
     * recognises the codebase from.
     */
    function drawPlate(parent, p) {
      const x0 = p.x;
      const y0 = p.y;
      const x1 = p.x + p.w;
      const y1 = p.y + p.d;
      const z = p.group.z;
      const c = [iso(x0, y0, z), iso(x1, y0, z), iso(x1, y1, z), iso(x0, y1, z)];
      const g = parent.append("g").attr("class", `map-plate ${p.type}`);
      g.append("path").attr("d", path(outline(x0, y0, x1, y1, z, p.type === "folder" ? 0.6 : 0.4)));
      // along the back-left edge, reading left to right from the plate's left corner
      const angle = (Math.atan2(c[0][1] - c[3][1], c[0][0] - c[3][0]) * 180) / Math.PI;
      const at = iso(x0 + 0.1, y1 - 0.5, z);
      g.append("text")
        .attr("class", "map-plabel")
        .attr("transform", `translate(${at}) rotate(${angle})`)
        .attr("dy", "0.9em")
        .text(p.name);
    }

    /** A member drawn next to its class or interface, in the same boundary: a faint line between. */
    function drawMembership(parent, lay) {
      const classes = new Map();
      for (const n of lay.nodes)
        if (n.spec.code && OWNER_KINDS.has(n.spec.code.symbolKind))
          classes.set(`${n.group.name}\u0000${n.spec.code.file}#${n.spec.code.symbol}`, n);
      for (const n of lay.nodes) {
        const c = n.spec.code;
        const owner =
          c && c.container && classes.get(`${n.group.name}\u0000${c.file}#${c.container}`);
        if (!owner || owner === n) continue;
        parent
          .append("line")
          .attr("class", "map-member")
          .attr("x1", owner.px)
          .attr("y1", owner.py)
          .attr("x2", n.px)
          .attr("y2", n.py);
      }
    }

    /**
     * What a boundary is: its kind, where it sits in the nesting, any meta, where its code lives.
     */
    function boundaryFacts(g) {
      const rows = [
        g.kind ? ["Kind", esc(g.kind)] : null,
        g.parent ? ["Inside", esc(g.parent)] : null,
        g.children.length ? ["Holds", g.children.map(esc).join(", ")] : null,
        g.root ? ["Code under", `<span class="mono">${esc(g.root)}/</span>`] : null,
        ...Object.entries(g.meta || {}).map(([k, v]) => [esc(k), esc(v)]),
        ["Nodes", String(g.count)],
        g.definedAt
          ? ["Declared", `<span class="mono">${esc(basename(g.definedAt))}</span>`]
          : null,
      ].filter(Boolean);
      return rows
        .map(
          ([k, v]) =>
            `<div class="map-tip-row"><span class="muted">${k}</span><span>${v}</span></div>`
        )
        .join("");
    }
    function boundaryTip(g) {
      return `<div class="tt">${esc(g.name)}</div>
        ${g.description ? `<div class="summary">${esc(g.description)}</div>` : ""}
        ${boundaryFacts(g)}`;
    }

    /** Light what stands in a boundary, and in the ones it holds; again to let go. */
    function focusBoundary(name) {
      state.boundaryFocus = state.boundaryFocus === name ? null : name;
      applyMapFocus(trajectoriesOf());
    }

    /** A path's lines go in `parent`, its numbered steps in `over`, which no part covers. */
    function drawTrajectory(parent, over, t, lay) {
      const NODE_MID = (n) => shapeOf(n.spec).tall / 2 - 4; // a node's middle, above its ground point
      const [g, top] = [parent, over].map((layer) =>
        layer
          .append("g")
          .attr("class", `map-traj ${t.status}${t.broken ? " broken" : ""}`)
          .attr("data-traj", t.name)
      );
      const both = d3.selectAll([g.node(), top.node()]); // one path, hovered as one
      // steps between the same two nodes, in either direction, fan out as separate arcs: up to
      // ARCS of them, spread evenly around the straight line (a fifth reuses the first's arc)
      const ARCS = 4;
      const pairKey = (e) => [e.from, e.to].sort().join("\u0000");
      const total = new Map();
      for (const e of t.edges) total.set(pairKey(e), (total.get(pairKey(e)) || 0) + 1);
      const seen = new Map();
      t.edges.forEach((edge, i) => {
        const a = lay.byKey.get(edge.from);
        const b = lay.byKey.get(edge.to);
        if (!a || !b || a === b) return;
        const pair = pairKey(edge);
        const nth = seen.get(pair) || 0;
        seen.set(pair, nth + 1);
        const arcs = Math.min(total.get(pair), ARCS);
        // measured in the pair's own frame (from its first node to its second), so a step back
        // and a step forth bend to opposite sides instead of retracing each other
        const side = edge.from === pair.split("\u0000")[0] ? 1 : -1;
        // from the source's middle to the target's: steps through one node meet at its center
        const ca = [a.px, a.py - NODE_MID(a)];
        const cb = [b.px, b.py - NODE_MID(b)];
        const dx = cb[0] - ca[0];
        const dy = cb[1] - ca[1];
        const len = Math.hypot(dx, dy) || 1;
        // neighbouring arcs' control points sit a tenth of the span apart, so they read as apart
        // at any distance; one arc alone stays on the line
        const gap = Math.max(40, len * 0.1);
        const off = ((nth % ARCS) - (arcs - 1) / 2) * gap * side;
        const nx = (-dy / len) * off;
        const ny = (dx / len) * off;
        const lift = Math.min(46, len * 0.18);
        const q = [(ca[0] + cb[0]) / 2 + nx, (ca[1] + cb[1]) / 2 - lift + ny];
        // the tip stops on a ring around the target's middle, on the side the curve arrives from
        const ex = cb[0] - q[0];
        const ey = cb[1] - q[1];
        const elen = Math.hypot(ex, ey) || 1;
        const ux = ex / elen;
        const uy = ey / elen;
        const { wide, tall } = shapeOf(b.spec);
        const ring = 1 / Math.hypot(ux / (wide + 8), uy / (tall / 2 + 7));
        const p0 = ca;
        const p1 = [cb[0] - ux * ring, cb[1] - uy * ring];
        const d = `M${p0[0]},${p0[1]} Q${q[0]},${q[1]} ${p1[0]},${p1[1]}`;
        // one step: its own hover target, which fades every node but the two it joins
        const hop = g.append("g").attr("class", "map-hop").attr("data-step", i);
        const mark = top.append("g").attr("class", "map-hop").attr("data-step", i);
        d3.selectAll([hop.node(), mark.node()])
          .on("mouseenter", (ev) => {
            both.classed("over", true);
            lightStep(t, i);
            // with every path drawn, the step alone doesn't say whose it is
            if (!state.trajFocus) showTip(ev, stepTip(t, edge.no ?? i + 1));
          })
          .on("mousemove", (ev) => moveTip(ev))
          .on("mouseleave", () => {
            both.classed("over", false);
            unlightStep();
            hideTip();
          });
        hop.append("path").attr("class", "map-hit").attr("d", d);
        // a gap in the ground's colour around the line, so it reads where paths cross
        hop.append("path").attr("class", "map-casing").attr("d", d);
        hop
          .append("path")
          .attr("class", "map-edge")
          .attr("d", d)
          .attr("stroke", t.color)
          .attr("marker-end", `url(#map-arrow-${t.index})`);
        hop.append("path").attr("class", "map-flow").attr("d", d); // which way it goes
        const along = (u) =>
          [0, 1].map((j) => (1 - u) ** 2 * p0[j] + 2 * u * (1 - u) * q[j] + u ** 2 * p1[j]);
        const mid = along(0.5);
        const badge = mark
          .append("g")
          .datum({ along })
          .attr("class", "map-step")
          .attr("data-at", mid.join(","))
          .attr("transform", `translate(${mid}) scale(${1 / (state.mapZoom?.k || 1)})`);
        badge.append("circle").attr("r", 10).attr("fill", t.color);
        badge
          .append("text")
          .attr("text-anchor", "middle")
          .attr("dy", "0.35em")
          .attr("fill", inkOn(t.color))
          .text(edge.no ?? i + 1);
        // what the relation is, beside its number: always on a picked path, on hover otherwise
        if (edge.label) {
          const tag = badge.append("g").attr("class", "map-elabel");
          const text = tag.append("text").attr("x", 16).attr("dy", "0.35em").text(edge.label);
          const bb = text.node().getBBox();
          tag
            .insert("rect", "text")
            .attr("x", bb.x - 5)
            .attr("y", bb.y - 2)
            .attr("width", bb.width + 10)
            .attr("height", bb.height + 4)
            .attr("rx", 4)
            .attr("stroke", t.color);
        }
      });
      both.on("click", (ev) => {
        ev.stopPropagation();
        revealTrajRow(t.name);
      });
    }

    /**
     * Slide each number of the picked path along its line to a spot clear of the path's parts,
     * their names and the numbers before it. It starts from the middle, and stays there when
     * nowhere is free. Sizes on screen depend on the zoom, so it is done again when that ends.
     */
    function settleSteps() {
      const t = state.trajFocus && trajectoriesOf().find((x) => x.name === state.trajFocus);
      if (!t || !mapLay) return;
      const k = state.mapZoom?.k || 1;
      const grow = Math.max(k, FAR);
      const taken = t.steps
        .map((key) => mapLay.byKey.get(key))
        .filter(Boolean)
        .flatMap((n) => {
          const [x, y] = [k * n.px, k * n.py];
          const size = k < FAR ? n.names.far : n.names.near;
          const top = y - k * (n.tall + 9);
          return [
            { x0: x - k * n.wide, x1: x + k * n.wide, y0: y - k * n.tall, y1: y + k * 12 },
            {
              x0: x - grow * size.left,
              x1: x + grow * size.right,
              y0: top - grow * size.h,
              y1: top,
            },
          ];
        });
      // from the middle outwards, either way
      const spots = Array.from(
        { length: 17 },
        (_, i) => 0.5 + (i % 2 ? -1 : 1) * Math.ceil(i / 2) * 0.045
      );
      d3.select(el.map)
        .selectAll(".map-traj.focused .map-step")
        .each(function (d) {
          const tag = this.querySelector(".map-elabel rect");
          const right = tag ? +tag.getAttribute("x") + +tag.getAttribute("width") : 12;
          const box = (u) => {
            const [x, y] = d.along(u).map((v) => v * k);
            return { x0: x - 14, x1: x + right + 3, y0: y - 14, y1: y + 14 };
          };
          const cover = (a) =>
            taken.reduce(
              (sum, b) =>
                sum +
                (b.weight || 1) *
                  Math.max(0, Math.min(a.x1, b.x1) - Math.max(a.x0, b.x0)) *
                  Math.max(0, Math.min(a.y1, b.y1) - Math.max(a.y0, b.y0)),
              0
            );
          const at = spots.reduce((best, u) => (cover(box(u)) < cover(box(best)) ? u : best));
          taken.push(box(at));
          // a covered number is worse than a covered label: weigh it again, many times over
          const [x, y] = d.along(at).map((v) => v * k);
          taken.push({ x0: x - 14, x1: x + 14, y0: y - 14, y1: y + 14, weight: 20 });
          this.dataset.at = d.along(at).join(",");
          this.setAttribute("transform", `translate(${this.dataset.at}) scale(${1 / k})`);
        });
    }

    /**
     * Light one step of a path — from its arrow on the map or its row in the panel below, alike:
     * the arrow and the two nodes it joins stay while the rest fades, a card by each node says
     * what it is, and the step's row is marked.
     */
    function lightStep(t, i) {
      unlightStep();
      const edge = t.edges[i];
      const root = d3.select(el.map).classed("hop-hover", true);
      root
        .selectAll(".map-hop")
        .filter(function () {
          return +this.dataset.step === i && this.parentNode.dataset.traj === t.name;
        })
        .classed("on", true)
        .raise(); // its label over any it overlaps
      root.selectAll(".map-node").classed("hop-end", function () {
        return this.dataset.key === edge.from || this.dataset.key === edge.to;
      });
      root.selectAll(".map-node.hop-end").style("--tone", t.color);
      const card = (key, role) => {
        const n = mapLay.byKey.get(key);
        if (!n) return "";
        return `<div class="map-end" data-key="${esc(key)}" style="--end:${t.color}">
          <div class="map-end-role"><b>${role}</b>${n.group.platform ? esc(n.group.name) : ""}</div>
          <div class="map-end-name">${esc(n.spec.label)}</div>
          <div class="map-end-sym">${esc(symbolLine(n.spec))}</div>
          ${n.spec.description ? `<div class="map-end-desc">${esc(n.spec.description)}</div>` : ""}
        </div>`;
      };
      el.map.querySelector(".map-ends").innerHTML =
        edge.from === edge.to
          ? card(edge.from, "from and to")
          : card(edge.from, "from") + card(edge.to, "to");
      placeEnds();
      if (state.trajFocus !== t.name) return;
      const row = el.lower.querySelector(`.map-er[data-step="${i}"]`);
      if (!row) return;
      row.classList.add("on");
      row.scrollIntoView({ block: "nearest" });
    }

    /** The picked path's parts wear its colour; every other one is neutral. */
    function tintNodes() {
      const t = trajectoriesOf().find((x) => x.name === state.trajFocus);
      d3.select(el.map)
        .selectAll(".map-node")
        .style("--tone", function () {
          return t && t.steps.includes(this.dataset.key) ? t.color : null;
        });
    }

    function unlightStep() {
      const root = d3.select(el.map).classed("hop-hover", false);
      tintNodes();
      root.selectAll(".map-hop.on").classed("on", false);
      root.selectAll(".hop-end").classed("hop-end", false);
      const ends = el.map.querySelector(".map-ends");
      if (ends) ends.innerHTML = "";
      el.lower.querySelectorAll(".map-er.on").forEach((x) => x.classList.remove("on"));
    }

    /**
     * Stand the lit step's cards by their nodes, at one size whatever the zoom. Each goes on the
     * far side of its node from the other, so neither covers the arrow between them, and is kept
     * inside the view: a node scrolled off it still has its card at the edge.
     */
    function placeEnds() {
      const cards = [...el.map.querySelectorAll(".map-end")];
      if (!cards.length) return;
      const GAP = 10;
      const { x: tx, y: ty, k } = state.mapZoom || d3.zoomIdentity;
      const W = el.map.clientWidth;
      const H = el.map.clientHeight;
      const keep = (v, size, max) => Math.max(GAP, Math.min(v, max - size - GAP));
      const at = cards.map((c) => {
        const n = mapLay.byKey.get(c.dataset.key);
        return {
          c,
          w: c.offsetWidth,
          h: c.offsetHeight,
          x: tx + k * n.px,
          top: ty + k * (n.py - n.tall) - GAP,
          foot: ty + k * (n.py + 20) + GAP,
        };
      });
      at.forEach((a, i) => {
        const b = at[1 - i];
        const below = !!b && a.foot - b.foot > 40;
        // a quarter of the card reaches over towards the other node, the rest leans away
        const lean = !b || Math.abs(a.x - b.x) < 40 ? 0.5 : a.x < b.x ? 0.75 : 0.25;
        a.left = keep(a.x - a.w * lean, a.w, W);
        a.y = keep(below ? a.foot : a.top - a.h, a.h, H);
      });
      const [a, b] = at;
      const badge = el.map.querySelector(".map-hop.on .map-step");
      if (a && b && badge) {
        const view = el.map.getBoundingClientRect();
        const r = badge.getBoundingClientRect();
        const step = { left: r.left - view.left, y: r.top - view.top, w: r.width, h: r.height };
        const hit = (p, q) =>
          p.left < q.left + q.w && q.left < p.left + p.w && p.y < q.y + q.h && q.y < p.y + p.h;
        if (hit(a, b) || hit(a, step) || hit(b, step)) {
          // near nodes: side by side in the order they stand, clear above the whole step or below it
          const top = Math.min(a.top, b.top, step.y - GAP);
          const foot = Math.max(a.foot, b.foot, step.y + step.h + GAP);
          const tallest = Math.max(a.h, b.h);
          const above = top - tallest >= GAP || top > H - foot;
          const [l, rt] = a.x <= b.x ? [a, b] : [b, a];
          const both = l.w + GAP + rt.w;
          l.left = keep((a.x + b.x) / 2 - both / 2, both, W);
          rt.left = l.left + l.w + GAP;
          for (const p of at) p.y = keep(above ? top - p.h : foot, p.h, H);
        }
      }
      for (const p of at) p.c.style.transform = `translate(${p.left}px, ${p.y}px)`;
    }

    function stepTip(t, no) {
      return `<div class="tt">${esc(t.name)}</div><div class="ts">step ${no} of ${t.edges.length}</div>`;
    }

    /** A box by kind: half its width and its height, px. */
    const BOXES = {
      code: [29, 60],
      "code:function": [29, 60],
      "code:action": [29, 60],
      "code:om": [29, 60],
      "code:class": [34, 80],
      "code:interface": [34, 56],
      "code:type": [30, 38],
      "code:enum": [30, 38],
      "code:method": [22, 46],
      "code:getter": [22, 46],
      "code:property": [22, 46],
      "code:const": [29, 28],
      "code:variable": [29, 28],
      "code:module": [37, 49],
      service: [26, 84],
      process: [26, 84],
      environment: [38, 24],
      command: [38, 24],
    };
    const DRUM = { r: 29, h: 56 };

    /** What shape a node is, half its width, and how tall it stands. */
    function shapeOf(spec) {
      const kind = spec.code ? `code:${spec.code.symbolKind}` : spec.kind;
      const box = BOXES[kind];
      if (box) return { kind: "box", wide: box[0], h: box[1], tall: box[1] + box[0] / 2 };
      if (kind === "storage") return { kind, wide: DRUM.r, tall: DRUM.h + DRUM.r / 2 };
      if (kind === "actor") return { kind, wide: 24, tall: 68 };
      return { kind: "gem", wide: 22, tall: 66 };
    }

    /** The node's shape, standing on its shadow. Its colour is the node's `--tone`. */
    function drawShape(g, { kind, wide, h }) {
      g.append("ellipse")
        .attr("class", "map-ring")
        .attr("rx", wide + 10)
        .attr("ry", (wide + 10) / 2);
      const add = (cls, d) => g.append("path").attr("class", cls).attr("d", d);
      const shadeBox = (d) => add("map-shade", d).attr("fill", "url(#map-shade-box)");
      if (kind === "box") {
        const s = wide / ISO_W; // half a side, in world units
        solid(g, outline(-s, -s, s, s, h, s * 0.4), h, "map-shade-box");
      } else if (kind === "storage") {
        const { r, h: tall } = DRUM;
        const ry = r / 2;
        const side = `M${-r},${-tall} L${-r},0 A${r},${ry} 0 0 0 ${r},0 L${r},${-tall} Z`;
        add("map-wall", side);
        shadeBox(side);
        for (const k of [tall / 3, (2 * tall) / 3])
          add("map-band", `M${-r},${-k} A${r},${ry} 0 0 0 ${r},${-k}`);
        g.append("ellipse").attr("class", "map-top").attr("cy", -tall).attr("rx", r).attr("ry", ry);
      } else if (kind === "actor") {
        const body = "M-24,0 C-24,-48 24,-48 24,0 A24,10 0 0 1 -24,0 Z";
        add("map-wall", body);
        shadeBox(body);
        g.append("circle").attr("class", "map-top").attr("cy", -52).attr("r", 16);
      } else {
        add("map-top", "M0,-66 L-22,-36 L0,-6 Z");
        add("map-wall", "M0,-66 L22,-36 L0,-6 Z");
      }
    }

    function drawMapNode(parent, n, trajs) {
      const g = parent
        .append("g")
        .attr("class", "map-node")
        .attr("data-node", n.spec.id)
        .attr("data-key", n.key)
        .attr("transform", `translate(${n.px},${n.py})`);
      const shape = shapeOf(n.spec);
      drawShape(g, shape);
      n.tall = shape.tall;
      n.wide = shape.wide;
      // the model's label, and under it what the node is — the symbol, or its kind. From far off
      // only the name is drawn, at a size that still reads
      const label = g
        .append("g")
        .attr("class", "map-label")
        .attr("data-y", -shape.tall - 9)
        .attr("transform", labelAt);
      /** Lines of text in a rounded plate standing on the label's ground. */
      const plate = (cls, lines) => {
        const p = label.append("g").attr("class", cls);
        const rect = p.append("rect");
        const text = p.append("text").attr("text-anchor", "middle");
        lines.forEach(([line, c], i) =>
          text
            .append("tspan")
            .attr("class", c)
            .attr("x", 0)
            .attr("y", -8 - 14 * (lines.length - 1 - i))
            .text(line)
        );
        const bb = text.node().getBBox();
        rect
          .attr("x", bb.x - 8)
          .attr("y", bb.y - 4)
          .attr("width", bb.width + 16)
          .attr("height", -bb.y + 4)
          .attr("rx", 6);
        return { p, bb };
      };
      const name = truncate(n.spec.label, 34);
      const hasCode = mapCodeTabs(n.spec).length > 0;
      const { p: farLabel, bb: far } = plate("map-far", [[name, "map-name"]]);
      const { p: near, bb } = plate("map-near", [
        [name, "map-name"],
        [truncate(symbolLine(n.spec), 40), "map-sym"],
      ]);
      // how far each reaches from the node's middle, the code button included
      const reach = (b, more) => ({
        left: b.width / 2 + 8,
        right: b.width / 2 + 8 + more,
        h: 4 - b.y,
      });
      n.names = { far: reach(far, hasCode ? 26 : 0), near: reach(bb, hasCode ? 26 : 0) };
      // the code it stands for, in the same popover the timeline and flow use: on either label
      const codeButton = (label, b) => {
        const btn = label
          .append("g")
          .attr("class", "map-code")
          .attr("data-show-code", "")
          .attr("transform", `translate(${b.x + b.width + 22},${b.y / 2 - 2})`);
        // reaches back to the label, so the pointer never leaves the part on its way here
        btn.append("path").attr("class", "map-code-pad").attr("d", "M-16,-11H13V11H-16Z");
        btn
          .append("rect")
          .attr("class", "map-code-box")
          .attr("x", -11)
          .attr("y", -9)
          .attr("width", 22)
          .attr("height", 18)
          .attr("rx", 6);
        btn.append("text").attr("text-anchor", "middle").attr("dy", "0.35em").text("</>");
        btn
          .on("mouseenter", (ev) => {
            ev.stopPropagation();
            showTip(ev, `<div class="tt">Show the code</div>`);
          })
          .on("mouseleave", hideTip)
          .on("click", (ev) => {
            ev.stopPropagation();
            toggleMapCode(n.spec, ev);
          });
      };
      if (hasCode) {
        codeButton(farLabel, far);
        codeButton(near, bb);
      }
      // hovering one copy of a node lights every copy — the same code in another boundary
      const twins = (on) =>
        d3
          .select(el.map)
          .selectAll(".map-node")
          .filter(function () {
            return this.dataset.node === n.spec.id;
          })
          .classed("twin", on);
      g.on("mouseenter", (ev) => {
        twins(true);
        if (g.node().nextSibling) g.raise(); // its code button, over the labels beside it
        showTip(ev, mapNodeTip(n, trajs), true);
      })
        .on("mousemove", (ev) => moveTip(ev))
        .on("mouseleave", () => {
          twins(false);
          hideTip();
        })
        .on("click", (ev) => {
          ev.stopPropagation();
          state.nodeFocus = state.nodeFocus === n.spec.id ? null : n.spec.id;
          applyMapFocus(trajs);
        });
    }

    /**
     * A map node's code: its declaration ("Source", found when the run finalized) and, for a
     * `node(...)` — the `node({ ref })` escape hatch — the call that declared it ("Node"). A code
     * value passed directly has no `node(...)` call, so it shows its declaration alone.
     */
    function mapCodeTabs(s) {
      const tabs = [];
      if (s.code && codeOf(s.code.site))
        tabs.push({ key: "code", label: "Source", site: s.code.site });
      if (s.definedAt && codeOf(s.definedAt))
        tabs.push({ key: "node", label: "Node", site: s.definedAt });
      return tabs;
    }
    function toggleMapCode(s, ev, want) {
      const key = `map:${s.id}`;
      if (codeFor === key && !want) return closeCode();
      const tabs = mapCodeTabs(s);
      if (!tabs.length) return;
      const tab = tabs.find((t) => t.key === want) || tabs[0];
      hideTip();
      codeTab = tab.key;
      const site = tab.site;
      const rel = relOf(site);
      const line = (/:(\d+)(?::\d+)?$/.exec(site) || [])[1] || "";
      codeEl.innerHTML = `<div class="cp-head">
          <span class="cp-path" title="${esc(site)}">${esc(rel)}<span class="muted">${line ? ":" + line : ""}</span></span>
          <button class="icon-btn" data-a="copy" aria-label="Copy path">${svgIcon("copy")}</button>
          <a class="icon-btn" href="${esc(editorUrl(site))}" aria-label="Open in VS Code">${svgIcon("external")}</a>
          <span class="cp-name">${esc(s.label)}</span>
          <button class="icon-btn" data-a="close" aria-label="Close">${svgIcon("close")}</button>
        </div>
        ${tabs.length > 1 ? `<div class="cp-tabs">${tabs.map((t) => `<button class="tab ${t === tab ? "active" : ""}" data-tab="${t.key}">${esc(t.label)}</button>`).join("")}</div>` : ""}
        <div class="cp-body">${codeHtml(site)}</div>`;
      codeEl
        .querySelector('[data-a="copy"]')
        .addEventListener("click", () => copy(rel, `Copied ${rel}`));
      codeEl.querySelector('[data-a="close"]').addEventListener("click", closeCode);
      codeEl
        .querySelectorAll(".cp-tabs .tab")
        .forEach((b) => b.addEventListener("click", () => toggleMapCode(s, null, b.dataset.tab)));
      showPop(key, ev);
    }

    /**
     * An action a proof's evidence came from, in a small popover at the click — what the details
     * panel would say first, and what this proof recorded from it — so the map stays on screen.
     */
    function toggleActionPop(n, ev, evidence) {
      const key = `act:${n.id}`;
      if (codeFor === key) return closeCode();
      hideTip();
      const asserts = evidence.filter((e) => e.assert !== undefined);
      const failed = asserts.filter((e) => !e.passed).length;
      const shots = evidence.length - asserts.length;
      const plural = (k, what) => `${k} ${what}${k === 1 ? "" : "s"}`;
      const recorded = [
        asserts.length
          ? plural(asserts.length, "assert") + (failed ? ` (${failed} failed)` : "")
          : "",
        shots ? plural(shots, "snapshot") : "",
      ].filter(Boolean);
      const site = userSite(n);
      codeEl.innerHTML = `<div class="cp-head">${whoHtml(n)}
          <button class="icon-btn" data-a="close" aria-label="Close">${svgIcon("close")}</button>
        </div>
        <div class="cp-body map-act-body">
          <div class="kv">
            <div class="k">Duration</div><div class="v">${fmtDur(n.duration)}</div>
            ${isProof(n.v) ? proofRows(n.v.proof) : ""}
            ${site ? `<div class="k">${siteLabel(n)}</div><div class="v"><a href="${esc(editorUrl(site))}" title="${esc(site)}">${esc(basename(sourceOf(n)))}</a></div>` : ""}
            ${recorded.length ? `<div class="k">This proof</div><div class="v">${recorded.join(" · ")}</div>` : ""}
            ${n.v.description ? descriptionRows(n.v.description) : ""}
          </div>
          <button class="linkish" data-a="timeline">${svgIcon("timeline")}Show in timeline</button>
        </div>`;
      codeEl.querySelector('[data-a="close"]').addEventListener("click", closeCode);
      codeEl.querySelector('[data-a="timeline"]').addEventListener("click", () => {
        setView("timeline");
        select(n.id);
        revealRow(n, "center");
      });
      showPop(key, ev, "map-act");
    }

    /**
     * Dim what is not focused: a trajectory and its steps, a node (every copy of it) and the
     * paths through it, or a boundary: what stands in it and the boundaries it holds.
     */
    function applyMapFocus(trajs) {
      const root = d3.select(el.map);
      unlightStep();
      const tf = state.trajFocus && trajs.find((t) => t.name === state.trajFocus);
      const nf = state.nodeFocus;
      const drawn = tf ? [tf] : trajs;
      const through = nf ? drawn.filter((t) => t.ids.includes(nf)) : [];
      const open =
        state.boundaryFocus !== null &&
        mapLay &&
        mapLay.groups.find((g) => g.platform && g.name === state.boundaryFocus);
      const litTraj = (name) => (nf ? through.some((t) => t.name === name) : true);
      // node copies, by `id@boundary`
      const litNodes = nf
        ? new Set([
            ...mapLay.nodes.filter((n) => n.spec.id === nf).map((n) => n.key),
            ...through.flatMap((t) => t.steps),
          ])
        : tf
          ? new Set(tf.steps)
          : open
            ? new Set(mapLay.nodes.filter((n) => open.subtree.has(n.group.name)).map((n) => n.key))
            : null;
      // a focused path is shown alone: switching paths switches what the map draws
      root.selectAll(".map-traj").classed("hidden", function () {
        return !!tf && this.dataset.traj !== tf.name;
      });
      root.selectAll(".map-traj").classed("dim", function () {
        return !litTraj(this.dataset.traj);
      });
      // a picked path shows every step's label; with all paths drawn, hovering one shows its own
      root.classed("path-picked", !!tf);
      root.selectAll(".map-traj").classed("focused", function () {
        return !!tf && this.dataset.traj === tf.name;
      });
      root.selectAll(".map-node").classed("dim", function () {
        return litNodes ? !litNodes.has(this.dataset.key) : false;
      });
      root.selectAll(".map-label").attr("transform", labelAt);
      root.selectAll(".map-node").classed("focus", function () {
        return this.dataset.node === nf;
      });
      settleSteps();
    }

    /** Pick one path, letting go of any other; picking it again, or `null`, draws them all. */
    function focusTrajectory(name, trajs) {
      state.trajFocus = state.trajFocus === name ? null : name;
      state.nodeFocus = null;
      applyMapFocus(trajs);
      syncPathPanels(trajs);
      if (state.trajFocus) fitPath(state.trajFocus);
      else fitMap();
    }

    /** Zoom the map in on one path: its landmarks, with room around them for labels. */
    function fitPath(name) {
      const t = trajectoriesOf().find((x) => x.name === name);
      const pts = t && mapLay ? t.steps.map((k) => mapLay.byKey.get(k)).filter(Boolean) : [];
      if (!pts.length) return;
      const pad = 140;
      fitMap(
        false,
        {
          x0: Math.min(...pts.map((n) => n.px)) - pad,
          y0: Math.min(...pts.map((n) => n.py)) - pad,
          x1: Math.max(...pts.map((n) => n.px)) + pad,
          y1: Math.max(...pts.map((n) => n.py)) + pad,
        },
        1.4
      );
    }

    /** Scroll a path's row in the list at the right into view, and flash it. */
    function revealTrajRow(name) {
      const row = [...el.details.querySelectorAll(".map-t")].find((x) => x.dataset.traj === name);
      if (!row) return;
      row.scrollIntoView({ block: "nearest" });
      row.classList.remove("flash");
      void row.offsetWidth;
      row.classList.add("flash");
    }

    /** From a proof node anywhere in the report: the Map tab, showing that path alone. */
    function showPathOnMap(name) {
      state.trajFocus = name;
      state.nodeFocus = null;
      state.boundaryFocus = null;
      if (state.view === "map") {
        const trajs = trajectoriesOf();
        applyMapFocus(trajs);
        syncPathPanels(trajs);
      } else setView("map");
      fitPath(name);
      revealTrajRow(name);
    }

    const badgeHtml = (t) =>
      t.status === "unproven"
        ? `<span class="map-badge unproven" title="not proven in this run">${svgIcon("circle")}</span>`
        : `<span class="map-badge ${t.ok ? "ok" : "bad"}" title="${t.ok ? "proven" : "an assert failed"}">${svgIcon(t.ok ? "check" : "x")}</span>`;

    /**
     * The Map tab's right panel, in place of Action details: every path, to pick one from. The
     * ones this run didn't prove come last, greyed under a heading of their own; they can still be
     * picked, to read the flow. A trajectory with paths on both sides is named in both.
     */
    function renderPathList(trajs) {
      const { ran, unproven } = byProof(trajs);
      const row = (t, i, list) => {
        const first = list.findIndex((x) => x.trajectory === t.trajectory) === i;
        const head = first
          ? `<div class="map-th"><span class="map-th-name">${esc(t.trajectory)}</span>${t.desc ? `<span class="map-th-desc">${esc(t.desc)}</span>` : ""}</div>`
          : "";
        return `${head}<button class="map-t ${t.status}" data-traj="${esc(t.name)}">
            <span class="map-sw${t.broken ? " broken" : ""}" style="--path:${t.color}"></span>
            <span class="map-pno">${t.pathNo}</span>
            <span class="map-t-name">${esc(t.path)}</span>
            ${t.proofs.length > 1 ? `<span class="muted">×${t.proofs.length}</span>` : ""}
            ${badgeHtml(t)}
          </button>`;
      };
      const rest = unproven.length
        ? `<div class="map-rest"><div class="map-rest-h">Not proven in this run</div>${unproven.map(row).join("")}</div>`
        : "";
      el.details.innerHTML = `<div class="dh">Trajectories<button class="map-all" title="Draw every path">All paths</button></div>
        <div class="scroll map-trajs">${ran.map(row).join("")}${rest}</div>`;
      el.details
        .querySelectorAll(".map-t")
        .forEach((b) => b.addEventListener("click", () => focusTrajectory(b.dataset.traj, trajs)));
      el.details
        .querySelector(".map-all")
        .addEventListener("click", () => focusTrajectory(null, trajs));
      markPicked();
    }

    /** Mark the picked path in the list, in place: the row keeps its scroll and keyboard focus. */
    function markPicked() {
      const mark = (b, on) => {
        b.classList.toggle("active", on);
        b.setAttribute("aria-pressed", String(on));
      };
      el.details
        .querySelectorAll(".map-t")
        .forEach((b) => mark(b, b.dataset.traj === state.trajFocus));
      mark(el.details.querySelector(".map-all"), !state.trajFocus);
    }

    function syncPathPanels(trajs) {
      markPicked();
      renderPath(trajs);
    }

    /** The Map tab's bottom panel, in place of Snapshots, Logs and the rest: the picked path. */
    function renderPath(trajs) {
      const t = trajs.find((x) => x.name === state.trajFocus);
      if (!t) {
        el.lower.innerHTML = `<div class="tabs map-ph"><span class="map-ph-name">All paths</span></div>
          <div class="body muted">Pick a path at the right to follow it step by step.</div>`;
        return;
      }
      el.lower.innerHTML = `<div class="tabs map-ph">
          <span class="map-sw${t.broken ? " broken" : ""}" style="--path:${t.color}"></span>
          <span class="map-ph-traj">${esc(t.trajectory)}</span>
          <span class="map-ph-name">${esc(t.path)}</span>
          ${badgeHtml(t)}
          <span class="muted">${t.edges.length} step${t.edges.length === 1 ? "" : "s"}</span>
        </div>
        <div class="body map-path">${edgesHtml(t)}${proofsHtml(t)}</div>`;
      el.lower.querySelectorAll(".map-er").forEach((row) => {
        const light = () => lightStep(t, +row.dataset.step);
        row.addEventListener("mouseenter", light);
        row.addEventListener("mouseleave", unlightStep);
        row.addEventListener("focus", light);
        row.addEventListener("blur", unlightStep);
      });
      // an action a proof's evidence came from: a popover on it, never another tab
      el.lower.querySelectorAll(".map-e").forEach((b) =>
        b.addEventListener("click", (ev) => {
          const n = model.nodes.find((x) => x.v.path === b.dataset.node);
          if (!n) return;
          const p = t.proofs[+b.closest(".map-proof").dataset.proof];
          toggleActionPop(
            n,
            ev,
            p.evidence.filter((e) => e.node === n.v.path)
          );
        })
      );
    }

    /** What proved a path in this run: each proof's records, and where both were written. */
    function proofsHtml(t) {
      const evidenceHtml = (e) =>
        e.assert !== undefined
          ? `<button class="map-e ${e.passed ? "ok" : "bad"}" data-node="${esc(e.node)}" title="${esc(e.node)} · #${e.sequence}"><span class="map-e-ic">${e.passed ? "⊨" : "⊭"}</span>${esc(e.assert)}</button>`
          : `<button class="map-e" data-node="${esc(e.node)}" title="${esc(e.file)}"><span class="map-e-ic">${svgIcon("camera")}</span>${esc(e.snapshot)}</button>`;
      const site = (s, what) =>
        s
          ? `<a href="${esc(editorUrl(s))}" title="${esc(s)}">${esc(what)} ${esc(basename(s))}</a>`
          : "";
      if (!t.proofs.length)
        return `<div class="map-proofs"><div class="muted">Not proven in this run.</div><div class="map-sites">${site(t.definedAt, "declared")}</div></div>`;
      return `<div class="map-proofs">${t.proofs
        .map(
          (p, i) => `<div class="map-proof" data-proof="${i}">
            ${t.proofs.length > 1 ? `<div class="map-proof-h">proof ${i + 1} · <span class="mono">${esc(p.node)}</span></div>` : ""}
            ${p.evidence.map(evidenceHtml).join("")}
            <div class="map-sites">${[site(t.definedAt, "declared"), site(p.provenAt, "proven")].filter(Boolean).join('<span class="sep">·</span>')}</div>
          </div>`
        )
        .join("")}</div>`;
    }

    function mapNodeTip(n, trajs) {
      const s = n.spec;
      const through = trajs.filter((t) => t.ids.includes(s.id));
      const places = s.placements;
      const rows = [
        ["Boundary", n.group.platform ? esc(n.group.name) : "outside every boundary"],
        places.length > 1 ? ["Placed in", places.map(esc).join(", ")] : null,
        s.code ? ["Code", `<span class="mono">${esc(symbolLine(s))}</span>`] : null,
        s.code
          ? ["File", `<span class="mono">${esc(relOf(s.code.site))}:${s.code.line}</span>`]
          : null,
        s.definedAt ? ["Node", `<span class="mono">${esc(basename(s.definedAt))}</span>`] : null,
        through.length ? ["Paths", through.map((t) => esc(t.name)).join(", ")] : null,
      ].filter(Boolean);
      return `<div class="tt">${esc(s.label)}</div>
        <div class="tmeta"><span>${esc(s.kind)}</span><span class="sep">·</span><span class="mono">${esc(s.id)}</span></div>
        ${s.description ? `<div class="summary">${esc(s.description)}</div>` : ""}
        ${rows.map(([k, v]) => `<div class="map-tip-row"><span class="muted">${k}</span><span>${v}</span></div>`).join("")}`;
    }

    /**
     * A node copy's label, by `id@boundary` — with `@boundary` when the node stands in more than
     * one place, so the list says which copy an edge runs through.
     */
    function copyLabel(key) {
      const n = mapLay && mapLay.byKey.get(key);
      if (!n) return esc(key);
      const s = n.spec;
      const copies = s.placements.length;
      return copies > 1
        ? `${esc(s.label)}<span class="muted">@${esc(n.group.name || "outside")}</span>`
        : esc(s.label);
    }

    /** A path's steps, numbered as on the scene: `1  A → B  via`. Hovering one lights it there. */
    function edgesHtml(t) {
      return `<div class="map-edges">${t.edges
        .map(
          (e, i) =>
            `<div class="map-er" data-step="${i}" tabindex="0"><span class="map-n" style="background:${t.color};color:${inkOn(t.color)}">${e.no ?? i + 1}</span><span>${copyLabel(e.from)}<span class="map-arrow"> → </span>${copyLabel(e.to)}${e.label ? ` <span class="muted">· ${esc(e.label)}</span>` : ""}</span></div>`
        )
        .join("")}</div>`;
    }

    function fitMap(instant, b = mapBounds, maxK = 1.6) {
      const svg = d3.select(el.map).select("svg");
      if (svg.empty() || !b) return;
      const w = el.map.clientWidth;
      const h = el.map.clientHeight;
      const k = Math.min(maxK, Math.min(w / (b.x1 - b.x0), h / (b.y1 - b.y0)) * 0.82);
      const t = d3.zoomIdentity
        .translate(w / 2 - (k * (b.x0 + b.x1)) / 2, h / 2 - (k * (b.y0 + b.y1)) / 2)
        .scale(k);
      (instant ? svg : svg.transition().duration(250)).call(mapZoom.transform, t);
    }

    // ── selection + details ──
    function select(id, tab) {
      state.selected = id;
      if (tab) state.detailOpen.add(tab);
      el.tree
        .querySelectorAll(".row")
        .forEach((r) => r.classList.toggle("selected", r.dataset.id === id));
      if (chartSvg) {
        chartSvg.selectAll("rect.bar").classed("selected", (n) => n.id === id);
        chartSvg.selectAll("g.r").classed("sel", (n) => n.id === id);
      }
      d3.select(el.flow)
        .selectAll("g.flow-card")
        .classed("selected", (n) => n.id === id);
      renderDetails();
    }
    function focusNode(n) {
      const pad = Math.max(n.end - n.start, 50) * 0.08;
      zoomToDomain(n.start - pad, n.end + pad);
    }
    function revealRow(n, block) {
      let p = n.parent;
      let changed = false;
      while (p) {
        if (state.collapsed.delete(p.id)) changed = true;
        p = p.parent;
      }
      if (changed && state.view === "timeline") renderTimeline();
      const row = el.tree.querySelector(`.row[data-id="${CSS.escape(n.id)}"]`);
      if (row) row.scrollIntoView({ block: block || "nearest" });
    }

    /**
     * Bring a gallery item into view in whichever graph is showing: select its node, pin its
     * time, pan (keeping the zoom) so that time is on screen, and pulse its mark.
     */
    function locate(g) {
      if (!g) return;
      locateAt(g.node, g.t, (m) => m.gallery === g, "snapshots");
    }
    /** Select `node` (on `tab`), pin `t` and pan to it, then pulse the marks `matchMark` accepts. */
    function locateAt(node, t0, matchMark, tab) {
      const g = { node, t: t0 };
      if (g.node) select(g.node.id, tab);
      if (state.view === "flow") {
        if (g.node) centerFlowOn(g.node);
        return;
      }
      if (g.t != null) {
        state.pin = g.t;
        const [a, b] = xz().domain();
        if (g.t < a || g.t > b) {
          const k = state.zoom.k;
          const t = d3.zoomIdentity.translate(W / 2 - k * baseX(g.t), 0).scale(k);
          const { z, sel } = activeZoom();
          sel.call(z.transform, t);
        } else redrawX();
      }
      if (g.node && state.view === "timeline") revealRow(g.node, "center");
      flash(matchMark);
    }
    function flash(matchMark) {
      if (chartSvg) {
        chartSvg.selectAll("line.pin").classed("flash", false).node()?.getBoundingClientRect();
        chartSvg.selectAll("line.pin").classed("flash", true);
      }
      if (chartSvg) {
        const hit = chartSvg
          .selectAll("circle.mark")
          .filter((d) => matchMark(d.m) || d.more.some(matchMark));
        hit.classed("flash", false).node()?.getBoundingClientRect();
        hit.classed("flash", true);
      }
      setTimeout(() => d3.selectAll(".flash").classed("flash", false), 1800);
    }
    function centerFlowOn(n) {
      const svg = d3.select(el.flow).select("svg");
      const p = flowPos.get(n.id);
      if (svg.empty() || !p) return;
      const k = Math.max(0.8, d3.zoomTransform(svg.node()).k);
      const t = d3.zoomIdentity
        .translate(el.flow.clientWidth / 2 - k * p.x, el.flow.clientHeight / 2 - k * p.y)
        .scale(k);
      svg.transition().duration(300).call(flowZoom.transform, t);
    }

    /** An action's icon, name and status: the head of the details panel and of its popover. */
    function whoHtml(n) {
      const color = colorOf(n);
      return `<div class="who">
          <span class="icon" style="color:${color};background:${alpha(color, 0.16)}">${svgIcon(iconOf(n))}</span>
          <span class="nm" title="${esc(n.name)}">${esc(displayName(n))}</span>
          <span class="pill"><span class="dot ${n.status}"></span>${esc(n.status)}</span>
        </div>`;
    }

    function renderDetails() {
      el.details.classList.toggle("map-panel", state.view === "map");
      if (state.view === "map") return renderPathList(trajectoriesOf());
      const n = model.byId.get(state.selected) || model.root;
      const call = callOf(n);
      el.details.innerHTML = `
        <div class="dh">Action details</div>
        ${whoHtml(n)}
        <div class="scroll">
          ${call ? `<div class="tcall who-call">${callHtml(n, call)}</div>` : ""}
          <div class="kv">
            <div class="k">Duration</div><div class="v">${fmtDur(n.duration)}</div>
            ${isProof(n.v) ? proofRows(n.v.proof) : ""}
            ${n.v.description ? descriptionRows(n.v.description) : ""}
            ${n.v.tags.length ? `<div class="k">Tags</div><div class="v">${chipsHtml(n.v.tags, Infinity, 40)}</div>` : ""}
            ${n.v.mcp ? `<div class="k">MCP</div><div class="v"><span class="badge-inline">${esc(n.v.mcp.mode)}</span></div>` : ""}
            <div class="k">Id</div><div class="v mono-sm">${esc(n.id)}</div>
            ${
              userSite(n)
                ? `<div class="k">${siteLabel(n)}</div><div class="v defined">
              <button class="icon-btn" data-copy-source aria-label="Copy relative path">${svgIcon("copy")}</button>
              ${hasPopup(n) ? `<button class="icon-btn" data-show-code aria-label="Show source">${svgIcon("code")}</button>` : ""}
              <a class="icon-btn" href="${esc(editorUrl(userSite(n)))}" aria-label="Open in VS Code" data-tip-text="Open in VS Code">${svgIcon("external")}</a>
              <span class="defined-name" >${esc(basename(sourceOf(n)))}</span>
            </div>`
                : ""
            }
          </div>
          <div class="acc">${detailSections(n)
            .map((sec) =>
              sec.empty
                ? `<div class="acc-sec empty"><div class="acc-h">${svgIcon("chevron")}<span>${esc(sec.title)}</span><span class="acc-n">0</span></div></div>`
                : `<details class="acc-sec ${sec.key}" data-sec="${sec.key}" ${state.detailOpen.has(sec.key) ? "open" : ""}>
                    <summary class="acc-h">${svgIcon("chevron")}<span>${esc(sec.title)}</span>${sec.count != null ? `<span class="acc-n">${sec.count}</span>` : ""}</summary>
                    <div class="acc-b">${sec.body()}</div>
                  </details>`
            )
            .join("")}</div>
        </div>`;
      const copySrc = el.details.querySelector("[data-copy-source]");
      if (copySrc) {
        copySrc.addEventListener("click", () => copySource(n));
        copySrc.addEventListener("mouseenter", (ev) =>
          showTip(
            ev,
            `<div class="mono">${esc(sourceOf(n))}</div><div class="hint">Click (or press <kbd>C</kbd>) to copy</div>`
          )
        );
        copySrc.addEventListener("mousemove", (ev) => moveTip(ev));
        copySrc.addEventListener("mouseleave", hideTip);
      }
      wireValue(el.details, n);
      const showCode = el.details.querySelector("[data-show-code]");
      if (showCode) {
        showCode.addEventListener("click", (ev) => toggleCode(n, ev));
        showCode.addEventListener("mouseenter", (ev) => showTip(ev, popupTip(n)));
        showCode.addEventListener("mouseleave", hideTip);
      }
      el.details.querySelectorAll("[data-tip-text]").forEach((a) => {
        a.addEventListener("mouseenter", (ev) => showTip(ev, esc(a.dataset.tipText)));
        a.addEventListener("mouseleave", hideTip);
      });
      // which sections are open is a preference: it carries over from action to action
      el.details.querySelectorAll("details[data-sec]").forEach((d) =>
        d.addEventListener("toggle", () => {
          if (d.open) state.detailOpen.add(d.dataset.sec);
          else state.detailOpen.delete(d.dataset.sec);
        })
      );
      wireItems(el.details);
    }

    /** A proof node's facts: the trajectory and path it proved, whether it held, its evidence. */
    function proofRows(pr) {
      const ev = pr.evidence
        .map((e) =>
          e.assert !== undefined
            ? `<div class="proof-e ${e.passed ? "ok" : "bad"}">${e.passed ? "⊨" : "⊭"} ${esc(e.assert)} <span class="muted mono-sm">${esc(e.node)}</span></div>`
            : `<div class="proof-e">${svgIcon("camera", ' width="12" height="12"')} ${esc(e.snapshot)} <span class="muted mono-sm">${esc(e.node)}</span></div>`
        )
        .join("");
      return `<div class="k">Trajectory</div><div class="v">${esc(pr.trajectory)}</div>
        <div class="k">Path</div><div class="v">${esc(pr.path)}</div>
        <div class="k">Result</div><div class="v"><span class="dot ${pr.ok ? "ok" : "failed"}"></span> ${pr.ok ? "held" : "an assert failed"}</div>
        <div class="k">Evidence</div><div class="v">${ev}</div>
        ${runMap && state.view !== "map" ? `<div class="k"></div><div class="v"><button class="linkish" data-map-path="${esc(`${pr.trajectory} · ${pr.path}`)}">${svgIcon("map", ' width="14" height="14"')}Show path on map</button></div>` : ""}`;
    }

    /** The details panel's accordion: one section per facet of `n`, empty ones shown but shut. */
    function detailSections(n) {
      const errs = model.errors.filter((e) => e.node === n);
      const params = schemaFields(n.v.inputSchema);
      const evs = n.entries.filter((i) => i.kind !== "info" && i.kind !== "link");
      const logs = n.entries.filter((i) => i.kind === "info" || i.kind === "error");
      const lks = model.links.filter((l) => l.from === n || l.to === n);
      const shots = model.gallery.filter((x) => x.node === n);
      const asserts = n.entries.filter((i) => i.kind === "pass" || i.kind === "fail");
      const logLink = `<div class="acc-file">${svgIcon("file", ' width="14" height="14"')}<a href="${esc(fileUrl(n.v.logFile))}" title="${esc(n.v.logFile)}">${esc(basename(n.v.logFile))}</a></div>`;
      return [
        {
          key: "errors",
          title: "Errors",
          count: errs.length,
          empty: !errs.length,
          body: () =>
            errs
              .map((e) => {
                const kind = ERR_TYPES.find(([k]) => k === e.type)[1];
                return `<div class="section-title err-kind ${e.type}">${esc(kind)} <span class="muted">${fmtRel(e.t - n.start)}</span></div><pre class="code err-text">${esc(e.text)}</pre>`;
              })
              .join(""),
        },
        {
          key: "args",
          title: "Args",
          empty: !hasArgs(n) && !params.length,
          body: () =>
            (params.length ? `<div class="params">${params.map(paramHtml).join("")}</div>` : "") +
            (hasArgs(n)
              ? `<div class="code-box">${argsHtml(n)}</div>`
              : '<div class="muted">No arguments.</div>'),
        },
        {
          key: "value",
          title: "Returned",
          empty: !hasValue(n),
          body: () => `<div class="code-box">${valueHtml(n)}</div>`,
        },
        {
          key: "snapshots",
          title: "Snapshots & files",
          count: shots.length,
          empty: !shots.length,
          body: () => `<div class="dshots">${shots.map((g) => shotHtml(g, n)).join("")}</div>`,
        },
        {
          key: "events",
          title: "Events",
          count: evs.length,
          empty: !evs.length,
          body: () => `<ul class="ev-list">${evs.map((i) => evLi(i, n)).join("")}</ul>`,
        },
        {
          key: "links",
          title: "Links",
          count: lks.length,
          empty: !lks.length,
          body: () => linksHtml(n, lks),
        },
        {
          key: "logs",
          title: "Logs",
          count: logs.length,
          empty: !logs.length,
          body: () =>
            `${logLink}<pre class="code">${logs.map((i) => `<span class="muted">${esc(fmtRel(i.t - n.start).padEnd(8))}</span>${esc(i.e.message)}`).join("\n")}</pre>`,
        },
        {
          key: "assertions",
          title: "Assertions",
          count: asserts.length,
          empty: !asserts.length,
          body: () => `<ul class="ev-list">${asserts.map((i) => evLi(i, n)).join("")}</ul>`,
        },
      ];
    }

    /**
     * The details panel's links: what `n` did to other actions and what they did to it. Ref
     * calls fold into one row per (other action, method), with a count and their total time.
     */
    function linksHtml(n, lks) {
      const rows = [];
      const refs = new Map();
      for (const l of lks) {
        if (l.op === "ref") {
          const k = `${l.from.id}\0${l.to.id}\0${l.key}`;
          if (!refs.has(k)) {
            refs.set(k, { l, n: 0, ms: 0 });
            rows.push(refs.get(k));
          }
          const r = refs.get(k);
          r.n++;
          r.ms += l.ms || 0;
        } else rows.push({ l, n: 1, ms: l.ms || 0 });
      }
      const name = (x) => `<b>${esc(displayName(x))}</b>`;
      return `<ul class="ev-list">${rows
        .map(({ l, n: count, ms }) => {
          const out = l.from === n;
          const text =
            l.op === "once"
              ? out
                ? `waited for ${esc(l.key)} on ${name(l.to)} · ${esc(l.outcome)} after ${fmtDur(ms)}`
                : `${name(l.from)} waited for ${esc(l.key)} · ${esc(l.outcome)} after ${fmtDur(ms)}`
              : l.op === "cancel"
                ? out
                  ? `cancelled ${name(l.to)}`
                  : `cancelled by ${name(l.from)}`
                : out
                  ? `${name(l.to)}.${esc(l.key)}() ×${count} · ${fmtDur(ms)}`
                  : `${name(l.from)} called ${esc(l.key)}() ×${count} · ${fmtDur(ms)}`;
          const color = l.op === "cancel" ? css("--cancel") : colorOf(out ? l.to : l.from);
          return `<li data-link="${model.links.indexOf(l)}" style="cursor:pointer">
            <span class="t">${fmtRel(l.t - n.start)}</span>
            <span class="ev-ico" style="background:${alpha(color, 0.2)};color:${color}">${svgIcon(l.op === "cancel" ? "stop" : l.op === "once" ? "pulse" : "code")}</span>
            <span class="m">${out ? "→ " : "← "}${text}</span></li>`;
        })
        .join("")}</ul>`;
    }

    /** A snapshot or file in the details panel: a small thumb with its name and when it landed. */
    function shotHtml(g, n) {
      const i = model.gallery.indexOf(g);
      return `<div class="dshot" data-gallery="${i}" title="${esc(g.name)}">
          ${thumbHtml(g)}
          <span class="nm">${esc(g.name)}</span>
          ${g.t != null ? `<span class="t">${fmtRel(g.t - n.start)}</span>` : ""}
        </div>`;
    }

    function evLi(i, n) {
      const mk = MARK[i.kind] || MARK.event;
      const color = css(mk.color);
      const text = i.kind === "lifecycle" ? i.e.message : i.label;
      return `<li data-item="${i.idx}" style="cursor:pointer">
        <span class="t">${fmtRel(i.t - (n ? n.start : 0))}</span>
        <span class="ev-ico" style="background:${alpha(color, 0.2)};color:${color}">${svgIcon(mk.icon)}</span>
        <span class="m" title="${esc(i.e.message)}">${esc(truncate(text, 140))}</span></li>`;
    }

    function thumbHtml(g) {
      const i = model.gallery.indexOf(g);
      if (g.image)
        return `<div class="thumb" data-gallery="${i}" title="${esc(g.name)}"><img alt="${esc(g.name)}" data-asset="${esc(g.f.asset)}"></div>`;
      const label = g.type === "snapshot" ? "{ }" : g.f.mime.split("/")[1] || "file";
      return `<div class="thumb" data-gallery="${i}" title="${esc(g.name)}"><span class="json-ico">${esc(label)}</span></div>`;
    }

    function wireItems(root) {
      root
        .querySelectorAll("[data-map-path]")
        .forEach((b) => b.addEventListener("click", () => showPathOnMap(b.dataset.mapPath)));
      root.querySelectorAll("img[data-asset]").forEach((img) => {
        if (!img.src) img.src = model.asset(img.dataset.asset);
      });
      root
        .querySelectorAll("[data-gallery]")
        .forEach((t) =>
          t.addEventListener("click", () => openGallery(model.gallery[+t.dataset.gallery]))
        );
      root
        .querySelectorAll("[data-link]")
        .forEach((t) => t.addEventListener("click", () => setPin(model.links[+t.dataset.link].t)));
      root
        .querySelectorAll("[data-item]")
        .forEach((t) => t.addEventListener("click", () => openItem(model.items[+t.dataset.item])));
    }

    function openItem(item) {
      if (!item) return;
      setPin(item.t);
      if (item.kind === "link") select(item.node.id, "links");
      else if (item.node && item.node.id !== state.selected) select(item.node.id, "events");
      if (item.gallery) openGallery(item.gallery);
    }
    function setPin(t) {
      state.pin = t;
      redrawX();
    }

    // ── errors: the tab, and highlighting them in the graphs ──
    const ERR_TYPES = [
      ["failure", "Failures", "x"],
      ["assert", "Failed assertions", "alert"],
      ["output", "Error output", "terminal"],
    ];
    /** Failures and failed assertions — what makes a run wrong. Error output alone may be noise. */
    function seriousCount() {
      return model.errors.filter((e) => e.type !== "output").length;
    }
    function errorsShown() {
      return model.errors.filter(
        (e) =>
          (state.errFilter === "all" || e.type === state.errFilter) &&
          matches(e.text, e.node && e.node.v.path, e.source)
      );
    }
    function errorsHtml() {
      if (!model.errors.length)
        return '<div class="muted">No errors: nothing failed, no assertion failed, and nothing wrote error output.</div>';
      const count = (t) => model.errors.filter((e) => t === "all" || e.type === t).length;
      const seg = [["all", "All"], ...ERR_TYPES.map(([k, l]) => [k, l])]
        .filter(([k]) => k === "all" || count(k))
        .map(
          ([k, l]) =>
            `<button class="seg ${state.errFilter === k ? "active" : ""}" data-err-filter="${k}">${l} <span class="muted">${count(k)}</span></button>`
        )
        .join("");
      const shown = errorsShown();
      const sections = ERR_TYPES.map(([type, label, icon]) => {
        const list = shown.filter((e) => e.type === type);
        if (!list.length) return "";
        return `<div class="err-sec"><div class="err-sec-h">${svgIcon(icon)}${label} <span class="muted">${list.length}</span></div>${list.map(errEntryHtml).join("")}</div>`;
      }).join("");
      return `<div class="err-bar"><div class="segs">${seg}</div>
          <button class="btn solo small ${state.errHl ? "active" : ""}" data-err-hl>${svgIcon("locate")}Highlight in graphs</button></div>
        ${sections || '<div class="muted">Nothing matches.</div>'}`;
    }
    function errEntryHtml(e) {
      const open = state.errOpen.has(e.idx);
      const who = e.node ? displayName(e.node) : "run";
      const extra =
        e.type === "output" && e.lines.length > 1
          ? `<span class="err-n">${e.lines.length} lines</span>`
          : "";
      const src =
        e.type === "output" && e.source
          ? `<span class="err-src">${esc(truncate(e.source, 40))}</span>`
          : "";
      return `<div class="err-entry ${e.type}${open ? " open" : ""}" data-err="${e.idx}">
        <div class="err-row">
          <span class="twist ${open ? "open" : ""}">${svgIcon("chevron")}</span>
          <span class="t">${fmtTick(e.t)}</span>
          <span class="who" title="${esc(e.node ? e.node.v.path : "run")}">${esc(truncate(who, 40))}</span>
          ${src}
          <span class="msg" title="${esc(e.title)}">${esc(e.title)}</span>
          ${extra}
          <button class="icon-btn" data-err-locate="${e.idx}" aria-label="Show in graph">${svgIcon("locate")}</button>
          <button class="icon-btn" data-err-copy="${e.idx}" aria-label="Copy">${svgIcon("copy")}</button>
        </div>
        ${open ? `<pre class="code err-text">${esc(e.text)}</pre>` : ""}
      </div>`;
    }
    function wireErrors(body) {
      body.querySelectorAll("[data-err-filter]").forEach((b) =>
        b.addEventListener("click", () => {
          state.errFilter = b.dataset.errFilter;
          refreshErrors();
        })
      );
      const hl = body.querySelector("[data-err-hl]");
      if (hl) hl.addEventListener("click", () => setErrHl(!state.errHl));
      body.querySelectorAll(".err-entry").forEach((row) => {
        const e = model.errors[+row.dataset.err];
        row.querySelector(".err-row").addEventListener("click", (ev) => {
          if (ev.target.closest("button")) return;
          if (state.errOpen.has(e.idx)) state.errOpen.delete(e.idx);
          else state.errOpen.add(e.idx);
          refreshErrors();
        });
        row.querySelector(".err-row").addEventListener("dblclick", () => locateError(e));
        // hovering an entry previews just its action in the graphs
        row.addEventListener("mouseenter", () => e.node && applyHl(new Set([e.node.id])));
        row.addEventListener("mouseleave", () => applyHl());
      });
      body.querySelectorAll("[data-err-locate]").forEach((b) => {
        b.addEventListener("click", () => locateError(model.errors[+b.dataset.errLocate]));
        b.addEventListener("mouseenter", (ev) => showTip(ev, "Show in graph"));
        b.addEventListener("mouseleave", hideTip);
      });
      body
        .querySelectorAll("[data-err-copy]")
        .forEach((b) =>
          b.addEventListener("click", () =>
            copy(model.errors[+b.dataset.errCopy].text, "Copied the error")
          )
        );
    }
    function refreshErrors() {
      if (state.lowerTab !== "errors") return;
      const body = el.lower.querySelector(".body");
      const top = body.scrollTop;
      body.innerHTML = errorsHtml();
      wireLower();
      body.scrollTop = top;
    }
    function setErrHl(on) {
      state.errHl = on;
      refreshErrors();
      applyHl();
    }
    function openErrors(highlight) {
      state.lowerTab = "errors";
      // the Map tab's bottom panel holds its trajectories, and its scene has no errors to light
      if (state.view === "map") setView("timeline");
      renderLower();
      if (highlight) setErrHl(true);
    }
    function locateError(e) {
      if (!e) return;
      const items = new Set(e.items);
      locateAt(e.node, e.t, (m) => items.has(m), "errors");
      if (e.node) applyHl(new Set([e.node.id]), 1600);
    }
    /**
     * Mark error nodes in every graph: red on the nodes that errored, a lighter mark on their
     * ancestors (the path to them), everything else dimmed. With no `only`, the highlight
     * follows the toggle; `only` previews a set (an entry being hovered), and `ms` makes that
     * preview lapse back to the toggle's state.
     */
    let hlTimer = 0;
    function applyHl(only, ms) {
      clearTimeout(hlTimer);
      const set = only || (state.errHl ? model.errNodes : null);
      const path = only ? pathOf(only) : model.errPath;
      app.classList.toggle("hl-on", !!set);
      const mark = (sel, idOf) =>
        sel
          .classed("err", (d) => !!set && set.has(idOf(d)))
          .classed("err-path", (d) => !!set && path.has(idOf(d)));
      if (chartSvg) mark(chartSvg.selectAll("g.r"), (n) => n.id);
      mark(d3.select(el.flow).selectAll("g.flow-card"), (n) => n.id);
      el.tree.querySelectorAll(".row").forEach((r) => {
        r.classList.toggle("err", !!set && set.has(r.dataset.id));
        r.classList.toggle("err-path", !!set && path.has(r.dataset.id));
      });
      if (ms) hlTimer = setTimeout(() => applyHl(), ms);
    }
    function pathOf(ids) {
      const out = new Set();
      for (const id of ids) for (let p = model.byId.get(id)?.parent; p; p = p.parent) out.add(p.id);
      return out;
    }

    // ── lower panel ──
    function renderLower() {
      if (state.view === "map") return renderPath(trajectoriesOf());
      const tabs = [
        ["snapshots", `Snapshots (${model.gallery.length})`],
        [
          "errors",
          `Errors <span class="tab-count${seriousCount() ? " bad" : model.errors.length ? " warn" : ""}">${model.errors.length}</span>`,
        ],
        ["logs", "Logs"],
        ["asserts", `Assertions (${model.asserts.length})`],
        ["events", "Timeline events"],
      ];
      el.lower.innerHTML = `<div class="tabs">${tabs
        .map(
          ([k, l]) =>
            `<button class="tab ${state.lowerTab === k ? "active" : ""}" data-tab="${k}">${l}</button>`
        )
        .join(
          ""
        )}<span class="spacer"></span><input class="filter" placeholder="Filter…" value="${esc(state.filter)}"></div>
        <div class="body">${lowerBodyHtml()}</div>`;
      el.lower.querySelectorAll(".tab").forEach((b) =>
        b.addEventListener("click", () => {
          state.lowerTab = b.dataset.tab;
          renderLower();
        })
      );
      const input = el.lower.querySelector(".filter");
      input.addEventListener("input", () => {
        state.filter = input.value;
        el.lower.querySelector(".body").innerHTML = lowerBodyHtml();
        wireLower();
      });
      wireLower();
    }
    function wireLower() {
      const body = el.lower.querySelector(".body");
      if (state.lowerTab === "errors") wireErrors(body);
      wireItems(body);
      body
        .querySelectorAll("tr[data-row]")
        .forEach((tr) =>
          tr.addEventListener("click", () => openItem(model.items[+tr.dataset.row]))
        );
      body.querySelectorAll("[data-locate]").forEach((b) => {
        b.addEventListener("click", (ev) => {
          ev.stopPropagation();
          locate(model.gallery[+b.dataset.locate]);
        });
        b.addEventListener("mouseenter", (ev) =>
          showTip(ev, `Show in the ${state.view === "flow" ? "flow" : "graph"}`)
        );
        b.addEventListener("mouseleave", hideTip);
      });
    }
    function matches(...parts) {
      const q = state.filter.trim().toLowerCase();
      return (
        !q ||
        parts.some((p) =>
          String(p || "")
            .toLowerCase()
            .includes(q)
        )
      );
    }
    function lowerBodyHtml() {
      const tab = state.lowerTab;
      if (tab === "errors") return errorsHtml();
      if (tab === "snapshots") {
        const g = model.gallery.filter((x) => matches(x.name, x.node && x.node.v.path));
        if (!g.length)
          return '<div class="muted">No snapshots, artifacts, or images in this run.</div>';
        return `<div class="gallery">${g
          .map((x) => {
            const sub =
              x.type === "snapshot"
                ? `snapshot · ${x.node ? esc(displayName(x.node)) : ""}`
                : `${esc(x.f.mime)} · ${fmtSize(x.f.size)}${x.f.omitted ? " · not embedded" : ""}`;
            const at =
              x.t != null || x.node
                ? `<button class="icon-btn locate" data-locate="${model.gallery.indexOf(x)}" aria-label="Show in graph">${svgIcon("locate")}</button>`
                : "";
            return `<div class="gal-item">${thumbHtml(x)}<div class="cap"><span class="t">${x.t == null ? "–" : fmtTick(x.t)}</span><span class="n" title="${esc(x.name)}">${esc(x.name)}</span>${at}</div><div class="sz">${sub}</div></div>`;
          })
          .join("")}</div>`;
      }
      const pick =
        tab === "logs"
          ? (i) => i.kind === "info" || i.kind === "error"
          : tab === "asserts"
            ? (i) => i.kind === "pass" || i.kind === "fail"
            : (i) => i.kind !== "info" && !(i.kind === "link" && i.e.link && i.e.link.op === "ref");
      const rows = [];
      for (let idx = 0; idx < model.items.length; idx++) {
        const i = model.items[idx];
        if (!pick(i)) continue;
        if (!matches(i.e.message, i.e.path, i.e.source)) continue;
        rows.push({ i, idx });
        if (rows.length >= 3000) break;
      }
      if (!rows.length)
        return `<div class="muted">${tab === "asserts" ? "No assertions in this run." : "Nothing matches."}</div>`;
      return `<table class="list"><tbody>${rows
        .map(({ i, idx }) => {
          const mk = MARK[i.kind];
          const ico = mk
            ? `<span class="ev-ico" style="background:${alpha(css(mk.color), 0.2)};color:${css(mk.color)}">${svgIcon(mk.icon)}</span>`
            : "";
          return `<tr data-row="${idx}" class="${i.kind === "error" || i.kind === "fail" ? "err" : ""}"><td class="t">${fmtTick(i.t)}</td><td>${ico}</td><td class="p" title="${esc(i.e.path)}">${esc(i.node ? displayName(i.node) : i.e.path)}</td><td class="m">${esc(i.e.message)}</td></tr>`;
        })
        .join(
          ""
        )}</tbody></table>${rows.length >= 3000 ? '<div class="muted">First 3000 rows — narrow with the filter.</div>' : ""}`;
    }

    // ── modal ──
    function openGallery(g) {
      if (!g) return;
      if (g.t != null) setPin(g.t);
      let body;
      let actions = "";
      const pathOf = g.type === "file" ? g.f.file : g.s.file;
      if (g.type === "file" && g.image) {
        const src = model.asset(g.f.asset);
        body = `<img alt="${esc(g.name)}" src="${src}">`;
        actions = `<a class="btn solo" download="${esc(basename(g.f.file))}" href="${src}">${svgIcon("download")}Download</a>`;
      } else if (g.type === "file") {
        body =
          g.f.text != null
            ? `<pre class="code">${esc(g.f.text)}</pre>`
            : `<div class="muted">Not embedded (${esc(g.f.omitted || "binary")}). Open it from the run folder.</div>`;
      } else {
        body = `<pre class="code">${esc(g.s.value !== undefined ? json(g.s.value) : g.s.text)}</pre>${g.s.truncated ? '<div class="muted">Truncated — the snapshot file holds the rest.</div>' : ""}`;
      }
      const sub = [
        g.t != null ? fmtRel(g.t) : null,
        g.node ? g.node.v.path : null,
        g.type === "file" ? fmtSize(g.f.size) : "snapshot",
      ]
        .filter(Boolean)
        .join(" · ");
      const m = document.createElement("div");
      m.className = "modal";
      m.innerHTML = `<div class="box"><div class="mh"><span class="nm">${esc(g.name)} <span class="muted" style="font-weight:400">${esc(sub)}</span></span>
        ${actions}
        <a class="btn solo" href="${esc(fileUrl(pathOf))}">${svgIcon("file")}Open</a>
        <button class="btn solo" data-copy>${svgIcon("copy")}Copy path</button>
        <button class="btn solo" data-close title="Close">${svgIcon("close")}</button></div>
        <div class="mb">${body}</div></div>`;
      const close = () => {
        m.remove();
        document.removeEventListener("keydown", onKey);
      };
      const onKey = (e) => e.key === "Escape" && close();
      m.addEventListener("click", (e) => e.target === m && close());
      m.querySelector("[data-close]").addEventListener("click", close);
      m.querySelector("[data-copy]").addEventListener("click", () => copy(pathOf));
      document.addEventListener("keydown", onKey);
      document.body.appendChild(m);
      if (g.node && g.node.id !== state.selected) select(g.node.id);
    }

    function openMenu(anchor) {
      const r = anchor.getBoundingClientRect();
      const m = document.createElement("div");
      m.className = "menu";
      m.style.top = `${r.bottom + 6}px`;
      m.style.right = `${window.innerWidth - r.right}px`;
      m.innerHTML = `<button data-a="theme">${svgIcon("sun", ' width="14" height="14"')} Toggle light / dark</button>
        <button data-a="data">${svgIcon("download", ' width="14" height="14"')} Download run data (JSON)</button>
        <button data-a="folder">${svgIcon("copy", ' width="14" height="14"')} Copy run folder path</button>
        <button data-a="expand">Expand all</button>
        <button data-a="collapse">Collapse all</button>`;
      const close = () => {
        m.remove();
        document.removeEventListener("mousedown", away, true);
      };
      const away = (e) => !m.contains(e.target) && close();
      m.addEventListener("click", (e) => {
        const a = e.target.closest("button")?.dataset.a;
        close();
        if (a === "theme") {
          toggleTheme();
          renderAll();
          renderDetails();
          renderLower();
        }
        if (a === "data")
          download(
            `${model.data.name}-run.json`,
            JSON.stringify(model.data, null, 2),
            "application/json"
          );
        if (a === "folder") copy(model.data.folder);
        if (a === "expand") {
          state.collapsed.clear();
          renderAll();
        }
        if (a === "collapse") {
          for (const n of model.nodes)
            if (n.depth >= 1 && n.children.length) state.collapsed.add(n.id);
          renderAll();
        }
      });
      document.addEventListener("mousedown", away, true);
      document.body.appendChild(m);
    }

    // ── tooltips ──
    /** Click selects, double-click focuses, hover explains — the same on every node mark. */
    function bindNode(sel) {
      sel
        .on("click", (ev, n) => {
          ev.stopPropagation();
          select(n.id);
        })
        .on("dblclick", (ev, n) => {
          ev.stopPropagation();
          focusNode(n);
        })
        .on("mouseenter", (ev, n) => showTip(ev, nodeTip(n), true))
        .on("mousemove", (ev) => moveTip(ev))
        .on("mouseleave", hideTip);
    }
    function nodeTip(n) {
      hovered = n; // the node `C` copies while its tooltip is up
      const v = n.v;
      const shown = n.depth === 0 ? model.data.name : displayName(n);
      const call = callOf(n);
      const meta = [
        `<span class="dot ${n.status}"></span>${esc(n.status)}`,
        esc(fmtDur(n.duration)),
        n.depth === 0
          ? "om"
          : isIntent(v)
            ? "intent"
            : isProof(v)
              ? `proof · ${v.proof.ok ? "held" : "an assert failed"}`
              : "",
        v.mcp ? `<span class="mcp">MCP · ${esc(v.mcp.mode)}</span>` : "",
      ].filter(Boolean);
      const fails = model.run.failures.filter(
        (f) => f.action === n.id || f.action === n.name || f.action === v.path
      );
      return `<div class="tt">${esc(shown)}</div>
        ${call ? `<div class="tcall">${callHtml(n, call)}</div>` : ""}
        <div class="tmeta">${meta.join('<span class="sep">·</span>')}</div>
        ${v.description ? `<div class="summary">${esc(truncate(v.description.summary, 240))}</div>` : ""}
        ${chipsHtml(v.tags, TIP_TAGS, 28)}
        ${fails.length ? `<div class="tfail">${esc(truncate(String(fails[0].error).split(String.fromCharCode(10))[0], 160))}</div>` : ""}`;
    }
    function galleryTip(x) {
      const img = x.image ? `<img src="${model.asset(x.f.asset)}" alt="">` : "";
      const body =
        x.type === "snapshot"
          ? `<div class="mono small">${esc(truncate(x.s.value !== undefined ? oneLine(x.s.value) : x.s.text || "", 200))}</div>`
          : `<div class="ts">${esc(x.f.mime)} · ${fmtSize(x.f.size)}</div>`;
      return `<div class="tt">${esc(x.name)}${x.t != null ? ` · ${fmtRel(x.t)}` : ""}</div>${img}${body}`;
    }
    /** The om itself: its node tooltip, plus where the run's record lives. */
    function omTip() {
      return `${nodeTip(model.root)}<div class="sec">Run folder</div><div class="mono small">${esc(model.data.folder)}</div>`;
    }
    function markTip(d) {
      const m = d.m;
      if (m.kind === "link") {
        return (
          linkTip(m.link) +
          (d.more.length
            ? `<div class="ts" style="margin-top:4px">+${d.more.length} more within a few ms</div>`
            : "")
        );
      }
      const mk = MARK[m.kind] || MARK.event;
      const img =
        m.gallery && m.gallery.image ? `<img src="${model.asset(m.gallery.f.asset)}" alt="">` : "";
      const more = d.more.length
        ? `<div class="ts">+${d.more.length} more within a few ms</div>`
        : "";
      const extra =
        m.gallery && m.gallery.image
          ? `<div class="ts">${esc(m.gallery.f.rel)} · ${fmtSize(m.gallery.f.size)}</div>`
          : "";
      return `<div class="tt">${esc(mk.label)} · ${fmtRel(m.t)}</div>${img}<div>${esc(truncate(m.kind === "snapshot" || m.kind === "artifact" ? m.label : m.e.message, 260))}</div>${extra}${more}`;
    }
    // ── source popover (the <> buttons) — click-toggled, like the tskb explorer's ──
    const codeEl = document.createElement("div");
    codeEl.className = "code-pop";
    codeEl.hidden = true;
    document.body.appendChild(codeEl);
    let codeFor = null;
    let codeTab = null;
    let codeAway = null;
    /** A site inside omkit or an installed package — library source, not the user's. */
    function isLib(site) {
      return !!(site && model.data.library && model.data.library.includes(site));
    }
    /**
     * The site worth showing for `n`: where it is defined, unless that is library source (a
     * battery, a prompt), in which case the user's call that launched it.
     */
    function userSite(n) {
      const { definedAt, calledAt } = n.v;
      if (definedAt && !isLib(definedAt)) return definedAt;
      if (calledAt && !isLib(calledAt)) return calledAt;
      return definedAt || calledAt;
    }
    function siteLabel(n) {
      return userSite(n) === n.v.definedAt ? "Defined at" : "Called at";
    }
    /** The module `site` is in, whole, with the extent of the statement holding it. */
    function codeOf(site) {
      const c = site && model.data.code ? model.data.code[site] : undefined;
      const mod = c && model.data.modules ? model.data.modules[c.module] : undefined;
      // a long file is embedded as a window: its text starts at line `start`
      return mod ? { ...mod, start: mod.start || 1, from: c.from, to: c.to } : undefined;
    }
    /**
     * How the user's code launched `n`, read off the source at its call site: the variable it
     * was bound to and the callee — `page = chromePage(…)`. Sites carry a line but no column,
     * so this takes the first call on that line; null when the site is library source.
     */
    function callExpr(n) {
      const site = n.v.calledAt;
      const c = site && !isLib(site) && codeOf(site);
      if (!c) return null;
      const at = Number((/:(\d+)$/.exec(site) || [])[1]);
      const lines = c.text.split("\n");
      const line = lines[at - c.start];
      if (line == null) return null;
      let call = null;
      for (const m of line.matchAll(
        /(?:^|[^\w$.])([A-Za-z_$][\w$]*(?:\.[A-Za-z_$][\w$]*)*)\s*\(/g
      )) {
        if (!/^(if|for|while|switch|return|catch|function|await|typeof|new|async)$/.test(m[1])) {
          call = { callee: m[1], index: m.index };
          break;
        }
      }
      if (!call) return null;
      const DECL = /\b(?:const|let|var)\s+([\w$]+|\{[^}]*\}|\[[^\]]*\])/;
      const prefix = line.slice(0, call.index);
      const prev = lines[at - c.start - 1] || "";
      const m =
        DECL.exec(prefix) ||
        /^\s*([\w$.]+)\s*=(?!=)/.exec(prefix) ||
        (/^\s*(?:await\s+)?$/.test(prefix) && /=\s*(?:await\s*)?$/.test(prev)
          ? DECL.exec(prev)
          : null);
      return { callee: call.callee, bind: m ? m[1].replace(/\s+/g, " ") : "" };
    }
    /** The popover's tabs for `n`: what it is (prompt, source), then what went in and came out. */
    function codeTabs(n) {
      const tabs = [];
      if (promptOf(n)) tabs.push({ key: "prompt", label: "Prompt" });
      const mine = userSite(n);
      if (codeOf(mine))
        tabs.push({
          key: "user",
          label: siteLabel(n) === "Called at" ? "Call site" : "Source",
          site: mine,
        });
      const def = n.v.definedAt;
      if (def && def !== mine && codeOf(def))
        tabs.push({
          key: "def",
          label: isLib(def) ? "Definition (omkit)" : "Definition",
          site: def,
        });
      if (hasArgs(n)) tabs.push({ key: "args", label: "Args" });
      if (hasValue(n)) tabs.push({ key: "value", label: "Returned" });
      return tabs;
    }
    function hasCode(n) {
      return codeTabs(n).some((t) => t.key !== "value" && t.key !== "args");
    }
    const callMemo = new Map();
    /** {@link callExpr}, once per node — bar labels ask on every redraw. */
    function callOf(n) {
      if (!callMemo.has(n.id)) callMemo.set(n.id, n.depth === 0 ? null : callExpr(n));
      return callMemo.get(n.id);
    }
    /**
     * An action box's label: the call that launched it, as the tooltip shows it —
     * `watchBuildDirectory = watchDir(…)` — then omkit's name when the callee does not already
     * say it (`command(…) · npm run dev`). Just the name when the call is unknown.
     */
    function boxLabel(n) {
      const c = callOf(n);
      if (!c) return displayName(n);
      const call = `${c.bind ? `${c.bind} = ` : ""}${c.callee}(${hasArgs(n) ? "…" : ""})`;
      return c.callee === displayName(n) ? call : `${call} · ${displayName(n)}`;
    }
    function labelHtml(n) {
      const c = callOf(n);
      if (!c) return esc(displayName(n));
      const name =
        c.callee === displayName(n) ? "" : `<span class="sep"> · </span>${esc(displayName(n))}`;
      return `<span class="tcall">${callHtml(n, c)}</span>${name}`;
    }
    /** `page = chromePage(…)`, from {@link callExpr}. */
    function callHtml(n, call) {
      return `${call.bind ? `<span class="b">${esc(call.bind)}</span> = ` : ""}<span class="f">${esc(call.callee)}</span>(${hasArgs(n) ? "…" : ""})`;
    }
    function hasPopup(n) {
      return codeTabs(n).length > 0;
    }
    function popupTip(n) {
      return codeTabs(n)
        .map((t) => esc(t.label))
        .join(" · ");
    }
    function hasArgs(n) {
      return !!(n.v.args && n.v.args.length);
    }
    function argsOf(n) {
      return n.v.args.length === 1 ? n.v.args[0] : n.v.args;
    }
    function relOf(site) {
      return (
        (model.data.sources && model.data.sources[site]) || String(site).replace(/:\d+(:\d+)?$/, "")
      );
    }
    function hasValue(n) {
      return n.v.value !== undefined || !!n.v.valueNote;
    }
    /** A value in the code view: pretty JSON, highlighted, numbered, copyable. */
    function jsonHtml(value, what) {
      const text = json(value);
      const lines = highlight(text);
      const kind = Array.isArray(value)
        ? `array · ${value.length} items`
        : value === null
          ? "null"
          : typeof value === "object"
            ? `object · ${Object.keys(value).length} keys`
            : typeof value;
      return `<div class="cp-tools"><span class="muted">${esc(kind)} · ${lines.length} line${lines.length > 1 ? "s" : ""} · ${fmtSize(text.length)}</span>
          <button class="btn solo small" data-a="copy-json" data-what="${what}">${svgIcon("copy")}Copy JSON</button></div>
        <div class="cp-code">${lines
          .map(
            (html, i) =>
              `<div class="cl"><span class="ln">${i + 1}</span><span class="lc">${html || " "}</span></div>`
          )
          .join("")}</div>`;
    }
    function valueHtml(n) {
      if (n.v.value === undefined) {
        return `<div class="pp"><div class="muted">${esc(n.v.valueNote || "Returned nothing.")}</div></div>`;
      }
      return jsonHtml(n.v.value, "value");
    }
    function argsHtml(n) {
      return hasArgs(n)
        ? jsonHtml(argsOf(n), "args")
        : '<div class="pp"><div class="muted">No arguments.</div></div>';
    }
    function wireValue(root, n) {
      root
        .querySelectorAll('[data-a="copy-json"]')
        .forEach((b) =>
          b.addEventListener("click", () =>
            b.dataset.what === "args"
              ? copy(json(argsOf(n)), "Copied the args")
              : copy(json(n.v.value), "Copied the returned value")
          )
        );
    }
    function codeHtml(site) {
      const c = codeOf(site);
      const line = Number((/:(\d+)(?::\d+)?$/.exec(site) || [])[1]);
      const lines = highlight(c.text).map((html, i) => {
        const ln = c.start + i;
        const cls = ln === line ? " at" : ln >= c.from && ln <= c.to ? " in" : "";
        return `<div class="cl${cls}"><span class="ln">${ln}</span><span class="lc">${html || " "}</span></div>`;
      });
      return `<div class="cp-code">${lines.join("")}</div>${c.truncated ? '<div class="muted cp-more">Cut short — open the file for the rest.</div>' : ""}`;
    }
    function promptHtml(p) {
      const choices =
        p.choices && p.choices.length
          ? `<div class="pp-k">Choices</div><div class="pp-v"><ol class="pp-choices">${p.choices
              .map((c) => {
                const value = typeof c === "string" ? c : c.value;
                const label = typeof c === "string" ? c : c.label;
                const picked = p.answer && p.answer.value === value;
                return `<li class="${picked ? "picked" : ""}">${esc(label)}${label !== value ? ` <span class="muted">(${esc(value)})</span>` : ""}</li>`;
              })
              .join("")}</ol></div>`
          : "";
      const answer = p.answer
        ? `<div class="pp-answer"><span class="pp-k">Answer</span><pre class="code">${esc(typeof p.answer.value === "string" ? p.answer.value : json(p.answer.value))}</pre>${
            p.answer.via ? `<span class="badge-inline">via ${esc(p.answer.via)}</span>` : ""
          }</div>`
        : '<div class="muted">No answer recorded.</div>';
      return `<div class="pp">
        <div class="pp-q">${esc(p.message || "(no message)")}</div>
        ${p.hint ? `<div class="mono small">${esc(p.hint)}</div>` : ""}
        <div class="pp-grid">
          <div class="pp-k">Kind</div><div class="pp-v">${esc(p.kind)}</div>
          ${p.def !== undefined ? `<div class="pp-k">Default</div><div class="pp-v mono">${esc(oneLine(p.def))}</div>` : ""}
          ${p.timeoutMs !== undefined ? `<div class="pp-k">Timeout</div><div class="pp-v">${p.timeoutMs > 0 && isFinite(p.timeoutMs) ? fmtDur(p.timeoutMs) : "none"}</div>` : ""}
          ${choices}
        </div>
        ${answer}
      </div>`;
    }
    function toggleCode(n, ev, want, toggle) {
      // the <> closes whatever is open on its node; the return button closes only its own tab
      if (codeFor === n.id && (!want || (toggle && codeTab === want))) return closeCode();
      const tabs = codeTabs(n);
      if (!tabs.length) return;
      const tab =
        tabs.find((t) => t.key === want) ||
        tabs.find((t) => t.key !== "value" && t.key !== "args") ||
        tabs[0];
      codeTab = tab.key;
      hideTip();
      const site = tab.site || userSite(n);
      const rel = site ? relOf(site) : "";
      const line = site ? (/:(\d+)(?::\d+)?$/.exec(site) || [])[1] : "";
      codeEl.innerHTML = `<div class="cp-head">
          ${
            site
              ? `<span class="cp-path" title="${esc(site)}">${esc(rel)}<span class="muted">${line ? ":" + line : ""}</span></span>
          <button class="icon-btn" data-a="copy" aria-label="Copy path">${svgIcon("copy")}</button>
          <a class="icon-btn" href="${esc(editorUrl(site))}" aria-label="Open in VS Code">${svgIcon("external")}</a>`
              : ""
          }
          <span class="cp-name">${esc(displayName(n))}</span>
          <button class="icon-btn" data-a="close" aria-label="Close">${svgIcon("close")}</button>
        </div>
        ${tabs.length > 1 ? `<div class="cp-tabs">${tabs.map((t) => `<button class="tab ${t === tab ? "active" : ""}" data-tab="${t.key}">${esc(t.label)}</button>`).join("")}</div>` : ""}
        <div class="cp-body">${
          tab.key === "prompt"
            ? promptHtml(promptOf(n))
            : tab.key === "value"
              ? valueHtml(n)
              : tab.key === "args"
                ? argsHtml(n)
                : codeHtml(site)
        }</div>`;
      wireValue(codeEl, n);
      const cp = codeEl.querySelector('[data-a="copy"]');
      if (cp) cp.addEventListener("click", () => copy(rel, `Copied ${rel}`));
      codeEl.querySelector('[data-a="close"]').addEventListener("click", closeCode);
      codeEl
        .querySelectorAll(".cp-tabs .tab")
        .forEach((b) => b.addEventListener("click", () => toggleCode(n, null, b.dataset.tab)));
      showPop(n.id, ev);
    }
    /**
     * Show the popover with what its caller just wrote in it, for `key`: anchored by `ev` when it
     * held something else, and closed by a click outside it. `kind` is its variant's class.
     */
    function showPop(key, ev, kind) {
      const reopen = codeFor !== key;
      codeFor = key;
      codeEl.className = kind ? `code-pop ${kind}` : "code-pop";
      codeEl.hidden = false;
      if (reopen) {
        const x = ev && ev.clientX != null ? ev.clientX : window.innerWidth / 2;
        const y = ev && ev.clientY != null ? ev.clientY : window.innerHeight / 3;
        const w = codeEl.offsetWidth;
        const h = Math.min(codeEl.offsetHeight, window.innerHeight * 0.7);
        const left = x + 14 + w > window.innerWidth - 8 ? x - w - 14 : x + 14;
        const top = y + 14 + h > window.innerHeight - 8 ? y - h - 14 : y + 14;
        codeEl.style.left = `${Math.max(8, left)}px`;
        codeEl.style.top = `${Math.max(8, top)}px`;
      }
      const at = codeEl.querySelector(".cl.at");
      if (at) at.scrollIntoView({ block: "center" });
      if (codeAway) document.removeEventListener("mousedown", codeAway, true);
      codeAway = (e) => {
        if (!codeEl.contains(e.target) && !e.target.closest(".code-btn, [data-show-code], .map-e"))
          closeCode();
      };
      setTimeout(() => codeAway && document.addEventListener("mousedown", codeAway, true), 0);
    }
    function closeCode() {
      codeFor = null;
      codeEl.hidden = true;
      if (codeAway) document.removeEventListener("mousedown", codeAway, true);
      codeAway = null;
    }
    let tipTimer = 0;
    let hovered = null;
    /** The file worth opening for `n` (see {@link userSite}), relative to the project root — no line. */
    function sourceOf(n) {
      const site = userSite(n);
      return site ? relOf(site) : "";
    }
    function copySource(n) {
      const src = n && sourceOf(n);
      if (src) copy(src, `Copied ${src}`);
    }
    let lastEv = null;
    function showTip(ev, html, wide, delay) {
      clearTimeout(tipTimer);
      lastEv = ev;
      const open = () => {
        tip.innerHTML = html;
        tip.classList.toggle("wide", !!wide);
        tip.hidden = false;
        moveTip(lastEv);
      };
      if (delay && tip.hidden) tipTimer = setTimeout(open, delay);
      else open();
    }
    function moveTip(ev) {
      lastEv = ev;
      if (tip.hidden) return;
      const pad = 14;
      const drop = 22; // below the cursor, clear of its pointer
      const r = tip.getBoundingClientRect();
      let x = ev.clientX + pad;
      let y = ev.clientY + drop;
      if (x + r.width > window.innerWidth - 8) x = ev.clientX - r.width - pad;
      if (y + r.height > window.innerHeight - 8) y = ev.clientY - r.height - pad;
      tip.style.left = `${x}px`;
      tip.style.top = `${y}px`;
    }
    function hideTip() {
      hovered = null;
      clearTimeout(tipTimer);
      tip.hidden = true;
    }

    // ── render orchestration ──
    function renderAll() {
      measure();
      if (state.view === "timeline") renderTimeline();
      if (state.view === "flow") renderFlow();
      if (state.view === "map") renderMap();
    }
    function relayout() {
      const keep = state.zoom;
      measure();
      state.zoom = keep;
      renderAll();
    }
    // ── split handles ──
    const SPLIT = { mainMin: 240, bottomMin: 120, detailsMin: 240, chartMin: 320 };
    /**
     * Drags a split handle: `size(ev, rect)` turns the pointer into the panel's new size, written
     * to `prop` on `host`; the timeline relayouts once per frame while it moves.
     */
    function bindSplit(handle, axis, host, prop, size) {
      handle.addEventListener("pointerdown", (ev) => {
        if (ev.button !== 0) return;
        ev.preventDefault();
        handle.setPointerCapture(ev.pointerId);
        handle.classList.add("dragging");
        document.body.classList.add(`resizing-${axis}`);
        hideTip();
        let frame = 0;
        const move = (e) => {
          host.style.setProperty(prop, `${Math.round(size(e, host.getBoundingClientRect()))}px`);
          // the flow's svg fills its card; only the timeline is drawn to a measured width
          cancelAnimationFrame(frame);
          if (state.view === "timeline") frame = requestAnimationFrame(relayout);
        };
        const up = () => {
          handle.removeEventListener("pointermove", move);
          handle.removeEventListener("pointerup", up);
          handle.removeEventListener("pointercancel", up);
          handle.classList.remove("dragging");
          document.body.classList.remove(`resizing-${axis}`);
        };
        handle.addEventListener("pointermove", move);
        handle.addEventListener("pointerup", up);
        handle.addEventListener("pointercancel", up);
      });
    }
    const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));
    // the bottom strip's height: what is below the pointer, leaving main at least its minimum
    bindSplit(app.querySelector(".split-y"), "y", app, "--bottom-h", (e, r) => {
      const top = el.main.getBoundingClientRect().top;
      return clamp(
        r.bottom - 14 - e.clientY - 5,
        SPLIT.bottomMin,
        r.bottom - 14 - 10 - top - SPLIT.mainMin
      );
    });
    // the details panel's width: what is right of the pointer, leaving the chart its minimum
    bindSplit(app.querySelector(".split-x"), "x", el.main, "--details-w", (e, r) =>
      clamp(r.right - e.clientX - 5, SPLIT.detailsMin, r.width - 10 - SPLIT.chartMin)
    );

    let resizeTimer = 0;
    window.addEventListener("resize", () => {
      clearTimeout(resizeTimer);
      resizeTimer = setTimeout(relayout, 120);
    });
    document.addEventListener("keydown", (e) => {
      if (e.key === "Escape" && codeFor) return closeCode();
      if (e.target.closest && e.target.closest("input")) return;
      if (e.key === "+" || e.key === "=") zoomBy(1.6);
      else if (e.key === "-") zoomBy(1 / 1.6);
      else if (e.key === "0") fit();
      else if ((e.key === "c" || e.key === "C") && !e.ctrlKey && !e.metaKey && !e.altKey) {
        copySource(hovered || model.byId.get(state.selected));
      } else if (e.key === "ArrowDown" || e.key === "ArrowUp") {
        const rows = visible();
        const i = rows.findIndex((n) => n.id === state.selected);
        const next =
          rows[Math.max(0, Math.min(rows.length - 1, i + (e.key === "ArrowDown" ? 1 : -1)))];
        if (next) {
          e.preventDefault();
          select(next.id);
          revealRow(next);
        }
      }
    });

    setView("timeline");
    renderDetails();
    renderLower();
  }

  // ── shell markup ─────────────────────────────────────────
  function shellHtml(model) {
    const run = model.run;
    const ok = run.ok;
    const a = run.assertions;
    const total = a.passed + a.failed;
    const assertText = total ? `${a.passed} / ${total} assertions passed` : "no assertions";
    const serious = model.errors.filter((e) => e.type !== "output").length;
    const output = model.errors.length - serious;
    const parts = [
      serious ? `${serious} error${serious > 1 ? "s" : ""}` : "",
      output ? `${output} error output` : "",
    ].filter(Boolean);
    const fails = parts.length
      ? `<span class="sep">•</span><button class="linkish ${serious ? "bad" : "warn"}" id="go-errors" title="Open the Errors tab and highlight them in the graphs">${parts.join(" · ")}</button>`
      : "";
    const windows = [0, 100, 500, 1000, 5000, 10000, 30000, 60000, 300000].filter(
      (w) => w === 0 || w < model.span
    );
    return `
      <header class="top">
        <div class="titles">
          <div class="title-row">
            <h1 title="${esc(model.data.folder)}">Run: ${esc(model.data.name)}</h1>
            <button class="info-btn" id="om-info" aria-label="About this om">${svgIcon("info")}</button>
          </div>
          <div class="meta"><span class="dot ${ok ? "ok" : "failed"}"></span><span>${ok ? "passed" : "failed"}</span>
            <span class="sep">•</span><span>${fmtDate(run.startedAt)}</span>
            <span class="sep">•</span><span title="body ${fmtDur(run.duration)} · record ${fmtDur(model.span)}">${fmtDur(run.duration)}</span>
            <span class="sep">•</span><span>${model.nodes.length} action${model.nodes.length > 1 ? "s" : ""}</span>
            <span class="sep">•</span><span>${assertText}</span>${fails}
          </div>
        </div>
        <div class="btn-group">
          <button class="btn active" data-view="timeline">${svgIcon("timeline")}Timeline + Graph</button>
          <button class="btn" data-view="flow">${svgIcon("flow")}Flow</button>
          ${run.map ? `<button class="btn" data-view="map" title="The system map this run proved trajectories through">${svgIcon("map")}Map</button>` : ""}
        </div>
        <div class="btn-group">
          <button class="btn" id="zout" title="Zoom out (-)">${svgIcon("zoomOut")}</button>
          <button class="btn" id="zin" title="Zoom in (+)">${svgIcon("zoomIn")}</button>
          <button class="btn" id="fit" title="Fit (0)">Fit</button>
        </div>
        <select id="window" class="btn solo" title="Visible window">
          ${windows.map((w) => `<option value="${w}">${w ? fmtTick(w) : "window"}</option>`).join("")}
        </select>
        <button class="btn solo" id="more" title="More">${svgIcon("more")}</button>
      </header>
      <div class="main">
        <section class="card timeline" style="--tree-w:360px;--row-h:${ROW_H}px;position:relative">
          <div class="tl-head">
            <div class="cols"><div>Action / Event</div></div>
            <svg></svg>
          </div>
          <div class="tl-body"><div class="tree"></div><div class="chart"></div></div>
          <div class="flow-view" hidden></div>
          <div class="map-view" hidden></div>
          <button class="info-btn legend-btn" id="legend-btn" aria-label="Legend" aria-expanded="false" title="Legend">${svgIcon("info")}</button>
          <div class="legend legend-pop" id="legend" hidden>
          <h3>Legend</h3>
          <div class="grid2">
            ${legendItem("--p1", "Action run", "bar")}
            ${legendItem("--text-2", "Snapshot or artifact", "dot")}
            ${legendItem("--text-3", "Process event", "dot")}
            ${legendItem("--ok", "Assert passed", "dot")}
            ${legendItem("--fail", "Failure / error", "dot")}
            ${legendItem("--cancel", "Cancelled", "dash")}
            ${legendItem("--accent", "Pinned time", "line")}
            ${legendItem("--text-2", "Wait · cancel · ref call", "ring")}
          </div>
          <div class="muted" style="margin-top:12px;font-size:11px">Ctrl + wheel to zoom · drag to pan · double-click a bar to focus · ↑/↓ to step</div>
          </div>
        </section>
        <aside class="card details"></aside>
        <div class="split split-x" role="separator" aria-orientation="vertical" aria-label="Resize details"></div>
      </div>
      <div class="bottom">
        <section class="card lower"></section>
      </div>
      <div class="split split-y" role="separator" aria-orientation="horizontal" aria-label="Resize bottom panel"></div>`;
  }
  function legendItem(color, label, shape) {
    const c = `var(${color})`;
    const sw =
      shape === "bar"
        ? `<span style="width:16px;height:9px;border-radius:3px;background:${c}"></span>`
        : shape === "ring"
          ? `<span class="dot" style="width:11px;height:11px;background:var(--panel);box-shadow:inset 0 0 0 2px ${c}"></span>`
          : shape === "dash"
            ? `<span style="width:16px;height:0;border-top:2px dashed ${c}"></span>`
            : shape === "line"
              ? `<span style="width:2px;height:14px;background:${c};margin:0 7px"></span>`
              : `<span class="dot" style="background:${c};width:11px;height:11px"></span>`;
    return `<div class="li">${sw}${esc(label)}</div>`;
  }

  // ── helpers ──────────────────────────────────────────────
  function colorOf(n) {
    if (n.v && n.v.kind === "proof") return css(n.v.proof && n.v.proof.ok ? "--ok" : "--fail");
    return hueOf(n);
  }
  /** The colour of the top-level action a node is under; neutral for the run itself. */
  function hueOf(n) {
    return css(n.branch < 0 ? "--part" : PALETTE[n.branch]);
  }
  function statusVar(s) {
    return s === "ok"
      ? "--ok"
      : s === "failed"
        ? "--fail"
        : s === "cancelled"
          ? "--cancel"
          : "--running";
  }
  /** Black or white, whichever reads better on a colour (WCAG contrast). */
  function inkOn(color) {
    const c = d3.rgb(color);
    const lin = (v) => (v / 255 <= 0.04045 ? v / 255 / 12.92 : ((v / 255 + 0.055) / 1.055) ** 2.4);
    const L = 0.2126 * lin(c.r) + 0.7152 * lin(c.g) + 0.0722 * lin(c.b);
    return 1.05 / (L + 0.05) >= (L + 0.05) / 0.05 ? "#fff" : "#000";
  }
  function alpha(color, a) {
    const c = d3.color(color);
    if (!c) return color;
    c.opacity = a;
    return c.formatRgb();
  }
  const KEYWORDS = new Set(
    "abstract as async await break case catch class const continue default delete do else enum export extends false finally for from function get if implements import in instanceof interface keyof let new null of private protected public readonly return satisfies set static super switch this throw true try type typeof undefined var void while yield".split(
      " "
    )
  );
  const TOKEN =
    /(\/\/[^\n]*|\/\*[\s\S]*?\*\/)|(`(?:\\[\s\S]|[^`\\])*`|"(?:\\.|[^"\\\n])*"|'(?:\\.|[^'\\\n])*')|(\b\d[\d_]*(?:\.\d+)?(?:[eE][+-]?\d+)?n?\b)|([A-Za-z_$][\w$]*)/g;
  /** Highlighted HTML per source line. Tokens that span lines are closed and reopened at each break. */
  function highlight(text) {
    const parts = [];
    let last = 0;
    let m;
    TOKEN.lastIndex = 0;
    while ((m = TOKEN.exec(text))) {
      if (m.index > last) parts.push([null, text.slice(last, m.index)]);
      let cls = null;
      if (m[1]) cls = "tk-c";
      else if (m[2])
        cls = /^\s*:/.test(text.slice(TOKEN.lastIndex, TOKEN.lastIndex + 8)) ? "tk-p" : "tk-s";
      else if (m[3]) cls = "tk-n";
      else if (m[4]) {
        if (KEYWORDS.has(m[4])) cls = "tk-k";
        else if (/^\s*\(/.test(text.slice(TOKEN.lastIndex, TOKEN.lastIndex + 40))) cls = "tk-f";
        else if (/^[A-Z]/.test(m[4])) cls = "tk-t";
      }
      parts.push([cls, m[0]]);
      last = TOKEN.lastIndex;
    }
    if (last < text.length) parts.push([null, text.slice(last)]);
    const lines = [""];
    for (const [cls, chunk] of parts) {
      chunk.split("\n").forEach((piece, i) => {
        if (i > 0) lines.push("");
        if (piece)
          lines[lines.length - 1] += cls ? `<span class="${cls}">${esc(piece)}</span>` : esc(piece);
      });
    }
    return lines;
  }
  function oneLine(v) {
    try {
      return typeof v === "string" ? v : JSON.stringify(v);
    } catch {
      return String(v);
    }
  }
  /** Top-level fields of a JSON Schema object: name, type, required, default, description. */
  function schemaFields(schema) {
    if (!schema || typeof schema !== "object" || !schema.properties) return [];
    const req = new Set(schema.required || []);
    return Object.entries(schema.properties).map(([name, p]) => ({
      name,
      type: typeOf(p),
      required: req.has(name) && !(p && "default" in p),
      def: p && "default" in p ? oneLine(p.default) : undefined,
      desc: p && p.description,
    }));
  }
  function typeOf(p) {
    if (!p || typeof p !== "object") return "any";
    if (p.enum) return p.enum.map((e) => JSON.stringify(e)).join(" | ");
    if (p.const !== undefined) return JSON.stringify(p.const);
    if (Array.isArray(p.type)) return p.type.join(" | ");
    if (p.type === "array") return `${typeOf(p.items)}[]`;
    if (p.type) return p.type;
    if (p.anyOf || p.oneOf) return (p.anyOf || p.oneOf).map(typeOf).join(" | ");
    return "any";
  }
  function paramHtml(f) {
    return `<div class="param"><span class="pn">${esc(f.name)}${f.required ? "" : "?"}</span><span class="pt">${esc(truncate(f.type, 40))}</span>${
      f.def !== undefined ? `<span class="pd">= ${esc(truncate(f.def, 24))}</span>` : ""
    }${f.desc ? `<div class="pdesc">${esc(f.desc)}</div>` : ""}</div>`;
  }
  /**
   * What a `prompt` battery node asked and got back: its options (the node's one argument) plus
   * the `prompt` / `answer` events it emitted. `null` for anything that is not a prompt.
   */
  function promptOf(n) {
    if (n._prompt !== undefined) return n._prompt;
    n._prompt = null;
    if (n.name !== "prompt" || n.depth === 0) return null;
    const opts =
      (n.v.args && n.v.args[0] && typeof n.v.args[0] === "object" ? n.v.args[0] : {}) || {};
    let message = opts.message;
    let answer = null;
    for (const it of n.entries) {
      if (it.e.level !== "event") continue;
      if (it.e.message.startsWith("prompt · ")) message = it.e.message.slice("prompt · ".length);
      else if (it.e.message.startsWith("answer · ")) {
        try {
          answer = JSON.parse(it.e.message.slice("answer · ".length));
        } catch {
          answer = { value: it.e.message.slice("answer · ".length) };
        }
      }
    }
    if (message === undefined && !answer) return null;
    n._prompt = {
      message,
      kind: opts.kind || "input",
      hint: opts.hint,
      choices: opts.choices,
      def: opts.default,
      timeoutMs: opts.timeoutMs,
      answer,
    };
    return n._prompt;
  }
  /** True for a node launched by `intent(…)`; `"step"` is how records before the rename spell it. */
  function isIntent(v) {
    return v.kind === "intent" || v.kind === "step";
  }
  /** True for a node a trajectory's `.proof(…)` made: one path, proven (or not) by its evidence. */
  function isProof(v) {
    return v.kind === "proof";
  }
  /** What a node is, for a card's subtitle: the om, an inline intent, a prompt, or an action. */
  function nodeKind(n) {
    if (n.depth === 0) return "om";
    if (promptOf(n)) return "prompt";
    if (isProof(n.v)) return "proof";
    return isIntent(n.v) ? "intent" : "action";
  }
  /** A name broken into at most two lines of `max` characters, at word boundaries when it can. */
  function wrapName(name, max) {
    if (name.length <= max) return [name];
    let cut = name.lastIndexOf(" ", max);
    if (cut < max * 0.5) cut = max;
    const first = name.slice(0, cut).trimEnd();
    return [first, truncate(name.slice(cut).trimStart(), max)];
  }
  function truncate(s, n) {
    n = Math.max(1, Math.floor(n));
    return s.length > n ? `${s.slice(0, Math.max(1, n - 1))}…` : s;
  }
  /** One tag as a chip — the tree, tooltips and details share it; the flow draws the same in SVG. */
  function chipHtml(t, max) {
    return `<span class="chip" title="${esc(t)}">${esc(truncate(t, max))}</span>`;
  }
  /** Up to `limit` tag chips, then a "+N" chip holding the rest. */
  function chipsHtml(tags, limit, max) {
    if (!tags || !tags.length) return "";
    const more =
      tags.length > limit
        ? `<span class="chip more" title="${esc(tags.slice(limit).join(", "))}">+${tags.length - limit}</span>`
        : "";
    return `<span class="chips">${tags
      .slice(0, limit)
      .map((t) => chipHtml(t, max))
      .join("")}${more}</span>`;
  }
  function displayName(n) {
    if (n.depth === 0) return "main";
    const p = promptOf(n);
    if (p && p.message) return `prompt: ${truncate(p.message, 48)}`;
    const tag = n.v.tags && n.v.tags[0];
    // Battery steps are named after their kind (`command`, `chromePage`); their first tag
    // is what the om called them, which is the more useful label.
    return tag && tag !== n.name && n.name.length > 28 ? tag : n.name;
  }
  function iconOf(n) {
    if (n.depth === 0) return "root";
    if (n.v.kind === "proof") return "proof";
    const s = `${n.name} ${(n.v.tags || []).join(" ")}`.toLowerCase();
    if (/^(npm|npx|node|pnpm|yarn|tsc|git|bun)\b/.test(n.name) || /command|shell|exec/.test(s))
      return "terminal";
    if (/chromepage|page:|tab/.test(s)) return "window";
    if (/browser|chrome/.test(s)) return "globe";
    if (/health|ready|gate|wait|port/.test(s)) return "pulse";
    if (/drive|inspect|click/.test(s)) return "cursor";
    if (/test|assert|validate/.test(s)) return "flask";
    if (/snapshot|screenshot/.test(s)) return "camera";
    if (/prompt|ask/.test(s)) return "chat";
    if (/build|compile|bundle/.test(s)) return "box";
    return "play";
  }
  function copy(text, message) {
    const done = () => toast(message || "Copied");
    if (navigator.clipboard && window.isSecureContext)
      navigator.clipboard.writeText(text).then(done, () => fallbackCopy(text, message));
    else fallbackCopy(text, message);
  }
  function fallbackCopy(text, message) {
    const t = document.createElement("textarea");
    t.value = text;
    document.body.appendChild(t);
    t.select();
    try {
      document.execCommand("copy");
      toast(message || "Copied");
    } catch {
      toast(text);
    }
    t.remove();
  }
  function toast(text) {
    const t = document.createElement("div");
    t.className = "toast";
    t.textContent = text;
    document.body.appendChild(t);
    setTimeout(() => t.remove(), 1400);
  }
  function download(name, text, mime) {
    const a = document.createElement("a");
    a.href = URL.createObjectURL(new Blob([text], { type: mime }));
    a.download = name;
    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 1000);
  }
  function toggleTheme() {
    const root = document.documentElement;
    const dark = root.dataset.theme
      ? root.dataset.theme === "dark"
      : !matchMedia("(prefers-color-scheme: light)").matches;
    root.dataset.theme = dark ? "light" : "dark";
    try {
      localStorage.setItem("omkit-report-theme", root.dataset.theme);
    } catch {
      /* storage may be unavailable on file:// */
    }
  }

  // ── boot ─────────────────────────────────────────────────
  const frame = () => new Promise((r) => requestAnimationFrame(() => setTimeout(r, 0)));
  const step = (t) => {
    const s = document.getElementById("loader-step");
    if (s) s.textContent = t;
  };
  async function boot() {
    try {
      const saved = localStorage.getItem("omkit-report-theme");
      if (saved) document.documentElement.dataset.theme = saved;
    } catch {
      /* ignore */
    }
    await frame();
    step("Parsing the run record…");
    await frame();
    const data = JSON.parse(document.getElementById("omkit-data").textContent);
    step(`Building ${data.run ? "the timeline" : "the view"}…`);
    await frame();
    const model = buildModel(data);
    const app = document.getElementById("app");
    app.hidden = false;
    App(model);
    await frame();
    const loader = document.getElementById("loader");
    loader.style.transition = "opacity 0.2s";
    loader.style.opacity = "0";
    setTimeout(() => loader.remove(), 220);
  }
  boot().catch((err) => {
    step(`Could not render this run: ${err && err.message ? err.message : err}`);
    console.error(err);
  });
})();
