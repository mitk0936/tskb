/* omkit run report — the viewer. Runs in the browser against the run's data
 * (`window.omkitData`, which load.js unpacks) and the global `d3`. Plain script: the build only
 * minifies it (scripts/copy-assets.mjs), and the writer packs it into report.html. */
(function () {
  "use strict";

  const TIP_TAGS = 6; // tag chips a hover tooltip shows before "+N"
  const TREE_TAGS = 4; // …and a timeline tree row
  const IDLE_MS = 5; // a step this short, with nothing to show, may have run none of its steps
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
    clock: "M12 3a9 9 0 1 0 0 18 9 9 0 0 0 0-18zM12 7v5l3 2",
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
    bolt: "M13 3L5 14h6l-1 7 8-11h-6z",
    info: "M12 3a9 9 0 1 0 0 18 9 9 0 0 0 0-18zM12 11v5M12 8h.01",
    locate:
      "M12 5a7 7 0 1 0 0 14 7 7 0 0 0 0-14zM12 2v3M12 19v3M2 12h3M19 12h3M12 10.5a1.5 1.5 0 1 0 0 3 1.5 1.5 0 0 0 0-3z",
    code: "M8 7l-5 5 5 5M16 7l5 5-5 5",
    search: "M11 4a7 7 0 1 0 0 14 7 7 0 0 0 0-14zM20 20l-4-4",
    up: "M6 15l6-6 6 6",
    down: "M6 9l6 6 6-6",
    external: "M14 4h6v6M20 4l-9 9M18 14v6H4V6h6",
    fit: "M4 9V4h5M15 4h5v5M20 15v5h-5M9 20H4v-5",
  };
  const svgIcon = (name, extra) =>
    `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"${
      extra || ""
    }><path d="${ICON[name]}"/></svg>`;

  // Hue means one thing in each view: which top-level action (timeline, flow) or which path
  // (map). Everything else is neutral, or a status: --ok, --fail, --cancel. The order is what
  // keeps neighbours apart for colour-blind readers: don't shuffle it.
  const PALETTE = ["--p1", "--p2", "--p3", "--p4", "--p5", "--p6"];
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
  /** `rel` under `folder`, in the folder's own separators; an absolute `rel` as it is. */
  const inFolder = (folder, rel) => {
    if (/^([A-Za-z]:)?[\\/]/.test(rel)) return rel;
    const sep = folder.includes("\\") ? "\\" : "/";
    return folder.replace(/[\\/]+$/, "") + sep + rel.split("/").join(sep);
  };
  const fileUrl = (p) =>
    "file:///" +
    String(p)
      .replace(/\\/g, "/")
      .replace(/^\/+/, "")
      .split("/")
      .map(encodeURIComponent)
      .join("/")
      .replace(/^([A-Za-z])%3A/, "$1:");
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
      if (v.logFile) v.logFile = inFolder(data.folder, v.logFile); // it comes relative to the run folder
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

    const { acts, stepsBy } = collectActs(nodes, links, items, t0);
    markIdle(nodes);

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
      acts,
      stepsBy,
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
   * Mark the steps that ran none of their own steps: an action that returned at once with nothing
   * to show for it, while another call of the same action in this run did run some, as with a case
   * that was not selected. It succeeded, so its status alone reads like work done. `idle.why` is
   * the last line it printed. How short it was is not enough to go by: plenty of real work, and
   * every short action without steps, takes no time either. A task its cache skipped is one for
   * certain: the run says so itself.
   */
  function markIdle(nodes) {
    const works = new Set(nodes.filter((n) => n.children.length).map((n) => n.v.definedAt));
    for (const n of nodes) {
      if (n.v.cached) n.idle = { why: "" };
      if (n.idle || n.depth === 0 || n.v.kind) continue;
      if (n.status !== "ok" || n.duration > IDLE_MS) continue;
      if (n.children.length || n.marks.length || isPoll(n.v)) continue;
      if (!n.v.definedAt || !works.has(n.v.definedAt)) continue;
      const said = n.entries.filter((i) => i.kind === "info").pop();
      n.idle = { why: said ? said.e.message : "" };
    }
  }

  /**
   * What a node did besides launching actions, as steps of its own for the flow to draw among its
   * children: the ref calls, waits and cancels it made (`links`), and the events it emitted
   * (`events`). Calls in a row on one handle are one step with a row per method, and so are
   * events emitted in a row; a wait or a cancel is always its own. Returns the acts by id, and
   * each node's steps — children and acts — in the order they started.
   */
  function collectActs(nodes, links, items, t0) {
    const acts = new Map();
    const stepsBy = new Map();
    const byPath = new Map(nodes.map((n) => [n.v.path, n]));
    const linkAt = new Map(links.map((l) => [l.item.e.sequence, l]));
    const itemAt = new Map(items.map((i) => [i.e.sequence, i]));
    // two things in the same millisecond go by their place in the log
    const seqOf = (s) => (s.act ? s.act.seq : s.entries.length ? s.entries[0].e.sequence : 0);
    const inOrder = (a, b) => a.start - b.start || seqOf(a) - seqOf(b);
    for (const n of nodes) {
      const kids = [...n.children].sort(inOrder);
      // an action's body starts just after the call that launched it, so a wait on the next line
      // can be stamped first: nothing is done to an action before that action
      const did = [
        ...(n.v.links || []).map((v) => ({ v, op: v.op, to: byPath.get(v.node) || null })),
        ...(n.v.events || []).map((v) => ({ v, op: "emit", to: null })),
      ]
        .map((d) => ({ ...d, start: Math.max(d.v.startedAt - t0, d.to ? d.to.start : 0) }))
        .sort((a, b) => a.start - b.start || a.v.sequence - b.v.sequence);
      const own = [];
      for (const d of did) {
        if (d.op !== "emit" && !d.to) continue;
        const { start } = d;
        const last = own[own.length - 1];
        const joins =
          last &&
          (d.op === "ref" || d.op === "emit") &&
          last.act.op === d.op &&
          last.act.to === d.to &&
          !kids.some((k) => {
            const after = { start, act: { seq: d.v.sequence } };
            return inOrder(last, k) < 0 && inOrder(k, after) < 0;
          });
        let a = joins ? last : null;
        if (!a) {
          const hue = d.to || n;
          a = {
            id: `${n.id}#${own.length + 1}`,
            name: "",
            v: { calledAt: d.v.site, tags: [], args: [], children: [] },
            parent: n,
            depth: n.depth + 1,
            branch: hue.branch,
            children: [],
            entries: [],
            status: "ok",
            start,
            end: start,
            act: { op: d.op, to: d.to, rows: [], sites: [], count: 0, seq: d.v.sequence },
          };
          own.push(a);
          acts.set(a.id, a);
        }
        const failed = d.v.outcome === "failed";
        const count = d.v.count || 1;
        const key = d.v.key || "";
        const item = itemAt.get(d.v.sequence);
        const row = a.act.rows.find((r) => r.key === key);
        if (row) {
          row.count += count;
          row.ms += d.v.duration || 0;
          row.failed = row.failed || failed;
        } else
          a.act.rows.push({
            key,
            count,
            ms: d.v.duration || 0,
            failed,
            link: linkAt.get(d.v.sequence) || null,
            // what the event carried, as its log line has it: `key · payload`
            payload: d.op === "emit" && item ? item.e.message.slice(key.length + 3) : "",
          });
        a.act.count += count;
        if (d.v.site && !a.act.sites.includes(d.v.site)) a.act.sites.push(d.v.site);
        if (failed) a.status = "failed";
        a.end = Math.max(a.end, d.v.endedAt - t0);
        a.duration = a.end - a.start;
        a.name = actLabel(a.act);
      }
      stepsBy.set(n.id, [...kids, ...own].sort(inOrder));
    }
    return { acts, stepsBy };
  }
  /** What an act did, in a few words. */
  function actLabel({ op, to, rows, count }) {
    const key = rows[0].key;
    if (op === "once") return `wait for ${key}`;
    if (op === "cancel") return `cancel ${displayName(to)}`;
    if (op === "emit") return rows.length > 1 ? `${count} events` : key;
    return rows.length > 1 ? displayName(to) : `${displayName(to)}.${key}()`;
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
    // the bottom panel's tabs, by how often they are needed
    const LOWER_TABS = ["errors", "asserts", "logs", "events", "snapshots"];
    const state = {
      view: "timeline",
      flowMode: "read", // the flow in words, or beside its code ("code"): it always opens in words
      selected: model.root.id,
      collapsed: new Set(),
      quickRows: false, // quick steps as rows of their own, not ticks on their parent's bar
      zoom: d3.zoomIdentity,
      detailOpen: new Set(["errors"]), // details-panel sections left open
      errFilter: "all",
      errHl: false,
      errOpen: new Set(),
      lowerTab: firstTab(),
      errOutputOpen: false, // error output is mostly noise: its section starts folded
      // on a phone the bottom panel starts folded to its heading, but for the map's: paths are picked there
      // …and in the flow, a run's first page, on any screen: what it did comes first
      lowerShut: { map: false, flow: true, rest: true },
      filter: "",
      pin: null,
      trajFocus: null, // the one path picked on the Map tab, by name; null draws them all
      mapStep: -1, // the step of it you are on, from 0; -1 shows the whole path
      mapMode: "map", // a picked path on the map, or alone as a "diagram"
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
      axis: app.querySelector(".tl-head svg.axis"),
      body: app.querySelector(".tl-body"),
      tree: app.querySelector(".tree"),
      chart: app.querySelector(".chart"),
      flow: app.querySelector(".flow-view"),
      map: app.querySelector(".map-view"),
      diagram: app.querySelector(".diagram-view"),
      details: app.querySelector(".details"),
      lower: app.querySelector(".lower"),
    };
    const tip = document.createElement("div");
    tip.className = "tip";
    tip.hidden = true;
    document.body.appendChild(tip);

    const text = window.omkitText;
    const words = window.omkitWords({ model, promptOf, propLabel });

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
    app.querySelector("#more").addEventListener("click", (ev) => openMenu(ev.currentTarget));
    const goWarnings = app.querySelector("#go-warnings");
    if (goWarnings) goWarnings.addEventListener("click", () => openErrors(false));
    const goErrors = app.querySelector("#go-errors");
    if (goErrors) goErrors.addEventListener("click", () => openErrors(true));
    // ── a tab's two views of one thing: the flow in words or in code, a path on the map or alone ──
    const SWITCH = { flow: (mode) => setFlowMode(mode), map: (mode) => setMapMode(mode) };
    app.querySelectorAll("[data-switch] [data-mode]").forEach((b) =>
      b.addEventListener("click", () => {
        const { switch: which } = b.parentNode.dataset;
        SWITCH[which](b.dataset.mode);
      })
    );
    function markSwitch(which, mode) {
      app.querySelectorAll(`[data-switch="${which}"] [data-mode]`).forEach((b) => {
        b.classList.toggle("active", b.dataset.mode === mode);
        b.setAttribute("aria-pressed", String(b.dataset.mode === mode));
      });
    }
    // ── what this page is: the ⓘ by the title opens it, about the tab you are on ──
    const info = app.querySelector("#om-info");
    const about = app.querySelector("#about");
    const toggleAbout = (open) => {
      if (open) {
        about.innerHTML = aboutHtml(model, state.view);
        if (!intro.hidden) putIntroAway(); // the panel says it all, and more
      }
      about.hidden = !open;
      info.setAttribute("aria-expanded", String(open));
      info.classList.toggle("active", open);
    };
    info.addEventListener("click", () => toggleAbout(about.hidden));
    about.addEventListener("click", (e) => {
      const b = e.target.closest("button");
      if (!b) return;
      if (b.hasAttribute("data-about-close")) toggleAbout(false);
      else if (b.dataset.aboutView) {
        setView(b.dataset.aboutView);
        toggleAbout(true);
      }
    });
    document.addEventListener("click", (e) => {
      if (!about.hidden && !about.contains(e.target) && !info.contains(e.target))
        toggleAbout(false);
    });
    document.addEventListener("keydown", (e) => e.key === "Escape" && toggleAbout(false));
    // and, the first time each tab shows, a card on it saying what it is: "Got it" puts it away
    const intro = app.querySelector("#tab-intro");
    const SEEN_KEY = "omkit-report-seen";
    const seenTabs = () => {
      try {
        return JSON.parse(localStorage.getItem(SEEN_KEY) || "[]");
      } catch {
        return [];
      }
    };
    function showIntro(v) {
      const tab = TAB_INFO[v];
      intro.hidden = !tab || seenTabs().includes(v);
      if (intro.hidden) return;
      intro.dataset.view = v;
      intro.innerHTML = `<div class="ti-head">${svgIcon("info")}<b>${tab.name}</b><span>${esc(tab.kind)}</span></div>
        <p>${esc(tab.short)}</p>
        <div class="ti-btns"><button class="btn solo" data-intro-more>How to read it</button><button class="btn solo primary" data-intro-ok>Got it</button></div>`;
    }
    function putIntroAway() {
      try {
        localStorage.setItem(SEEN_KEY, JSON.stringify([...seenTabs(), intro.dataset.view]));
      } catch {}
      intro.hidden = true;
    }
    intro.addEventListener("click", (e) => {
      const b = e.target.closest("button");
      if (!b) return;
      putIntroAway();
      if (b.hasAttribute("data-intro-more")) {
        e.stopPropagation(); // not an outside click: it opens the panel
        toggleAbout(true);
      }
    });
    // the action list folds away to give the timeline the width; the choice is kept
    const treeFold = app.querySelector("#tree-fold");
    const foldTree = (off) => {
      el.timeline.classList.toggle("tree-off", off);
      const what = off ? "Show the actions" : "Hide the actions";
      treeFold.setAttribute("aria-label", what);
      treeFold.title = what;
      try {
        localStorage.setItem("omkit-report-tree", off ? "off" : "on");
      } catch {}
    };
    treeFold.addEventListener("click", () => {
      foldTree(!el.timeline.classList.contains("tree-off"));
      relayout();
    });
    try {
      if (localStorage.getItem("omkit-report-tree") === "off") foldTree(true);
    } catch {}
    const legendBtn = app.querySelector("#legend-btn");
    const legend = app.querySelector("#legend");
    const toggleLegend = (open) => {
      legend.hidden = !open;
      legendBtn.setAttribute("aria-expanded", String(open));
      legendBtn.classList.toggle("active", open);
    };
    legendBtn.addEventListener("click", () => toggleLegend(legend.hidden));
    legend
      .querySelector("[data-legend-close]")
      .addEventListener("click", () => toggleLegend(false));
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
      // touches are handled below: d3 would take every swipe, and the list could not scroll
      .filter((e) =>
        e.type === "wheel"
          ? e.ctrlKey || e.metaKey
          : !e.button && e.type !== "dblclick" && !e.type.startsWith("touch")
      )
      .on("zoom", (e) => onZoom(e.transform));
    const flowZoom = d3
      .zoom()
      .scaleExtent([0.1, 4])
      .filter((e) =>
        e.type === "wheel" ? e.ctrlKey || e.metaKey : !e.button && e.type !== "dblclick"
      )
      .wheelDelta((e) => -e.deltaY * (e.deltaMode === 1 ? 0.05 : 0.0025))
      .constrain((t) => (flowView ? clampFlow(t.x, t.y, t.k) : t))
      .on("zoom", (e) => {
        flowG.attr("transform", e.transform);
        flowT = e.transform;
        syncFlowHeads();
      });

    /*
     * Touch on the timeline. Up and down is the browser's own scroll through the actions; across
     * pans time; two fingers pinch time. Only the time axis moves: rows are the list, not a scale.
     */
    const fingers = new Map();
    let touchFrom = null; // the zoom and finger positions when the fingers last changed
    const fingerX = (e) => e.clientX - el.chart.getBoundingClientRect().left;
    const touchStart = () => {
      touchFrom = { t: state.zoom, at: new Map(fingers), across: fingers.size > 1 };
    };
    el.chart.addEventListener("pointerdown", (e) => {
      if (e.pointerType !== "touch") return;
      fingers.set(e.pointerId, { x: fingerX(e), y: e.clientY });
      touchStart();
    });
    el.chart.addEventListener("pointermove", (e) => {
      if (!fingers.has(e.pointerId) || !touchFrom || !chartSvg) return;
      fingers.set(e.pointerId, { x: fingerX(e), y: e.clientY });
      const ids = [...touchFrom.at.keys()].filter((id) => fingers.has(id));
      const { t } = touchFrom;
      let next;
      if (ids.length === 1) {
        const a = touchFrom.at.get(ids[0]);
        const b = fingers.get(ids[0]);
        const dx = b.x - a.x;
        if (!touchFrom.across) {
          // a few pixels decide: mostly down, it is a scroll, and the browser has it
          if (Math.abs(dx) < 8 && Math.abs(b.y - a.y) < 8) return;
          if (Math.abs(b.y - a.y) > Math.abs(dx)) return (touchFrom = null);
          touchFrom.across = true;
        }
        next = d3.zoomIdentity.translate(t.x + dx, 0).scale(t.k);
      } else if (ids.length >= 2) {
        const [a0, b0] = ids.slice(0, 2).map((id) => touchFrom.at.get(id).x);
        const [a1, b1] = ids.slice(0, 2).map((id) => fingers.get(id).x);
        const gap0 = Math.abs(b0 - a0);
        if (gap0 < 10) return;
        const k = Math.min(5000, Math.max(1, (t.k * Math.abs(b1 - a1)) / gap0));
        const mid = t.invertX((a0 + b0) / 2); // the time between the fingers stays between them
        next = d3.zoomIdentity.translate((a1 + b1) / 2 - k * mid, 0).scale(k);
      } else return;
      hideTip();
      chartSvg.call(chartZoom.transform, next);
    });
    const touchEnd = (e) => {
      if (!fingers.delete(e.pointerId)) return;
      if (fingers.size) touchStart();
      else touchFrom = null;
    };
    el.chart.addEventListener("pointerup", touchEnd);
    el.chart.addEventListener("pointercancel", touchEnd);

    function activeZoom() {
      return { z: chartZoom, sel: d3.select(el.chart).select("svg") };
    }
    function onZoom(t) {
      state.zoom = t;
      redrawX();
    }
    function zoomBy(k) {
      if (asDiagram()) return diagram.zoomBy(k);
      mapBefore = null;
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
      if (asDiagram()) return diagram.fit();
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
      mapStop();
      // the Map tab has panels of its own: the paths to pick from at the right, the picked one below
      const panels = (state.view === "map") !== (v === "map");
      // the first time, it opens on the first path, not on all of them at once: Start walks it
      const first = v === "map" && !mapOpened && !state.trajFocus && walkOrder()[0];
      if (v === "map") mapOpened = true;
      if (first) state.trajFocus = first.name;
      state.view = v;
      app
        .querySelectorAll("[data-view]")
        .forEach((b) => b.classList.toggle("active", b.dataset.view === v));
      el.body.hidden = v !== "timeline";
      el.head.hidden = v !== "timeline";
      app.classList.toggle("is-flow", v === "flow");
      el.timeline.classList.toggle("is-flow", v === "flow");
      el.timeline.classList.toggle("is-map", v === "map");
      el.flow.hidden = v !== "flow";
      app.querySelector('[data-switch="flow"]').hidden = v !== "flow";
      markSwitch("flow", state.flowMode);
      el.map.hidden = v !== "map";
      app.querySelector("#details-btn span").textContent = v === "map" ? "Paths" : "Details";
      showDetails(false);
      showIntro(v);
      if (!about.hidden) about.innerHTML = aboutHtml(model, v);
      foldLower(); // before the map is fitted: the room it has depends on it
      syncDiagram();
      renderAll();
      if (panels) {
        closeCode();
        renderDetails();
        renderLower();
      }
      if (first) fitPath(first.name);
    }

    // ── tree + timeline ──
    /**
     * A step over in a moment, with nothing under it and nothing wrong: a tick on its parent's bar,
     * not a row. A row each, they are most of a run's height and say least.
     */
    const QUICK_MS = 5;
    const isQuick = (n) =>
      !state.quickRows &&
      n.depth > 0 &&
      !n.children.length &&
      n.status === "ok" &&
      n.duration <= QUICK_MS;
    const rowKids = (n) => n.children.filter((c) => !isQuick(c));
    function visible() {
      const out = [];
      (function walk(n) {
        out.push(n);
        if (!state.collapsed.has(n.id)) rowKids(n).forEach(walk);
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
      const quick = n.children.length - rowKids(n).length;
      const twist = rowKids(n).length
        ? `<button class="twist ${open ? "open" : ""}" aria-label="${open ? "Collapse" : "Expand"}">${svgIcon("chevron")}</button>`
        : '<span class="twist"></span>';
      const color = colorOf(n);
      const tags = chipsHtml(n.v.tags, TREE_TAGS, 32);
      // quiet rows: a status only when it is not ok, a time only on an open parent (bars carry theirs)
      const meta = [
        n.status !== "ok" || n.idle
          ? `<span class="st ${lookOf(n)}"><span class="dot ${lookOf(n)}"></span>${esc(statusText(n))}</span>`
          : "",
        n.children.length && open ? `<span class="du">${fmtDur(n.duration)}</span>` : "",
        quick
          ? `<span class="du" title="Steps of ${QUICK_MS}ms or less: ticks on the bar">${quick} quick</span>`
          : "",
      ].filter(Boolean);
      return `<div class="row ${state.selected === n.id ? "selected" : ""}" data-id="${esc(n.id)}">
        <div class="name" style="padding-left:${n.depth ? 4 : 10}px">${guides}${twist}
          <span class="icon" style="color:${color};background:${alpha(color, 0.16)}">${svgIcon(iconOf(n))}</span>
          <span class="lines">
            <span class="l1"><span class="label">${labelHtml(n)}</span>${
              model.errorsBy.get(n)
                ? `<span class="errbadge" title="${model.errorsBy.get(n)} error${model.errorsBy.get(n) > 1 ? "s" : ""}">${model.errorsBy.get(n)}</span>`
                : ""
            }</span>
            <span class="l2">${tags}${meta.length ? `<span class="meta">${meta.join('<span class="sep">·</span>')}</span>` : ""}</span>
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
      const near = nearSelected();
      // parent → child elbows, only around the selected action: the tree's indent already says
      // who holds whom, and a line from every parent to every child crosses the whole chart
      const links = rowsNow.filter(
        (n) => n.parent && index.has(n.parent.id) && near.trail.has(n.id)
      );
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
          // the selected action's row, across the whole chart
          r.append("rect").attr("class", "band").attr("x", 0).attr("height", ROW_H);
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
          r.append("g").attr("class", "ticks");
          r.append("g").attr("class", "marks");
          const cb = r.append("g").attr("class", "code-btn src");
          cb.append("circle").attr("r", 9);
          cb.append("text").attr("text-anchor", "middle").attr("y", 3.5).text("<>");
          return r;
        })
        .attr("transform", (_n, i) => `translate(0,${i * ROW_H})`)
        .classed("sel", (n) => n.id === state.selected);

      g.select("rect.band").attr("width", W);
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
        // beside its bar, a name the tree already gives is said only near the selection
        const full = inside || near.rows.has(n.id) || n.status === "failed";
        const shown =
          !full && outside
            ? fmtDur(n.duration)
            : inside || outside
              ? text
              : truncate(text, (w - 14) / 6.6);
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

      g.select("g.ticks").each(function (n) {
        drawTicks(d3.select(this), n, x);
      });
      g.select("g.marks").each(function (n) {
        drawMarks(d3.select(this), n, x, !near.rows.has(n.id));
      });
      // away from the selected action's branch, rows step back; the om's own selection dims none
      g.classed("far", (n) => !!near.sel && near.sel.depth > 0 && !near.branch.has(n.id));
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
    /**
     * What the timeline spells out in full: the selected action, its parents and its children.
     * `trail`: the rows whose elbow to their parent is drawn — the way up from the selection, and
     * down to its children (not the om's own, which are every top-level row).
     */
    function nearSelected() {
      const sel = model.byId.get(state.selected);
      const rows = new Set();
      const trail = new Set();
      if (!sel) return { sel, rows, trail };
      for (let p = sel; p; p = p.parent) {
        rows.add(p.id);
        trail.add(p.id);
      }
      for (const c of sel.children) {
        rows.add(c.id);
        if (sel.depth) trail.add(c.id);
      }
      // `branch`: its parents, itself and all under it
      const branch = new Set(rows);
      (function down(n) {
        for (const c of n.children) {
          branch.add(c.id);
          down(c);
        }
      })(sel);
      return { sel, rows, trail, branch };
    }
    /** A parent's quick steps, as ticks across its bar: each one its tooltip and its details. */
    function drawTicks(g, n, x) {
      const quick = n.children.filter(isQuick);
      g.selectAll("rect.tick")
        .data(quick, (k) => k.id)
        .join("rect")
        .attr("class", "tick")
        .classed("selected", (k) => k.id === state.selected)
        .attr("x", (k) => x(k.start) - 2)
        .attr("y", BAR_Y - 4)
        .attr("width", 4)
        .attr("height", BAR_H + 8)
        .attr("rx", 2)
        .attr("fill", (k) => colorOf(k))
        .call(bindNode);
    }
    function drawWires(x, extra) {
      const { sel } = nearSelected();
      // a wait or a cancel is drawn when it is the selected action's: hover a mark for the others
      const mine = (l) => sel && sel.depth && (l.from === sel || l.to === sel);
      const shown = model.links.filter((l) => l === extra || (l.op !== "ref" && mine(l)));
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

    /** `quiet`: a row away from the selection draws its marks small and unlabelled, but a fault. */
    function drawMarks(g, n, x, quiet) {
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
        .attr("class", (d) => `mark ${worst(d)}${quiet && !loud(d) ? " quiet" : ""}`)
        .attr("cx", (d) => d.px)
        .attr("cy", cy)
        .attr("r", (d) => (quiet && !loud(d) ? 3 : d.more.length ? 6 : 5))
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
        if (quiet && !loud(d)) continue;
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
    /** A mark that is shown in full on any row: something went wrong there. */
    const loud = (d) => ["fail", "error", "cancel"].includes(worst(d));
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

    // ── flow view ──
    //
    // A run as metro lines. Each node's steps are numbered stops on one line, in start order;
    // the stretch after a stop keeps that stop's colour until the next one starts. A child still
    // running when its siblings start is marked on the line where it ended. What a node did itself
    // is a stop too: calls on another action's ref, waits, cancels, and events it emitted. Under a parent whose
    // code is open, that code runs down the empty column beside its line, cut at its calls so each
    // one is level with the stop it started: scrolling reads the code and the run together.
    const FLOW = {
      CW: 290,
      CH: 58,
      ACT: 46, // an act's card: one line, level with its stop
      MH: 26, // a mark on a line: a snapshot, an artifact or an assertion, where it happened
      GY: 26,
      RAIL: 46,
      HEAD: 64,
      AY: 25,
      BAR: 12,
      CODE: [300, 760], // a code column is as wide as its longest line, within these
      SAY_UP: 10, // half a line of that text: its first line is centred on its stop
      SAY: 480, // …and the text that takes its place no wider than this: a line easy to read
      INTRO: 360, // the least the run's own column is, with no code to size it
      FILE: 24, // the line above the code that names its file
      LH: 18,
    };
    let flowG = null;
    let flowView = null; // the drawn layout: { svg, pos, lanes, bounds, … }
    let flowT = null; // the transform to keep across a redraw
    const flowCode = new Set(); // parents whose code is open under their card
    let flowSwitched = null; // the last switch of view: the step it held, and where that left the flow
    let flowSlid = null; // …and the slide that made room for the details panel
    let flowCodeInit = false;
    const flowShut = new Set(); // parents whose steps are folded away
    const flowWide = new Set(); // runs of code lines unfolded by a click
    // a node's steps: the actions it launched, and what it did itself (see `collectActs`)
    const stepsOf = (n) => model.stepsBy.get(n.id) || [];
    const flowNode = (id) => model.byId.get(id) || model.acts.get(id);
    const stopColor = (n) =>
      n.status === "failed"
        ? css("--fail")
        : n.idle
          ? css("--text-3")
          : n.act
            ? colorOf(n)
            : hueOf(n);
    const flowLineWidth = (depth) => [8, 6, 5][depth] || 4;

    /**
     * A card's two lines. In the code view: what the code calls it ({@link callExpr}), and what it
     * calls itself. In words: its title, and its string name.
     */
    function flowCardText(n, mode = state.flowMode) {
      if (mode === "read") {
        const name = words.codeName(n);
        return { title: words.title(n), sub: name && `(${name})` };
      }
      if (n.act) return actCardText(n);
      if (!n.depth) return { title: model.data.name || displayName(n), sub: "" };
      const c = callOf(n);
      const dn = displayName(n);
      if (!c) return { title: dn, sub: "" };
      const call = `${c.bind ? `${c.bind} = ` : ""}${c.callee}()`;
      return /\s/.test(dn)
        ? { title: dn, sub: call }
        : { title: call, sub: c.callee === dn ? "" : dn };
    }
    /**
     * Where each part of an action's card sits, top down, and so how tall it is: its title, the
     * name under it, its tags, then its last line. It is as tall as the taller of its two
     * versions, in words and in code, and its last line stays at the bottom: switching between
     * them moves neither the card nor its duration.
     */
    function flowCardBox(n, mode = state.flowMode) {
      if (n.act) return { h: FLOW.ACT };
      const version = (mode) => {
        const { title, sub } = flowCardText(n, mode);
        const lines = wrapFlowTitle(title, 25, mode === "read" ? 3 : 2);
        let y = 23 + (lines.length - 1) * 16; // the last title line's baseline
        const subY = sub ? (y += 15) : null;
        const tagsY = n.v.tags && n.v.tags.length ? y + 9 : null; // the chips' top
        if (tagsY != null) y = tagsY + 16;
        return { lines, sub, subY, tagsY, h: Math.max(FLOW.CH, y + 30) };
      };
      const h = Math.max(version("read").h, version("code").h);
      return { ...version(mode), h, foot: h - 12 };
    }
    /** At most `most` lines, broken at a space whenever there is one: a call is never cut mid-name. */
    function wrapFlowTitle(s, max, most) {
      const lines = [];
      while (s.length > max && lines.length < most - 1) {
        const cut = s.lastIndexOf(" ", max);
        if (cut < 1) break;
        lines.push(s.slice(0, cut));
        s = s.slice(cut + 1);
      }
      return [...lines, truncate(s, max)];
    }
    /** An act's one line, as its card has room for it. */
    function flowActTitle(n, mode = state.flowMode) {
      const { title } = flowCardText(n, mode);
      const many =
        mode === "code" && n.act.op === "ref" && n.act.rows.length > 1
          ? ` · ${n.act.count} calls`
          : "";
      return truncate(title + many, n.act.op === "ref" || n.act.op === "once" ? 28 : 34);
    }

    // ── the flow's text: what stands beside a stop when its code doesn't ──
    const MARKS = { ok: "✓", failed: "✗", cancelled: "■", idle: "–", running: "…" };
    const FLOW_SAY = { about: 4, quote: 2, paths: 3 }; // the most lines of each
    /**
     * What a step is for and what came of it, as rows with their heights: `{ rows, h }`. A wait or
     * a call has none, for its card says it all, unless the card had to cut it: the card in words,
     * whichever is showing, for the code view leaves room for this text as well.
     */
    function flowTextBlock(n, width) {
      const rows = [];
      const say = (cls, s, most, more) => {
        const bold = cls === "said" || cls === "path";
        for (const line of text.wrap(s, 13, width, bold ? 600 : 400, most))
          rows.push({ cls, text: line, h: 19, ...more });
      };
      const title = words.title(n);
      if (n.act) {
        if (flowActTitle(n, "read") !== title) say("about", title, 3);
      } else {
        const shown = flowCardBox(n, "read").lines.join(" ");
        const about = words.about(n);
        if (shown !== title) say("about", title, 3);
        if (about) say("about", about, FLOW_SAY.about);
        const { status, text: said, quote } = words.outcome(n);
        const paths = words.proved(n);
        const proof = n.v.kind === "proof";
        // a proof's title is its path already: its outcome is what leads there
        say("said", `${MARKS[status]} ${said}`, 2, {
          status,
          ...(proof && paths[0] && { path: paths[0].name }),
        });
        if (quote) say("quote", `“${quote}”`, FLOW_SAY.quote);
        if (!proof) {
          for (const p of paths.slice(0, FLOW_SAY.paths))
            rows.push({
              cls: "path",
              text: text.clip(`${p.ok ? "✓ Proves" : "✗ Breaks"} “${p.label}”`, 13, width, 600),
              h: 19,
              status: p.ok ? "ok" : "failed",
              path: p.name,
            });
          const more = paths.length - FLOW_SAY.paths;
          if (more > 0) say("more", `+${more} more path${more === 1 ? "" : "s"}`, 1);
        }
      }
      return { rows, h: rows.reduce((h, r) => h + r.h, 0) };
    }
    /** A tag chip in SVG, matching the HTML `.chip`; returns its group and width. */
    function svgChip(parent, x, label) {
      const g = parent.append("g").attr("class", "tchip").attr("transform", `translate(${x},0)`);
      const rect = g.append("rect").attr("height", 16).attr("rx", 4);
      const text = g.append("text").attr("x", 6).attr("y", 11.5).text(label);
      const w = (text.node().getComputedTextLength() || label.length * 6) + 12;
      rect.attr("width", w);
      return { g, w };
    }
    /** The handle a ref call was made on, as the code names it: the `page` of `page.goto(…)`. */
    function handleName(n) {
      const key = n.act.rows[0].key.replace(/[^\w]/g, "\\$&");
      const c = !isLib(n.v.calledAt) && codeOf(n.v.calledAt);
      const line = c && c.text.split("\n")[+(/:(\d+)$/.exec(n.v.calledAt) || [])[1] - c.start];
      const m = line && new RegExp(`([A-Za-z_$][\\w$.]*)\\.${key}\\s*\\(`).exec(line);
      return m ? m[1] : displayName(n.act.to);
    }
    /** An act's card: what was called, waited on or emitted, and on which action. */
    function actCardText(n) {
      const { op, to, rows, count } = n.act;
      const one = rows.length === 1;
      const times = one && count > 1 ? ` ×${count}` : "";
      if (op === "ref") {
        const on = handleName(n);
        return one
          ? { title: `${on}.${rows[0].key}()${times}`, sub: `on ${displayName(to)}` }
          : { title: on, sub: `on ${displayName(to)}` };
      }
      if (op === "once") {
        const how = { ended: " · it ended first", failed: " · failed" }[
          (rows[0].link || {}).outcome
        ];
        return { title: actLabel(n.act), sub: `on ${displayName(to)}${how || ""}` };
      }
      if (op === "cancel") return { title: actLabel(n.act), sub: "" };
      return { title: `${actLabel(n.act)}${times}`, sub: one ? rows[0].payload : "" };
    }
    /** An act's tooltip: the link in full, or its methods and events, one per line. */
    function actTip(n) {
      const { op, to, rows, count } = n.act;
      if (op !== "emit" && rows.length === 1 && rows[0].link) return linkTip(rows[0].link, count);
      const { title } = actCardText(n);
      const who = `<b>${esc(displayName(n.parent))}</b>`;
      const what =
        op === "emit"
          ? `${who} emitted ${count > 1 ? `${count} events` : `<b>${esc(rows[0].key)}</b>`}`
          : `${who} made ${count} calls on <b>${esc(displayName(to))}</b>'s ref`;
      const list = rows
        .slice(0, 14)
        .map(
          (r) =>
            `<div class="mono small">${esc(r.key)}${op === "ref" ? "()" : ""}${r.count > 1 ? ` ×${r.count}` : ""}${
              op === "ref"
                ? ` · ${fmtDur(r.ms)}`
                : r.payload
                  ? ` · ${esc(truncate(r.payload, 120))}`
                  : ""
            }${r.failed ? " · failed" : ""}</div>`
        )
        .join("");
      const more = rows.length > 14 ? `<div class="ts">+${rows.length - 14} more</div>` : "";
      return `<div class="tt">${esc(title)}</div><div class="summary">${what}</div>${list}${more}
        <div class="tmeta">${fmtRel(n.start)}</div>`;
    }
    /**
     * The run's own text, at the top of its line where its code would start: what it is for, how
     * it went, with a way to the step that failed, and what else it says of itself (what it needs
     * and changes; some oms say a lot, so each has two lines here and all of it in the details).
     */
    function flowIntro(width) {
      const rows = [];
      for (const line of text.wrap(words.about(model.root), 14, width, 400, 6))
        rows.push({ cls: "about", text: line, h: 21 });
      const { status, title, line, facts: numbers, failedStep } = words.run();
      for (const said of text.wrap(`${MARKS[status]} ${title} · ${numbers}`, 13, width, 600, 3))
        rows.push({ cls: "verdict", text: said, h: 21, status });
      if (failedStep)
        for (const why of text.wrap(line, 13, width, 600, 2))
          rows.push({ cls: "said", text: why, h: 20, status, to: failedStep.id });
      const facts = words.facts(model.root);
      const names = facts.map((f) => f.key);
      const keyW = Math.min(width * 0.4, text.widest(names, 13, 600) + 14);
      for (const { key, text: value, url } of facts) {
        const lines = url
          ? [text.clip(value, 13, width - keyW, 400)]
          : text.wrap(value, 13, width - keyW, 400, 2);
        lines.forEach((line, i) =>
          rows.push({
            cls: "fact",
            key: i ? "" : key,
            keyW,
            text: line,
            h: 20,
            ...(url && { url }),
          })
        );
      }
      return { rows, h: rows.reduce((h, r) => h + r.h, 0) };
    }
    /**
     * The card the run's line ends in: how it ended, why, its numbers, and the paths it checked,
     * each a way to the Map. The first ten of them; the Map lists them all.
     */
    function flowResult() {
      const width = FLOW.CW - 32;
      const { status, title, line, facts, failedStep } = words.run();
      const rows = [{ cls: "ended", text: `${MARKS[status]} ${title}`, h: 26, status }];
      const say = (cls, s, more) => {
        for (const l of text.wrap(s, 13, width, cls === "said" ? 600 : 400, 3))
          rows.push({ cls, text: l, h: 19, ...more });
      };
      if (failedStep) say("said", line, { status, to: failedStep.id });
      else say("about", line);
      say("about", facts);
      const { paths } = words;
      const most = paths.length > 10 ? 10 : paths.length;
      paths.slice(0, most).forEach((p, i) =>
        rows.push({
          cls: "path",
          text: text.clip(`${p.ok ? "✓" : "✗"} ${p.label}`, 13, width, 600),
          h: 21,
          status: p.ok ? "ok" : "failed",
          path: p.name,
          ...(!i && { first: true }),
        })
      );
      if (paths.length > most)
        rows.push({
          cls: "more",
          text: `+${paths.length - most} more on the map`,
          h: 21,
          view: "map",
        });
      const h = rows.reduce((sum, r) => sum + r.h, 0) + (paths.length ? 10 : 0) + 24;
      return { rows, h, status };
    }
    let codeChar = 0;
    /** How wide `code`'s column has to be for its longest line to show, with what trails it. */
    function codeWidth(code) {
      if (!codeChar) {
        const ctx = document.createElement("canvas").getContext("2d");
        ctx.font = `11.5px ${css("--mono")}`;
        codeChar = ctx.measureText("0".repeat(50)).width / 50;
      }
      let w = 0;
      for (const rows of [...[...code.cuts.values()].map((c) => c.rows), code.tail])
        for (const r of rows) {
          if (r.gap) continue;
          const steps = r.inner
            ? Math.min(2, r.inner.length) * 60 + (r.inner.length > 2 ? 34 : 0)
            : 0;
          w = Math.max(w, r.len * codeChar + steps + (r.call ? 46 : 0));
        }
      const [min, max] = FLOW.CODE;
      return Math.ceil(Math.max(min, Math.min(max, w + 50)));
    }

    /** A parent's own source, and the line of it each step was called from; null when none is known. */
    const siteOf = (s) => {
      const m = /^(.*?):(\d+)(?::\d+)?$/.exec(s || "");
      return m ? { file: m[1], line: +m[2] } : null;
    };
    /** The lines a step's call takes in `file`; for calls made in a row, from the first to the last. */
    function extentOf(k, file) {
      const parts = (k.act ? k.act.sites : [k.v.calledAt])
        .filter((s) => (siteOf(s) || {}).file === file)
        .map(codeOf)
        .filter(Boolean);
      if (!parts.length) return null;
      return {
        from: Math.min(...parts.map((c) => c.from)),
        to: Math.max(...parts.map((c) => c.to)),
      };
    }
    const flowSourceMemo = new Map();
    function flowSource(n) {
      if (flowSourceMemo.has(n.id)) return flowSourceMemo.get(n.id);
      const kids = stepsOf(n);
      const sites = kids.map((k) => (isLib(k.v.calledAt) ? null : siteOf(k.v.calledAt)));
      const count = new Map();
      for (const s of sites) if (s) count.set(s.file, (count.get(s.file) || 0) + 1);
      const own = isLib(n.v.definedAt) ? null : siteOf(n.v.definedAt);
      // where its steps are called from: its own file, or the one most of them are called in
      const mine = !!own && count.has(own.file);
      const most = [...count].sort((a, b) => b[1] - a[1])[0];
      const file = mine ? own.file : most && most[0];
      const site = mine
        ? n.v.definedAt
        : file && kids[sites.findIndex((s) => s && s.file === file)].v.calledAt;
      const code = site && codeOf(site);
      let out = null;
      if (code) {
        const body = mine ? { from: code.from, to: code.to } : null;
        const steps = kids.map((k, j) => {
          const s = sites[j];
          if (!s || s.file !== file) return { k, no: j + 1, line: null };
          const c = extentOf(k, file);
          // its whole statement, unless that holds the body, or another step's call
          const wide =
            !c ||
            (body && c.from <= body.from && c.to >= body.to) ||
            sites.some(
              (o, i) =>
                i !== j &&
                o &&
                o.file === file &&
                o.line !== s.line &&
                o.line >= c.from &&
                o.line <= c.to
            );
          return {
            k,
            no: j + 1,
            line: s.line,
            from: wide ? s.line : c.from,
            to: wide ? s.line : c.to,
          };
        });
        out = { site, code, body, steps };
      }
      flowSourceMemo.set(n.id, out);
      return out;
    }
    /**
     * Steps still running when a later one starts, by the stop they ended after: the index of the
     * last sibling that started before them being over → those steps, with their numbers.
     */
    function flowEnds(kids) {
      const ends = new Map();
      kids.forEach((k, i) => {
        let last = -1;
        for (let j = i + 1; j < kids.length; j++) if (kids[j].start < k.end - 1) last = j;
        if (last >= 0) (ends.get(last) || ends.set(last, []).get(last)).push({ k, no: i + 1 });
      });
      for (const list of ends.values()) list.sort((a, b) => a.k.end - b.k.end);
      return ends;
    }
    /**
     * Where a parent's code comes back to a step it started, by line. Waits on an event, cancels
     * and ref calls are recorded with their call site. A `.result` or `.ref` read is not, so those
     * are found in the source, on the variable the step was assigned to.
     */
    function flowUses(n) {
      const d = flowSource(n);
      const steps = d.steps;
      const uses = new Map();
      const add = (line, to, html) => {
        const own = steps.find((x) => x.k === to);
        if (!own || own.line === line) return;
        const list = uses.get(line) || uses.set(line, []).get(line);
        if (!list.some((u) => u.to === to)) list.push({ to, html });
      };
      const { file } = siteOf(d.site);
      for (const l of model.links) {
        const site = l.from === n && !isLib(l.site) && siteOf(l.site);
        if (site && site.file === file) add(site.line, l.to, linkTip(l, 1));
      }
      if (!d.body) return uses;
      const raw = d.code.text.split("\n");
      const text = (line) => raw[line - d.code.start] || "";
      const held = new Map(); // variable → the last step assigned to it: a loop reuses the name
      for (const x of steps) {
        const bind = x.line && !x.k.act && (callOf(x.k) || {}).bind;
        // `const v = await step().result` holds the value, not the step
        if (!bind || !/^[\w$]+$/.test(bind)) continue;
        if (/=\s*await\b/.test(text(x.line)) || /\bawait\s*$/.test(text(x.line - 1))) continue;
        held.set(bind, x);
      }
      for (let line = d.body.from; line <= d.body.to; line++) {
        if (/^\s*(\/\/|\/?\*)/.test(text(line))) continue;
        for (const m of text(line).matchAll(/(?<![\w$.])([\w$]+)\.(result|ref)\b/g)) {
          const x = held.get(m[1]);
          if (x && line > x.line)
            add(
              line,
              x.k,
              `<div class="tt">${esc(m[0])}</div><div class="summary">The code reads the ${m[2]} of <b>${esc(displayName(x.k))}</b> here</div>`
            );
        }
      }
      return uses;
    }
    /**
     * The calls made inside a step's own lines (an intent's body, say), by line: every step under
     * it that was launched from there, numbered by the way down to it — `1.2` is step 1's second.
     */
    function innerCalls(x, file) {
      const calls = new Map();
      (function walk(n, no) {
        stepsOf(n).forEach((k, i) => {
          const label = `${no}.${i + 1}`;
          for (const s of k.act ? k.act.sites : [k.v.calledAt]) {
            const site = isLib(s) ? null : siteOf(s);
            if (site && site.file === file && site.line >= x.from && site.line <= x.to)
              (calls.get(site.line) || calls.set(site.line, []).get(site.line)).push({ k, label });
          }
          walk(k, label);
        });
      })(x.k, x.no);
      return calls;
    }
    /**
     * A parent's code cut at its calls: for each step, the lines since the last call, then the call.
     * A line that already ran (a loop), or sits elsewhere in the file, is repeated on its own.
     * `tidy` leaves long runs folded even where the reader opened them.
     */
    function cutCode(n, tidy) {
      const d = flowSource(n);
      const html = highlight(d.code.text);
      const raw = d.code.text.split("\n");
      const start = d.code.start;
      const lines = d.steps.filter((x) => x.line).map((x) => x.line);
      const from = d.body ? d.body.from : Math.max(start, Math.min(...lines) - 2);
      const to = Math.min(start + raw.length - 1, d.body ? d.body.to : Math.max(...lines));
      let ind = 99;
      for (let l = from; l <= to; l++) {
        const t = raw[l - start];
        if (t && t.trim()) ind = Math.min(ind, t.length - t.trimStart().length);
      }
      const blank = (l) => !(raw[l - start] || "").trim();
      const uses = flowUses(n);
      const { file } = siteOf(d.site);
      let inner = new Map(); // of the step whose lines are being cut
      const row = (l, call) => ({
        ln: l,
        html: html[l - start] || " ",
        len: (raw[l - start] || "").length - ind,
        call,
        uses: uses.get(l),
        inner: inner.get(l),
      });
      // a long run of lines shows its first and last few until it is unfolded: an intent's
      // inline body would otherwise bury the steps around it
      const span = (a, b, key, head, tail, call) => {
        while (a <= b && blank(a)) a++;
        while (b >= a && blank(b)) b--;
        const out = [];
        const fold = b - a + 1 > head + tail + 2 && (tidy || !flowWide.has(key));
        // a line that comes back to a step, or starts one further in, stays in sight
        const hides = (l) =>
          fold && l >= a + head && l <= b - tail && !uses.has(l) && !inner.has(l);
        for (let l = a; l <= b; l++) {
          if (!hides(l)) {
            out.push(row(l, call));
            continue;
          }
          const gap = { gap: 1, key };
          while (hides(l + 1)) {
            gap.gap++;
            l++;
          }
          out.push(gap.gap > 1 ? gap : row(l, call));
        }
        return out;
      };
      const cuts = new Map();
      let seen = from - 1;
      let prev = null; // the step just before, if its line is on show
      for (const x of d.steps) {
        if (!x.line || x.line < start || x.line > start + raw.length - 1) {
          prev = null;
          continue;
        }
        // a part chained onto the call before it, as in `start().once("done")`, is that same
        // line: no rows of its own, the host's row reaches its stop as well
        if (x.k.act && prev && prev.line === x.line && prev.no === x.no - 1) {
          const host = cuts.get(prev.k.id);
          const id = host.chain || prev.k.id;
          const at = cuts.get(id);
          cuts.set(x.k.id, { rows: [at.rows[at.at]], at: 0, chain: id });
          prev = x;
          continue;
        }
        prev = x;
        const a = Math.min(x.from, x.line);
        const b = Math.min(Math.max(x.to, x.line), start + raw.length - 1);
        const again = x.line <= seen || x.line > to;
        inner = new Map();
        const pre = again ? [] : span(seen + 1, a - 1, `${n.id}:${x.no}`, 2, 4);
        inner = innerCalls(x, file);
        // a loop's later rounds repeat the call, and the calls it made this time
        const more = [...inner.keys()].filter(
          (l) => l !== x.line && l >= start && l < start + raw.length
        );
        const call = again
          ? [x.line, ...more.sort((p, q) => p - q)].map((l) => ({
              ...row(l, true),
              uses: undefined,
            }))
          : span(Math.max(a, seen + 1), b, `${n.id}:${x.no}c`, 2, 1, true);
        inner = new Map();
        cuts.set(x.k.id, { rows: [...pre, ...call], at: pre.length, again });
        if (!again) seen = b;
      }
      return { cuts, tail: seen < to ? span(seen + 1, to, `${n.id}:end`, 3, 1) : [], ind };
    }

    /**
     * Snapshots, artifacts and assertions, by the line they are drawn on: the action's own line, or
     * for an action with no steps, its parent's, after its stop. A mark shows only while that line
     * is open: a folded step keeps its marks until it is unfolded.
     */
    function flowMarks() {
      const open = (x) => {
        for (let y = x; y; y = y.parent) if (flowShut.has(y.id)) return false;
        return stepsOf(x).length > 0;
      };
      const owner = (m) => {
        const line = stepsOf(m).length ? m : m.parent;
        return line && open(line) ? line : null;
      };
      const list = [
        ...model.gallery
          .filter((g) => g.node && g.t != null)
          .map((g) => ({
            kind: g.type === "snapshot" ? "snapshot" : "artifact",
            t: g.t,
            node: g.node,
            g,
          })),
        ...model.asserts
          .filter((a) => a.node)
          .map((a) => ({ kind: a.kind, t: a.t, node: a.node, a })),
      ].sort((a, b) => a.t - b.t);
      const by = new Map();
      for (const m of list) {
        const o = owner(m.node);
        if (o) (by.get(o.id) || by.set(o.id, []).get(o.id)).push(m);
      }
      return by;
    }
    /** A mark's words: the one thing it stands for, or how many. */
    function markText(m) {
      const n = m.list.length;
      const one = m.list[0];
      if (m.kind === "snapshot") return n > 1 ? `${n} snapshots` : one.g.name;
      if (m.kind === "artifact") return n > 1 ? `${n} artifacts` : one.g.name;
      if (n > 1) return `${n} assertions ${m.kind === "pass" ? "passed" : "failed"}`;
      return one.a.label;
    }
    function markTip(m) {
      const rows = m.list
        .slice(0, 12)
        .map(
          (x) =>
            `<div class="small"><span class="muted">${fmtRel(x.t)}</span> ${esc(truncate(x.g ? x.g.name : x.a.label, 90))} <span class="muted">· ${esc(displayName(x.node))}</span></div>`
        )
        .join("");
      const more = m.list.length > 12 ? `<div class="ts">+${m.list.length - 12} more</div>` : "";
      return `<div class="tt">${esc(MARK[m.kind].label)}${m.list.length > 1 ? `s · ${m.list.length}` : ""}</div>${rows}${more}`;
    }
    function openMark(m) {
      const one = m.list[0];
      if (m.list.length === 1 && one.g) return openGallery(one.g);
      select(one.node.id);
      state.lowerTab = one.g ? "snapshots" : "asserts";
      state.lowerShut[lowerKind()] = false;
      renderLower();
    }

    function renderFlow() {
      const { CW, GY, RAIL, HEAD, AY } = FLOW;
      el.flow.innerHTML = `<div class="flow-canvas"><svg></svg><div class="flow-heads"></div>
        <button class="flow-edge left" aria-label="Show the steps to the left" title="Steps to the left" hidden>${svgIcon("chevron")}</button>
        <button class="flow-edge right" aria-label="Show the steps to the right" title="Steps to the right" hidden>${svgIcon("chevron")}</button></div>`;
      for (const side of ["left", "right"])
        el.flow
          .querySelector(`.flow-edge.${side}`)
          .addEventListener("click", () => flowAside(side));
      if (!flowCodeInit) {
        flowCodeInit = true;
        if (stepsOf(model.root).length && flowSource(model.root)) flowCode.add(model.root.id);
        // every step starts folded: the run's own line is what opens first
        for (const n of model.byId.values()) if (n.depth && stepsOf(n).length) flowShut.add(n.id);
      }
      const svg = d3.select(el.flow).select(".flow-canvas > svg");
      flowG = svg.append("g");
      const pos = new Map();
      const lanes = [];
      const codes = [];
      const marksBy = flowMarks();
      const bodyH = (n) => flowCardBox(n).h;
      const cardH = bodyH;
      const GX = HEAD + RAIL;
      const read = state.flowMode === "read";
      const texts = [];

      // Both views are laid out here, each with the room the other needs as well: a stop stands
      // where its card, its code and its text all fit, so switching between them moves nothing.
      const lay = (n, x, y) => {
        const h = cardH(n);
        pos.set(n.id, { x, y, h });
        // the run's own line is there without steps too: it leads to how it ended
        if ((n.depth && !stepsOf(n).length) || flowShut.has(n.id)) return y + h;
        const code = flowCode.has(n.id) && flowSource(n) ? cutCode(n, read) : null;
        const colW = Math.max(code ? codeWidth(code) : CW, n.depth ? 0 : FLOW.INTRO);
        const cx = x + colW + GX;
        const sayW = Math.min(colW, FLOW.SAY);
        const lane = {
          parent: n,
          x: cx - RAIL,
          cardX: cx,
          colX: x,
          colW,
          y0: y + AY,
          stops: [],
          marks: [],
          code,
        };
        const own = marksBy.get(n.id) || [];
        let mi = 0;
        // what happened before `t` and is not on the line yet: each assertion with its own words,
        // snapshots and artifacts one mark per run of them
        const markUntil = (t, top) => {
          let y0 = top;
          while (mi < own.length && own[mi].t < t) {
            const m = { kind: own[mi].kind, list: [own[mi++]] };
            const runs = m.kind === "snapshot" || m.kind === "artifact";
            while (runs && mi < own.length && own[mi].t < t && own[mi].kind === m.kind)
              m.list.push(own[mi++]);
            m.y = y0 + FLOW.MH / 2;
            lane.marks.push(m);
            y0 += FLOW.MH;
          }
          return y0 === top ? top : y0 + 14;
        };
        let cy = y;
        const top0 = y + h + 8 + (code ? FLOW.FILE : 14);
        let said = top0; // where the text has got to
        if (!n.depth) {
          const t = flowIntro(sayW - 20);
          texts.push({ ...t, n, x, y: y + h + 14, w: sayW });
          said = y + h + 14 + t.h + 22;
        }
        lane.ends = flowEnds(stepsOf(n));
        // "N ended" sits under its stop: what comes next on the line starts below it, and a
        // step's start time, over its number, clears it too
        const clearEnd = (gap) => {
          const s = lane.stops[lane.stops.length - 1];
          if (s && lane.ends.has(lane.stops.length - 1)) cy = Math.max(cy, s.y + 54 + gap);
        };
        let written = top0; // where the code has got to
        const hosts = new Map(); // a step → its block of code, for the parts chained onto it
        const kids = stepsOf(n);
        kids.forEach((k, i) => {
          const c = code && code.cuts.get(k.id);
          const t = flowTextBlock(k, sayW - 20);
          if (!i) cy = top0; // the code and the text start under the card, and the steps with them
          clearEnd(own[mi] && own[mi].t < k.start ? 0 : 32 - AY);
          if (mi < own.length && own[mi].t < k.start)
            cy = markUntil(k.start, i ? cy : Math.max(cy, lane.y0 + 14 - FLOW.MH / 2));
          if (t.h) cy = Math.max(cy, said + FLOW.SAY_UP - AY);
          if (c && c.chain) {
            const host = hosts.get(c.chain);
            if (host) host.chained.push(k);
          } else if (c) {
            cy = Math.max(cy, written + (c.at + 0.5) * FLOW.LH + 6 - AY);
            const top = cy + AY - (c.at + 0.5) * FLOW.LH;
            const block = { lane, k, rows: c.rows, at: c.at, again: c.again, y: top, chained: [] };
            codes.push(block);
            hosts.set(k.id, block);
            written = top + c.rows.length * FLOW.LH + 8;
          }
          if (t.h) {
            // its first line level with the stop
            texts.push({ ...t, n: k, lane, x, y: cy + AY - FLOW.SAY_UP, w: sayW });
            said = cy + AY - FLOW.SAY_UP + t.h + 14;
          }
          const bottom = lay(k, cx, cy);
          lane.stops.push({
            k,
            no: i + 1,
            y: cy + AY,
            top: cy,
            bottom,
            codeTop: !read && c && !c.chain ? cy + AY - (c.at + 0.5) * FLOW.LH : cy,
          });
          cy = bottom + GY;
        });
        lane.bottom = cy - GY;
        clearEnd(GY);
        lane.bottom = Math.max(lane.bottom, cy - GY);
        if (!kids.length) lane.bottom = Math.max(top0, said) - GY;
        if (mi < own.length) lane.bottom = markUntil(Infinity, Math.max(cy, lane.bottom)) - 14;
        if (!n.depth) {
          const top = lane.bottom + GY;
          lane.result = { ...flowResult(), top, y: top + AY };
          lane.bottom = top + lane.result.h;
        }
        if (code && code.tail.length) {
          codes.push({ lane, rows: code.tail, y: written });
          lane.bottom = Math.max(lane.bottom, written + code.tail.length * FLOW.LH);
        } else if (code) lane.bottom = Math.max(lane.bottom, written - 8);
        lane.bottom = Math.max(lane.bottom, said - 14);
        lanes.push(lane);
        return Math.max(y + h, lane.bottom);
      };
      const total = lay(model.root, 0, 0);
      let maxX = CW;
      for (const p of pos.values()) maxX = Math.max(maxX, p.x + CW);
      flowView = {
        svg,
        pos,
        bounds: { x0: -20, y0: -18, x1: maxX + 30, y1: total + 30 },
        canvas: el.flow.querySelector(".flow-canvas"),
        heads: new Map(),
      };
      const wireLayer = flowG.append("g");
      const railLayer = flowG.append("g");
      if (read) drawFlowTexts(railLayer, texts);
      else {
        drawFlowCode(railLayer, codes);
        drawFlowUses(railLayer, codes);
      }
      for (const lane of lanes) drawFlowLine(railLayer, lane);
      drawFlowResult(railLayer, lanes[0]);
      drawFlowCards([...pos.keys()].map(flowNode), cardH, bodyH);
      flowView.wires = wireLayer;
      drawFlowWires(null);

      const headsEl = el.flow.querySelector(".flow-heads");
      for (const lane of lanes) {
        const head = document.createElement("div");
        head.className = "flow-head";
        head.hidden = true;
        headsEl.append(head);
        flowView.heads.set(lane, { head, key: "" });
      }

      svg.call(flowZoom).on("dblclick.zoom", null);
      // the wheel scrolls; Ctrl + wheel zooms, as on the timeline
      flowView.canvas.addEventListener(
        "wheel",
        (e) => {
          if (e.ctrlKey || e.metaKey) return;
          e.preventDefault();
          hideTip();
          svg.interrupt();
          const t = d3.zoomTransform(svg.node());
          const u = e.deltaMode === 1 ? 30 : 1;
          const dx = (e.shiftKey ? e.deltaY || e.deltaX : e.deltaX) * u;
          const dy = (e.shiftKey ? 0 : e.deltaY) * u;
          moveFlow(clampFlow(t.x - dx, t.y - dy, t.k));
        },
        { passive: false }
      );
      if (flowT) moveFlow(clampFlow(flowT.x, flowT.y, flowT.k));
      else fitFlow(true, "start");
      if (state.errHl) applyHl();
    }

    /** One parent's line: its stops in order, and where the steps that ran alongside ended. */
    function drawFlowLine(layer, lane) {
      const { CW } = FLOW;
      const p = flowView.pos.get(lane.parent.id);
      const depth = lane.parent.depth;
      const w = flowLineWidth(depth);
      const g = layer.append("g").attr("class", "flow-lane");
      const laneHue = depth ? hueOf(lane.parent) : css("--part");
      const broke = lane.parent.status === "failed";
      const line = (d, color, width, cls) =>
        g
          .append("path")
          .attr("class", `flow-rail ${cls || ""}`)
          .attr("d", d)
          .attr("stroke", color)
          .attr("stroke-width", width);
      const first = lane.stops[0] || lane.result;
      line(
        first.y - lane.y0 < 1
          ? `M${p.x + CW},${lane.y0}H${lane.x}`
          : `M${p.x + CW},${lane.y0}H${lane.x - 14}Q${lane.x},${lane.y0} ${lane.x},${lane.y0 + 14}V${first.y}`,
        laneHue,
        w
      );
      lane.stops.forEach((s, i) => {
        const next = lane.stops[i + 1] || lane.result;
        const c = stopColor(s.k);
        const seg = s.k.status === "failed" && broke ? css("--fail") : depth ? laneHue : hueOf(s.k);
        if (next) {
          line(`M${lane.x},${s.y}V${next.y}`, seg, w);
          let d = "";
          for (let y = s.y + (lane.ends.has(i) ? 70 : 36); y < next.y - 22; y += 34)
            d += `M${lane.x - 5},${y - 3}l5,5l5,-5`;
          g.append("path").attr("class", "flow-chev").attr("d", d);
        } else if (lane.ends.has(i)) line(`M${lane.x},${s.y}V${s.y + 44}`, seg, w);
        line(`M${lane.x},${s.y}H${lane.cardX - 9}`, c, w);
        const a = w * 0.5 + 5;
        g.append("path")
          .attr("fill", c)
          .attr(
            "d",
            `M${lane.cardX - 12},${s.y - a}L${lane.cardX - 1},${s.y}L${lane.cardX - 12},${s.y + a}z`
          );
      });
      for (const [i, list] of lane.ends) drawFlowEnd(g, lane, lane.stops[i].y + 44, list);
      // marks past the last stop: the line goes on down to them
      const lastY = (lane.result || lane.stops[lane.stops.length - 1]).y;
      const tailY = Math.max(lastY, ...lane.marks.map((m) => m.y));
      if (tailY > lastY) line(`M${lane.x},${lastY}V${tailY}`, laneHue, Math.max(2, w - 3), "tail");
      const mark = g
        .selectAll("g.flow-mark")
        .data(lane.marks)
        .join("g")
        .attr("class", (m) => `flow-mark ${m.kind}`)
        .attr("transform", (m) => `translate(${lane.x},${m.y})`)
        .style("--hue", (m) => `var(${MARK[m.kind].color})`)
        .on("click", (ev, m) => {
          ev.stopPropagation();
          hideTip();
          openMark(m);
        })
        .on("mouseenter", (ev, m) => showTip(ev, markTip(m), true))
        .on("mousemove", (ev) => moveTip(ev))
        .on("mouseleave", hideTip);
      mark
        .append("rect")
        .attr("class", "pad")
        .attr("x", -10)
        .attr("y", -10)
        .attr("height", 20)
        .attr("width", 320);
      mark.append("circle").attr("r", 6);
      mark
        .append("path")
        .attr("d", (m) => ICON[MARK[m.kind].icon])
        .attr("transform", "translate(-3.6,-3.6) scale(.3)");
      mark
        .append("text")
        .attr("x", 12)
        .attr("y", 3.5)
        .text((m) => truncate(markText(m), m.list[0].a ? 58 : 40));
      const stop = g
        .selectAll("g.flow-stop")
        .data(lane.stops)
        .join("g")
        .attr("class", "flow-stop")
        .attr("transform", (s) => `translate(${lane.x},${s.y})`)
        .on("click", (ev, s) => flowTo(s.k))
        .on("mouseenter", (ev, s) =>
          showTip(
            ev,
            `Step ${s.no} of ${lane.stops.length} in ${esc(flowCardText(lane.parent).title)}`
          )
        )
        .on("mousemove", (ev) => moveTip(ev))
        .on("mouseleave", hideTip);
      stop
        .append("circle")
        .attr("r", depth ? 11 : 14)
        .attr("fill", (s) => stopColor(s.k));
      stop
        .append("text")
        .attr("text-anchor", "middle")
        .attr("y", 4)
        .attr("fill", (s) => inkOn(stopColor(s.k)))
        .text((s) => s.no);
      // when it started, over its number
      stop
        .append("text")
        .attr("class", "flow-at")
        .attr("text-anchor", "middle")
        .attr("y", depth ? -16 : -19)
        .text((s) => `+${fmtTick(s.k.start)}`);
    }

    /** "4 ended", on the line: steps that had kept running since further up it were over here. */
    function drawFlowEnd(layer, lane, y, list) {
      const statuses = new Set(list.map((e) => e.k.status));
      const word =
        statuses.size > 1
          ? "ended"
          : { failed: "failed", cancelled: "cancelled" }[list[0].k.status] || "ended";
      const bad = list.find((e) => e.k.status === "failed");
      const nos =
        list
          .slice(0, 3)
          .map((e) => e.no)
          .join(", ") + (list.length > 3 ? ` +${list.length - 3}` : "");
      const mark = (on) => list.forEach((e) => markFlowStep(e.k, on));
      const g = layer
        .append("g")
        .attr("class", "flow-end")
        .style("--hue", stopColor((bad || list[0]).k))
        .on("mouseenter", (ev) => {
          mark(true);
          showTip(
            ev,
            list
              .map(
                (e) =>
                  `<div>Step ${e.no}, <b>${esc(flowCardText(e.k).title)}</b>, ran alongside until here · ${fmtDur(e.k.duration)}</div>`
              )
              .join(""),
            true
          );
        })
        .on("mousemove", (ev) => moveTip(ev))
        .on("mouseleave", () => {
          mark(false);
          hideTip();
        })
        .on("click", () => flowTo(list[0].k));
      const rect = g.append("rect").attr("y", -10).attr("height", 20).attr("rx", 10);
      const text = g.append("text").attr("x", 9).attr("y", 4);
      text.append("tspan").attr("class", "no").text(nos);
      text.append("tspan").attr("dx", 4).text(word);
      const w = (text.node().getComputedTextLength() || 60) + 18;
      rect.attr("width", w);
      // centred on the line, but never over the cards at its right
      g.attr("transform", `translate(${lane.x - Math.max(w / 2, w - 38)},${y})`);
    }

    /**
     * From each act to the action it was on. One faint wire per pair, and none where open code
     * already draws the way back; the one under the pointer stands out.
     */
    function drawFlowWires(hot) {
      const { CW } = FLOW;
      const seen = new Set();
      const list = [];
      for (const [id, from] of flowView.pos) {
        const n = model.acts.get(id);
        const to = n && n.act.to && flowView.pos.get(n.act.to.id);
        if (!to) continue;
        const pair = `${n.parent.id} ${n.act.to.id}`;
        const quiet = seen.has(pair) || (flowCode.has(n.parent.id) && n.act.to.parent === n.parent);
        if (n === hot || !quiet) list.push({ n, from, to });
        seen.add(pair);
      }
      flowView.wires
        .selectAll("path")
        .data(list)
        .join("path")
        .attr("class", (w) => `fwire ${w.n.act.op}${w.n === hot ? " hot" : ""}`)
        .attr("d", (w, i) => {
          const x = w.from.x + CW;
          const tx = w.to.x + CW;
          const gx = Math.max(tx, x) + 12 + (i % 6) * 6;
          return `M${x},${w.from.y + w.from.h / 2}H${gx}V${w.to.y + w.to.h / 2}H${tx}`;
        })
        .attr("stroke", (w) => colorOf(w.n.act.op === "cancel" ? w.n : w.n.act.to));
    }

    /**
     * How a card is marked: as its step ended, but failed when a check in it did, even one that
     * let the step go on. The run's own has the run's verdict.
     */
    function flowLook(n) {
      if (n.act) return n.status;
      const { status } = n.depth ? words.outcome(n) : words.run();
      return status === "failed" ? status : lookOf(n);
    }
    function drawFlowCards(nodes, cardH, bodyH) {
      const { CW, AY } = FLOW;
      const { pos, svg } = flowView;
      const card = flowG
        .append("g")
        .selectAll("g.flow-card")
        .data(nodes, (n) => n.id)
        .join("g")
        .attr(
          "class",
          (n) =>
            `flow-card d${Math.min(n.depth, 2)} ${n.act ? "act" : ""} ${lookOf(n)} ${n.id === state.selected || n.id === state.act ? "selected" : ""}`
        )
        .attr("transform", (n) => `translate(${pos.get(n.id).x},${pos.get(n.id).y})`)
        .style("--hue", (n) => stopColor(n))
        .on("click", (ev, n) => {
          selectStep(n);
          if (narrow.matches) showFlowCard(n);
        })
        .on("mouseenter", (ev, n) => {
          markFlowStep(n, true);
          if (n.act && n.act.to) {
            markFlowStep(n.act.to, true);
            drawFlowWires(n);
          }
          showTip(ev, nodeTip(n), true, 350);
        })
        .on("mousemove", (ev) => moveTip(ev))
        .on("mouseleave", (ev, n) => {
          markFlowStep(n, false);
          if (n.act && n.act.to) {
            markFlowStep(n.act.to, false);
            drawFlowWires(null);
          }
          hideTip();
        });
      card
        .append("rect")
        .attr("class", "base")
        .attr("width", CW)
        .attr("height", cardH)
        .attr("rx", 11);
      card
        .append("rect")
        .attr("class", "box")
        .attr("width", CW)
        .attr("height", cardH)
        .attr("rx", 11);
      card
        .append("rect")
        .attr("class", "tile")
        .attr("x", 11)
        .attr("y", 11)
        .attr("width", 28)
        .attr("height", 28)
        .attr("rx", 8);
      card
        .append("g")
        .attr("class", "flow-icon")
        .attr("transform", "translate(17,17) scale(0.67)")
        .attr("color", (n) => (n.depth <= 1 && !n.act ? inkOn(stopColor(n)) : stopColor(n)))
        .html(
          (n) =>
            `<path d="${ICON[iconOf(n)]}" fill="none" stroke="currentColor" stroke-width="2.3" stroke-linecap="round" stroke-linejoin="round"/>`
        );
      card.each(function (n) {
        const g = d3.select(this);
        const say = (cls, x, y, text) =>
          g.append("text").attr("class", cls).attr("x", x).attr("y", y).text(text);
        const read = state.flowMode === "read";
        const box = flowCardBox(n);
        if (n.act) {
          // an act is one line: what it called, waited on or emitted; the rest is in its tooltip
          const dur = n.act.op === "ref" || n.act.op === "once" ? fmtDur(n.duration) : "";
          say("flow-title", 49, 29, flowActTitle(n));
          if (dur) say("flow-dur", CW - 13, 29, dur).attr("text-anchor", "end");
          if (n.status === "ok") return;
        } else {
          box.lines.forEach((l, i) => say("flow-title", 49, 23 + i * 16, l));
          if (box.sub) say("flow-call", 49, box.subY, truncate(box.sub, 35));
          const foot = read
            ? words.foot(n)
            : `${nodeKind(n)}${n.idle ? ` · ${statusText(n)}` : ""}`;
          say("flow-meta", 49, box.foot, foot);
          say("flow-dur", CW - 13, box.foot, fmtDur(n.duration)).attr("text-anchor", "end");
        }
        const look = flowLook(n);
        const st = css(statusVar(look));
        // ok is a small dot; only a step that went wrong gets the full badge
        if (n.status === "ok" && look !== "failed") {
          g.append("circle")
            .attr("cx", CW - 17)
            .attr("cy", 19)
            .attr("r", 4)
            .attr("fill", st);
          return addTags();
        }
        const badge = g.append("g").attr("transform", `translate(${CW - 19},${n.act ? 23 : 19})`);
        badge.append("circle").attr("r", 8).attr("fill", st);
        const ic = { ok: "check", failed: "x", cancelled: "stop" }[look] || "play";
        badge
          .append("path")
          .attr("d", ICON[ic])
          .attr("transform", "translate(-5.4,-5.4) scale(.45)")
          .attr("fill", "none")
          .attr("stroke", inkOn(st))
          .attr("stroke-width", 3.6)
          .attr("stroke-linecap", "round")
          .attr("stroke-linejoin", "round");
        addTags();
        function addTags() {
          const tags = (!n.act && n.v.tags) || [];
          if (tags.length) {
            const r = g.append("g").attr("transform", `translate(49,${box.tagsY})`);
            let x = 0;
            for (let i = 0; i < tags.length; i++) {
              const c = svgChip(r, x, truncate(tags[i], 22));
              if (i > 0 && x + c.w > CW - 49 - 13 - 30) {
                c.g.remove();
                svgChip(r, x, `+${tags.length - i}`).g.classed("more", true);
                break;
              }
              x += c.w + 4;
            }
          }
        }
      });
      // <> : a parent hasCode its code beside its line; a leaf opens the source popover as before
      const hasCode = (n) => stepsOf(n).length > 0 && !!flowSource(n);
      const cb = card
        .filter((n) => state.flowMode === "code" && !n.act && (hasCode(n) || hasPopup(n)))
        .append("g")
        .attr("class", (n) => `flow-code code-btn ${flowCode.has(n.id) ? "on" : ""}`)
        .attr("transform", `translate(${CW - 60},10)`)
        .on("click", (ev, n) => {
          ev.stopPropagation();
          hideTip();
          if (hasCode(n)) toggleFlowCode(n);
          else toggleCode(n, ev);
        })
        .on("mouseenter", (ev, n) => {
          ev.stopPropagation();
          showTip(
            ev,
            hasCode(n)
              ? flowCode.has(n.id)
                ? "Hide its code"
                : "Show its code beside its steps"
              : popupTip(n)
          );
        });
      cb.append("rect").attr("width", 26).attr("height", 18).attr("rx", 5);
      cb.append("path").attr("d", ICON.code).attr("transform", "translate(6.4,2.4) scale(.55)");

      // fold a parent's steps away, or bring them back
      const fold = flowG
        .append("g")
        .selectAll("g.flow-fold")
        .data(nodes.filter((n) => stepsOf(n).length))
        .join("g")
        .attr("class", "flow-fold")
        .attr("transform", (n) => `translate(${pos.get(n.id).x + CW + 16},${pos.get(n.id).y + AY})`)
        .on("click", (ev, n) => {
          ev.stopPropagation();
          hideTip();
          flowInPlace(n, () => {
            if (!flowShut.delete(n.id)) flowShut.add(n.id);
          });
        })
        .on("mouseenter", (ev, n) =>
          showTip(
            ev,
            `${flowShut.has(n.id) ? "Show" : "Fold"} its ${stepsOf(n).length} step${stepsOf(n).length === 1 ? "" : "s"}`
          )
        )
        .on("mouseleave", hideTip);
      fold.each(function (n) {
        const shut = flowShut.has(n.id);
        const g = d3.select(this);
        g.append("rect")
          .attr("x", -9)
          .attr("y", -9)
          .attr("width", shut ? 30 : 18)
          .attr("height", 18)
          .attr("rx", 9);
        g.append("text")
          .attr("x", shut ? 6 : 0)
          .attr("y", 4)
          .attr("text-anchor", "middle")
          .text(shut ? `+${stepsOf(n).length}` : "–");
      });
    }

    /** The steps a line inside another step's code started, as buttons that go to their cards. */
    function innerHtml(list) {
      if (!list) return "";
      const more = list.length > 2 ? `<em>+${list.length - 2}</em>` : "";
      return (
        list
          .slice(0, 2)
          .map(
            (e) =>
              `<button class="flow-in" style="--hue:${stopColor(e.k)}" data-go="${esc(e.k.id)}" aria-label="Go to step ${e.label}">${svgIcon(iconOf(e.k))}${e.label}</button>`
          )
          .join("") + more
      );
    }
    /** A code row's plain text, for the one that does not fit. */
    function rowText(r) {
      const d = document.createElement("div");
      d.innerHTML = r.html;
      return d.textContent.trim();
    }
    /** The file an open parent's code is from, above it: opens the whole of it. */
    function drawFlowFile(layer, lane, y) {
      const { site } = flowSource(lane.parent);
      layer
        .append("foreignObject")
        .attr("x", lane.colX)
        .attr("y", y - FLOW.FILE - 3)
        .attr("width", lane.colW)
        .attr("height", FLOW.FILE)
        .append("xhtml:div")
        .html(
          `<button class="flow-file code-btn" title="Open the whole file">${svgIcon("file")}<span>${esc(relOf(site))}</span><b>Open file</b></button>`
        )
        .select("button")
        .on("click", (ev) => {
          ev.stopPropagation();
          openFile(lane.parent, site, ev);
        });
    }
    /**
     * The run's text, in place of its code: each step's level with its stop. It lights up with its
     * card, as a call does, and a click on it selects the step; a path in it opens on the map.
     */
    function drawFlowTexts(layer, texts) {
      for (const t of texts) {
        const hue = t.n.depth ? stopColor(t.n) : css("--accent");
        const g = layer.append("g").attr("class", "flow-say");
        if (t.lane)
          g.append("path")
            .attr("class", "flow-join")
            .attr("data-step", t.n.id)
            .attr("d", `M${t.x + t.w},${t.y + FLOW.SAY_UP}H${t.lane.x}`)
            .attr("stroke", hue);
        g.append("foreignObject")
          .attr("x", t.x)
          .attr("y", t.y - 4)
          .attr("width", t.w)
          .attr("height", t.h + 8)
          .append("xhtml:div")
          .attr("class", `flow-text${t.n.depth ? "" : " intro"}`)
          .attr("data-step", t.n.id)
          .style("--hue", hue)
          .html(t.rows.map(flowRowHtml).join(""))
          .on("click", (ev) => {
            if (followRow(ev) || ev.target.closest("a") || !t.n.depth) return;
            selectStep(t.n);
          })
          .on("mouseenter", () => markFlowStep(t.n, true))
          .on("mouseleave", () => markFlowStep(t.n, false));
      }
    }
    /** The end of the run's line, in both views: a stop of its own, and the card saying how it went. */
    function drawFlowResult(layer, lane) {
      const r = lane && lane.result;
      if (!r) return;
      const hue = css({ ok: "--ok", failed: "--fail", cancelled: "--cancel" }[r.status]);
      const g = layer.append("g").attr("class", "flow-result").style("--hue", hue);
      g.append("path")
        .attr("class", "flow-rail")
        .attr("d", `M${lane.x},${r.y}H${lane.cardX - 9}`)
        .attr("stroke", hue)
        .attr("stroke-width", 6);
      g.append("circle").attr("cx", lane.x).attr("cy", r.y).attr("r", 14).attr("fill", hue);
      g.append("text")
        .attr("x", lane.x)
        .attr("y", r.y + 5)
        .attr("text-anchor", "middle")
        .attr("fill", inkOn(hue))
        .text(MARKS[r.status]);
      g.append("foreignObject")
        .attr("x", lane.cardX)
        .attr("y", r.top)
        .attr("width", FLOW.CW)
        .attr("height", r.h)
        .append("xhtml:div")
        .attr("class", "flow-ended")
        .html(r.rows.map(flowRowHtml).join(""))
        .on("click", followRow);
    }
    /** Go where a row of text leads: a path on the map, a step of the flow, another tab. */
    function followRow(ev) {
      const at = ev.target.closest("[data-path], [data-to], [data-tab-to]");
      if (!at) return false;
      if (at.dataset.path) showPathOnMap(at.dataset.path);
      else if (at.dataset.to) flowTo(flowNode(at.dataset.to));
      else setView(at.dataset.tabTo);
      return true;
    }
    /** The step being read: the first on screen, or the last one passed when its text fills it. */
    function flowHeld() {
      const t = d3.zoomTransform(flowView.svg.node());
      let [passed, first] = [
        { id: model.root.id, y: -Infinity },
        { id: null, y: flowView.canvas.clientHeight * 0.8 },
      ];
      for (const [id, p] of flowView.pos) {
        const y = p.y * t.k + t.y;
        if (y < 0 && y > passed.y) passed = { id, y };
        if (y >= 0 && y < first.y) first = { id, y };
      }
      return first.id || passed.id;
    }
    /** One row of that text; a path or a step in it is a button that leads there. */
    function flowRowHtml(r) {
      const cls = `flow-t ${r.cls}${r.status ? ` ${r.status}` : ""}${r.first ? " first" : ""}`;
      const at = `class="${cls}" style="height:${r.h}px"`;
      if (r.path && runMap)
        return `<button ${at} data-path="${esc(r.path)}" title="See this path on the map">${esc(r.text)}</button>`;
      if (r.view && runMap) return `<button ${at} data-tab-to="${r.view}">${esc(r.text)}</button>`;
      if (r.to)
        return `<button ${at} data-to="${esc(r.to)}" title="Go to this step">${esc(r.text)}</button>`;
      const value = r.url
        ? `<a href="${esc(r.url)}" target="_blank" rel="noopener">${esc(r.text)}</a>`
        : esc(r.text);
      return `<div ${at}>${r.key !== undefined ? `<b style="width:${r.keyW}px">${esc(r.key)}</b>` : ""}${value}</div>`;
    }
    /**
     * Show the flow in words (`"read"`) or beside its code (`"code"`). Both are one layout, so it
     * stays exactly where it was, on a phone too. Only code the reader unfolded makes them differ:
     * then one step is held in place instead (`flowHeld`).
     */
    function setFlowMode(mode) {
      if (mode === state.flowMode) return;
      hideTip();
      const where = () => d3.zoomTransform(flowView.svg.node());
      // straight back again: the same step as before, so the view is where it was
      const id = flowSwitched && flowSwitched.at === String(where()) ? flowSwitched.id : flowHeld();
      flowInPlace({ id }, () => (state.flowMode = mode));
      flowSwitched = { id, at: String(where()) };
      markSwitch("flow", mode);
    }

    /** The code of an open parent, under its card: each call level with the stop it starts. */
    function drawFlowCode(layer, codes) {
      const { LH } = FLOW;
      const named = new Set();
      for (const c of codes) {
        const { lane } = c;
        const x = lane.colX;
        const CODE = lane.colW;
        if (!named.has(lane)) {
          named.add(lane);
          drawFlowFile(layer, lane, c.y);
        }
        const hue = c.k && stopColor(c.k);
        const g = layer.append("g").attr("class", "flow-src").datum(c);
        if (c.k) {
          const y = c.y + (c.at + 0.5) * LH;
          g.append("path")
            .attr("class", "flow-join")
            .attr("data-step", c.k.id)
            .attr("d", `M${x + CODE},${y}H${lane.x}`)
            .attr("stroke", hue);
          // the parts chained onto the call: the same line, on down to each one's stop
          for (const k of c.chained || []) {
            const stop = lane.stops.find((s) => s.k === k);
            if (!stop) continue;
            const vx = x + CODE + 48;
            const r = Math.min(8, (stop.y - y) / 2);
            g.append("path")
              .attr("class", "flow-join")
              .attr("data-step", k.id)
              .attr(
                "d",
                `M${vx - r},${y}Q${vx},${y} ${vx},${y + r}V${stop.y - r}Q${vx},${stop.y} ${vx + r},${stop.y}H${lane.x}`
              )
              .attr("stroke", stopColor(k));
          }
        }
        const fo = g
          .append("foreignObject")
          .attr("x", x)
          .attr("y", c.y)
          .attr("width", CODE)
          .attr("height", c.rows.length * LH);
        fo.append("xhtml:div")
          .attr("class", "flow-lines")
          .style("--hue", hue || "var(--line)")
          .html(
            c.rows
              .map((r, i) =>
                r.gap
                  ? `<button class="flow-gap" data-key="${esc(r.key)}"><span class="ln">⋯</span>${r.gap} more lines</button>`
                  : `<div class="flow-l${r.call ? " call" : ""}${r.uses ? " use" : ""}"${r.call ? ` data-step="${esc(c.k.id)}"` : ""}><span class="ln">${r.ln}</span><span class="lc"${r.len * codeChar + 50 > lane.colW ? ` title="${esc(rowText(r))}"` : ""}><span style="margin-left:-${lane.code.ind}ch">${r.html}</span></span>${c.again && i === c.at ? "<em>again</em>" : ""}${innerHtml(r.inner)}</div>`
              )
              .join("")
          )
          .on("click", (ev) => {
            const gap = ev.target.closest(".flow-gap");
            if (gap) return flowInPlace(lane.parent, () => flowWide.add(gap.dataset.key));
            const into = ev.target.closest(".flow-in");
            if (into) return flowTo(flowNode(into.dataset.go));
            if (ev.target.closest(".call")) selectStep(c.k);
          })
          .on("mouseover", (ev) => {
            const into = ev.target.closest(".flow-in");
            for (const r of c.rows) for (const e of r.inner || []) markFlowStep(e.k, false);
            if (c.k) markFlowStep(c.k, !into && !!ev.target.closest(".call"));
            for (const k of c.chained || []) markFlowStep(k, !into && !!ev.target.closest(".call"));
            if (into) {
              const n = flowNode(into.dataset.go);
              markFlowStep(n, true);
              return showTip(ev, nodeTip(n), true);
            }
            const used = ev.target.closest(".use");
            const row = used && c.rows[[...used.parentNode.children].indexOf(used)];
            for (const r of c.rows) for (const u of r.uses || []) markFlowStep(u.to, false);
            if (row) for (const u of row.uses) markFlowStep(u.to, true);
            if (row) showTip(ev, row.uses.map((u) => u.html).join(""), true);
            else hideTip();
          })
          .on("mouseleave", () => {
            if (c.k) markFlowStep(c.k, false);
            for (const k of c.chained || []) markFlowStep(k, false);
            for (const r of c.rows) {
              for (const u of r.uses || []) markFlowStep(u.to, false);
              for (const e of r.inner || []) markFlowStep(e.k, false);
            }
            hideTip();
          });
      }
    }
    /** Thin connectors from the lines of code that come back to a step, to that step's stop. */
    function drawFlowUses(layer, codes) {
      const { LH } = FLOW;
      const tracks = new Map(); // one vertical per step used, shared by every line that uses it
      for (const c of codes) {
        const { lane } = c;
        const x0 = lane.colX + lane.colW;
        c.rows.forEach((r, i) => {
          for (const u of r.uses || []) {
            const stop = lane.stops.find((s) => s.k === u.to);
            const own = tracks.get(lane) || tracks.set(lane, []).get(lane);
            if (!own.includes(u.to)) own.push(u.to);
            const x = x0 + 8 + (own.indexOf(u.to) % 7) * 5;
            const y = c.y + (i + 0.5) * LH;
            const end = stop.y + (y > stop.y ? 7 : -7);
            const turn = Math.min(5, Math.abs(end - y) / 2) * (end > y ? 1 : -1);
            const color = stopColor(u.to);
            layer
              .append("path")
              .attr("class", "flow-use")
              .attr("data-step", u.to.id)
              .attr("stroke", color)
              .attr(
                "d",
                `M${x0},${y}H${x - 5}Q${x},${y} ${x},${y + turn}V${end - turn}Q${x},${end} ${x + 5},${end}H${lane.x - 8}`
              );
            layer
              .append("circle")
              .attr("class", "flow-use-dot")
              .attr("cx", x0)
              .attr("cy", y)
              .attr("r", 3)
              .attr("fill", color);
          }
        });
      }
    }
    /** A step and the call that started it light up together, whichever is under the pointer. */
    function markFlowStep(n, on) {
      el.flow.querySelectorAll("[data-step]").forEach((e) => {
        if (e.dataset.step === n.id) e.classList.toggle("hot", on);
      });
      flowG
        .selectAll("g.flow-card")
        .filter((m) => m === n)
        .classed("hot", on);
    }

    // ── scrolling ──
    const moveFlow = (t) => flowView.svg.interrupt().call(flowZoom.transform, t);
    const glideFlow = (t) =>
      flowView.svg.transition().duration(420).ease(d3.easeCubicOut).call(flowZoom.transform, t);
    /** Keeps the run on screen: never scrolled past its top or bottom, nor off to a side. */
    function clampFlow(x, y, k) {
      const b = flowView.bounds;
      const w = flowView.canvas.clientWidth;
      const hi = FLOW.BAR - b.y0 * k;
      const lo = Math.min(hi, flowView.canvas.clientHeight - b.y1 * k);
      const left = Math.min(w - b.x1 * k, 0) - w * 0.4;
      return d3.zoomIdentity
        .translate(Math.max(left, Math.min(w * 0.6, x)), Math.max(lo, Math.min(hi, y)))
        .scale(k);
    }
    /** Lays the flow out again after `change`, with `n`'s card where it was on screen. */
    function flowInPlace(n, change) {
      const t = d3.zoomTransform(flowView.svg.node());
      const a = flowView.pos.get(n.id);
      change();
      renderFlow();
      const b = flowView.pos.get(n.id);
      moveFlow(clampFlow(t.x + (a.x - b.x) * t.k, t.y + (a.y - b.y) * t.k, t.k));
    }
    function toggleFlowCode(n) {
      flowInPlace(n, () => {
        if (flowCode.delete(n.id)) return;
        flowCode.add(n.id);
        flowShut.delete(n.id);
      });
    }
    /** Scrolls to `n`, unfolding whatever hides it, and selects it. */
    function flowTo(n) {
      let shut = false;
      for (let m = n.parent; m; m = m.parent) shut = flowShut.delete(m.id) || shut;
      if (shut) renderFlow();
      selectStep(n);
      showFlowCard(n);
    }
    /** Glides until `n`'s card is in the upper part of the screen, clear of an open sheet. */
    function showFlowCard(n) {
      const p = flowView.pos.get(n.id);
      const t = d3.zoomTransform(flowView.svg.node());
      const k = Math.max(t.k, 0.7);
      const w = flowView.canvas.clientWidth;
      const off = p.x * k + t.x < 10 || (p.x + FLOW.CW) * k + t.x > w - 10;
      const x = off || k !== t.k ? w / 2 - (p.x + FLOW.CW / 2) * k : t.x;
      const y = narrow.matches ? 50 : flowView.canvas.clientHeight * 0.3;
      glideFlow(clampFlow(x, y - p.y * k, k));
    }
    /** The cards level with the screen but past its `side`, nearest first. */
    function flowBeyond(side) {
      const t = d3.zoomTransform(flowView.svg.node());
      const w = flowView.canvas.clientWidth;
      const h = flowView.canvas.clientHeight;
      const out = [];
      for (const p of flowView.pos.values()) {
        const y = p.y * t.k + t.y;
        if (y + p.h * t.k < 40 || y > h - 20) continue;
        const x = p.x * t.k + t.x;
        if (side === "right" ? x > w - 60 : x + FLOW.CW * t.k < 60) out.push(p);
      }
      return out.sort((a, b) => (side === "right" ? a.x - b.x : b.x - a.x));
    }
    /** Slides sideways until the nearest card past that edge is in the middle of the screen. */
    function flowAside(side) {
      const [p] = flowBeyond(side);
      if (!p) return;
      const t = d3.zoomTransform(flowView.svg.node());
      const x = flowView.canvas.clientWidth / 2 - (p.x + FLOW.CW / 2) * t.k;
      glideFlow(clampFlow(x, t.y, t.k));
    }
    /**
     * A parent's name stays at the top of its column while its steps are on screen, the way a
     * section heading does. Under it, for a step taller than most of the screen, the call you are
     * in. Both are pushed off by what comes next; nothing is swapped in place.
     */
    function syncFlowHeads() {
      if (!flowView) return;
      const t = d3.zoomTransform(flowView.svg.node());
      const h = flowView.canvas.clientHeight;
      const y = (v) => v * t.k + t.y;
      for (const side of ["left", "right"])
        flowView.canvas.querySelector(`.flow-edge.${side}`).hidden = !flowBeyond(side).length;
      for (const [lane, p] of flowView.heads) {
        const card = flowView.pos.get(lane.parent.id);
        const on = t.k > 0.45 && y(card.y + card.h) < 34 && y(lane.bottom) > 0;
        p.head.hidden = !on;
        if (!on) continue;
        let s = null;
        for (const c of lane.stops) if (y(c.y) < 48) s = c;
        const end = s && (lane.stops[s.no] ? lane.stops[s.no].codeTop : lane.bottom);
        const tall = s && (end - s.y) * t.k > h * 0.6;
        const push = tall ? Math.min(0, y(end) - 68) : 0;
        const key = tall ? s.k.id : "-";
        if (p.key !== key) {
          p.key = key;
          const coded = lane.code && state.flowMode === "code";
          const c = tall && coded && lane.code.cuts.get(s.k.id);
          const row = c && c.rows[c.at];
          p.head.innerHTML = `<button class="flow-name" title="Back up to it"><b>${esc(flowCardText(lane.parent).title)}</b></button>${
            coded
              ? `<button class="flow-open code-btn" title="Open the whole file" aria-label="Open the whole file">${svgIcon("code")}</button>`
              : ""
          }${
            tall
              ? `<div class="flow-head-clip"><button class="flow-call" style="--hue:${stopColor(s.k)}"><i class="flow-no" style="background:${stopColor(s.k)};color:${inkOn(stopColor(s.k))}">${s.no}</i>${
                  row
                    ? `<code><span style="margin-left:-${lane.code.ind}ch">${row.html}</span></code>`
                    : `<span>${esc(flowCardText(s.k).title)}</span>`
                }</button></div>`
              : ""
          }`;
          p.head.querySelector(".flow-name").addEventListener("click", () => flowTo(lane.parent));
          if (coded)
            p.head
              .querySelector(".flow-open")
              .addEventListener("click", (ev) =>
                openFile(lane.parent, flowSource(lane.parent).site, ev)
              );
          if (tall) p.head.querySelector(".flow-call").addEventListener("click", () => flowTo(s.k));
        }
        const call = p.head.querySelector(".flow-call");
        if (call) call.style.transform = `translateY(${Math.max(-34, push)}px)`;
        const clear = flowView.canvas.clientWidth - (phone.matches ? 40 : 210);
        const { left, width } = flowHeadBox(lane.colX * t.k + t.x, lane.colW * t.k, clear);
        p.head.style.width = `${width}px`;
        p.head.style.transform = `translate(${left}px,${Math.min(0, y(lane.bottom) - 34)}px)`;
      }
    }
    /** A heading over the part of its column on screen, up to `clear`: moved sideways, it stays. */
    function flowHeadBox(at, width, clear) {
      const end = at + width;
      const left = Math.max(at, Math.min(0, end - 120));
      return { left, width: Math.max(120, Math.min(end, clear) - left) };
    }
    /** `"start"`: a readable zoom at the run's beginning; otherwise everything on screen. */
    function fitFlow(instant, mode) {
      if (!flowView) return;
      const w = flowView.canvas.clientWidth;
      const b = flowView.bounds;
      const fitW = w / (b.x1 - b.x0);
      const fitK = Math.min(fitW, (flowView.canvas.clientHeight - FLOW.BAR) / (b.y1 - b.y0));
      const k = mode === "start" ? Math.max(0.75, Math.min(1, fitW)) : Math.min(1.1, fitK);
      const x = mode === "start" ? -b.x0 * k : (w - (b.x0 + b.x1) * k) / 2;
      const t = d3.zoomIdentity.translate(x, FLOW.BAR - b.y0 * k).scale(k);
      if (instant) moveFlow(t);
      else glideFlow(t);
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
    // declarations whose members (`Owner["member"]`) stand on one base with them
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
    /** Where a folder's or module's sign stands: at its foot, never smaller on screen than drawn. */
    function signAt(p) {
      return `translate(${p.foot}) scale(${Math.max(1, 1 / (state.mapZoom?.k || 1))})`;
    }
    const { iso, outline, path } = omkitShapes; // the parts and the ground share one projection
    let mapG = null;
    let mapBounds = null;
    let mapLay = null;
    let mapOpened = false; // the Map tab has been shown: it opened on the first path then, once
    const mapZoom = d3
      .zoom()
      .scaleExtent([0.01, 4]) // a big system fits a phone only from very far
      .on("zoom", (e) => {
        state.mapZoom = e.transform;
        if (e.sourceEvent) mapBefore = null;
        if (mapG) mapG.attr("transform", e.transform);
        placePlay();
        const k = e.transform.k;
        el.map.classList.toggle("far", k < FAR);
        // …and the lines thicken as the map shrinks, so they never thin to a hair
        el.map.style.setProperty("--grow", Math.max(1, FAR / k));
        d3.select(el.map).selectAll(".map-label").attr("transform", labelAt);
        d3.select(el.map).selectAll(".map-sign, .map-pole").attr("transform", signAt);
        // step numbers, their labels and boundary names keep one size on screen, whatever the zoom
        d3.select(el.map)
          .selectAll(".map-step, .map-blabel[data-at]")
          .attr("transform", function () {
            const rot = this.dataset.rot ? ` rotate(${this.dataset.rot})` : "";
            return `translate(${this.dataset.at})${rot} scale(${1 / e.transform.k})`;
          });
        placeEnds();
      })
      .on("end", () => settleMap());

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
            ends: [st.from, st.to],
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
    /** The paths in the order Start and Next walk them: as the list at the right shows them. */
    function walkOrder(trajs = trajectoriesOf()) {
      const { ran, unproven } = byProof(trajs);
      return [...ran, ...unproven];
    }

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

    /**
     * A file's nodes in reading order, as what stands together: `{ name, pattern, nodes }` for
     * each class or interface two or more of them belong to (itself first, then its members), and
     * the rest, with no `name`, last.
     */
    function classBlocks(nodes) {
      const byLine = [...nodes].sort((a, b) => a.code.line - b.code.line);
      const ownerOf = (n) =>
        n.code.container ?? (OWNER_KINDS.has(n.code.symbolKind) ? n.code.symbol : null);
      const blocks = new Map();
      for (const n of byLine) {
        const name = ownerOf(n);
        if (name === null) continue;
        if (!blocks.has(name)) blocks.set(name, { name, nodes: [] });
        const block = blocks.get(name);
        if (n.code.container) block.nodes.push(n);
        else block.nodes.unshift(n);
      }
      const classes = [...blocks.values()].filter((b) => b.nodes.length > 1);
      for (const b of classes) {
        const [first] = b.nodes;
        // what the class itself is said to be, else what its name says
        b.pattern = (!first.code.container && first.pattern) || first.code.containerPattern;
      }
      const rest = byLine.filter((n) => !classes.some((b) => b.nodes.includes(n)));
      return rest.length ? [...classes, { nodes: rest }] : classes;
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

    /** Every node of a folder, its subfolders' included. */
    const specsIn = (d) => [
      ...[...d.files.values()].flatMap((f) => f.nodes),
      ...[...d.dirs.values()].flatMap(specsIn),
    ];

    const SIGN_THICK = 3; // how thick a sign is, px
    const SIGN_RISES = [16, 28, 42, 58, 76, 96, 118, 142, 168]; // how high its pole may be, px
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
      const specs = specsIn(d);
      const w = empty ? Math.max(2.4, label.length * 0.2 + 0.6) : files.w + PAD * 2;
      const dd = empty ? TAB + 0.5 : files.d + PAD * 2 + TAB;
      const kidsD = kids.reduce((k, c) => k + c.d, 0) + GAP * 2 * Math.max(0, kids.length - 1);
      const kidsW = Math.max(0, ...kids.map((c) => c.w));
      return {
        w: w + (kids.length ? LEVEL + kidsW : 0),
        d: Math.max(dd, kidsD),
        place(x, y) {
          out.plates.push({ type: "folder", name: label, specs, x, y, w, d: dd, depth: 0 });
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

    const BASE = 14; // how high a class's base raises what stands on it, px
    /** Nodes in a row, wrapping at three; a class's stand on a base of its own. */
    function packBlock(b, out) {
      const cols = Math.min(3, b.nodes.length);
      const w = cols * CELL;
      const d = Math.ceil(b.nodes.length / cols) * CELL;
      return {
        w,
        d,
        place(x, y) {
          if (b.name) out.bases.push({ name: b.name, pattern: b.pattern, x, y, w, d });
          b.nodes.forEach((n, i) =>
            out.nodes.push({
              spec: n,
              x: x + (i % cols) * CELL + CELL / 2,
              y: y + Math.floor(i / cols) * CELL + CELL / 2,
              lift: b.name ? BASE : 0,
            })
          );
        },
      };
    }

    /** One file: its classes and what else it holds, on a plate of its own when that is several. */
    function packFile(f, out) {
      const blocks = classBlocks(f.nodes);
      const body = shelves(blocks.map((b) => packBlock(b, out)));
      const plated = f.nodes.length > 1;
      const inset = plated ? 0.18 : 0;
      const tab = plated ? TAB * 0.8 : 0;
      const w = body.w + inset * 2;
      const dd = body.d + inset * 2 + tab;
      const specs = blocks.flatMap((b) => b.nodes);
      return {
        w,
        d: dd,
        place(x, y, depth) {
          if (plated) out.plates.push({ type: "file", name: f.name, specs, x, y, w, d: dd, depth });
          body.place(x + inset, y + inset + tab, depth);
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
      const out = { plates: [], bases: [], nodes: [], edges: [] };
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
          for (const p of [...out.plates, ...out.bases]) {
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
      const out = { plates: [], bases: [], edges: [], nodes: [] };
      const lay = (g, x, y, z) => {
        const o = g.content.place(x + g.pad, y + g.y0);
        for (const p of o.plates) out.plates.push({ ...p, group: g });
        for (const b of o.bases) out.bases.push({ ...b, group: g });
        for (const e of o.edges) out.edges.push({ points: e, group: g });
        for (const n of o.nodes) {
          const key = instKey({ id: n.spec.id, boundary: g.name || undefined });
          const [px, py] = iso(n.x, n.y, z + (n.lift || 0));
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
      mapStop();
      el.map.innerHTML = `<svg></svg>${PLAY_HTML}<div class="map-ends"></div>`;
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
      // the light comes from the left: one shading per boundary; the parts bring their own
      defs.append("g").html(omkitShapes.defs);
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
        for (const b of lay.bases) if (b.group === g) drawBase(pg, b);
        for (const e of lay.edges)
          if (e.group === g)
            pg.append("polyline")
              .attr("class", "map-fedge")
              .attr("points", pts(e.points.map(([x, y]) => iso(x, y, g.z))));
      }
      const edges = scene.append("g");
      const steps = scene.append("g"); // their numbers, moved over the parts below
      // the unproven ones first, so they lie beneath the ones this run proved
      const { ran, unproven } = byProof(trajs);
      for (const t of [...unproven, ...ran]) drawTrajectory(edges, steps, t, lay);
      // over the paths, so a line never runs through a name
      const names = scene.append("g");
      for (const g of lay.groups) if (g.platform) drawBoundaryName(names, g);
      const poles = scene.append("g"); // behind the parts, as their signs are in front of them
      const things = scene.append("g");
      for (const n of [...lay.nodes].sort(
        (a, b) => a.x + a.y - (b.x + b.y) || a.group.z - b.group.z
      ))
        drawMapNode(things, n, trajs);
      const signs = scene.append("g");
      for (const p of lay.plates) drawSign(poles, signs, p);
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
          if (state.boundaryFocus !== null) showMapInfo(boundaryTip(g));
        });
    }

    /**
     * A folder or a file under a boundary's code: a faint inset plate. Kept quiet on purpose — the
     * nodes are the subject; its name stands over it, on a sign (`drawSign`).
     */
    function drawPlate(parent, p) {
      const x0 = p.x;
      const y0 = p.y;
      const x1 = p.x + p.w;
      const y1 = p.y + p.d;
      const z = p.group.z;
      const g = parent.append("g").attr("class", `map-plate ${p.type}`);
      g.append("path").attr("d", path(outline(x0, y0, x1, y1, z, p.type === "folder" ? 0.6 : 0.4)));
      p.el = g.node();
    }

    /**
     * A folder's or module's name on an upright sign, raised on a pole off its plate so it reads
     * over the map: the more parts it holds, the bigger, a module more so than a folder. Drawn out
     * of sight: `settleSigns` finds each a place, by the sizes measured here.
     */
    function drawSign(poles, signs, p) {
      const [most, more] = p.type === "file" ? [17, 2] : [14, 1];
      const size = Math.min(most, 11 + more * Math.log2(p.specs.length));
      // the last folder says which it is; the way to it is quieter, and cut when long
      const cut = p.name.lastIndexOf("/", p.name.length - 2) + 1;
      const way = p.name.length > 28 && cut ? "…/" : p.name.slice(0, cut);
      p.pole = poles.append("g").datum(p).attr("class", `map-pole ${p.type}`);
      p.pole.append("ellipse").attr("rx", 4).attr("ry", 2);
      p.pole.append("line");
      p.sign = signs.append("g").datum(p).attr("class", `map-sign ${p.type}`);
      p.head = p.sign.append("g");
      const text = p.head.append("text").attr("text-anchor", "middle").attr("font-size", size);
      if (way) text.append("tspan").attr("class", "map-sign-way").text(way);
      text.append("tspan").text(p.name.slice(cut));
      const w = text.node().getBBox().width + size * 1.3;
      const h = size * 1.75;
      text.attr("y", -h / 2).attr("dy", "0.35em");
      // a slab: its thickness, seen from above like everything on the map, then its face
      const slab = (cls, by) =>
        p.head
          .insert("rect", "text")
          .attr("class", cls)
          .attr("x", -w / 2 + by)
          .attr("y", -h - by * 0.7)
          .attr("width", w)
          .attr("height", h)
          .attr("rx", 4);
      for (let by = SIGN_THICK; by > 0; by--) slab("map-sign-side", by);
      slab("map-sign-face", 0);
      p.signW = w + SIGN_THICK;
      p.signH = h + SIGN_THICK * 0.7;
      const { x, y, d, group } = p;
      // along the strip at the plate's back, which no part stands on; its back corner first
      p.feet = Array.from({ length: 9 }, (_, i) =>
        iso(x + TAB / 2, y + 0.4 + (i / 8) * (d - 0.8), group.z)
      );
      p.foot = p.feet[0];
      p.sign
        .on("mouseenter", (ev) => {
          p.el.classList.add("on");
          showTip(ev, signTip(p));
        })
        .on("mousemove", (ev) => moveTip(ev))
        .on("mouseleave", () => {
          p.el.classList.remove("on");
          hideTip();
        });
      d3.selectAll([p.sign.node(), p.pole.node()]).classed("off", true);
    }
    const signTip = (p) =>
      `<div class="tt">${esc(p.name)}</div><div class="ts">${p.type === "file" ? "module" : "folder"} · ${p.specs.length} part${p.specs.length === 1 ? "" : "s"}</div>`;

    /**
     * What a class's members stand on: a low base with its name along the front, and, when the
     * class plays a pattern, a small model of that at the left corner, beside the name.
     */
    function drawBase(parent, b) {
      const [x0, y0, x1, y1] = [b.x + 0.12, b.y + 0.12, b.x + b.w - 0.12, b.y + b.d - 0.12];
      const { z } = b.group;
      const g = parent.append("g").attr("class", "map-base");
      g.append("g").html(omkitShapes.box(x0, y0, x1, y1, z, BASE, 0.5));
      const shape = b.pattern && omkitShapes.of({ pattern: b.pattern });
      const pattern = shape && omkitShapes.PATTERNS.includes(shape.key) ? shape : null;
      if (pattern) {
        const [x, y] = iso(x0 + 1.1, y1 - 1.1, z + BASE);
        g.append("g")
          .attr("class", "map-emblem")
          .attr("transform", `translate(${x},${y}) scale(0.6)`)
          .html(omkitShapes.draw(pattern.key));
      }
      const [from, to] = [
        iso(x0 + (pattern ? 2.1 : 0.7), y1 - 0.45, z + BASE),
        iso(x1, y1 - 0.45, z + BASE),
      ];
      const angle = (Math.atan2(to[1] - from[1], to[0] - from[0]) * 180) / Math.PI;
      g.append("text")
        .attr("class", "map-base-name")
        .attr("transform", `translate(${from}) rotate(${angle})`)
        .text(truncate(b.name, 34));
      const tip = `<div class="tt">${esc(b.name)}</div><div class="tmeta"><span>${pattern ? `${esc(pattern.word)} · ` : ""}what stands on it are its members</span></div>`;
      g.on("mouseenter", (ev) => showTip(ev, tip))
        .on("mousemove", (ev) => moveTip(ev))
        .on("mouseleave", hideTip);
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
    /** Where there is no hover, what a tapped part or boundary is, on a card over the map. */
    function showMapInfo(html, n) {
      if (!narrow.matches && !finger) return;
      hideTip();
      const ends = el.map.querySelector(".map-ends");
      ends.innerHTML = `<div class="map-info">${closeTipBtn}${html}</div>`;
      ends.querySelector("[data-tip-close]").addEventListener("click", () => {
        state.nodeFocus = null;
        state.boundaryFocus = null;
        applyMapFocus(trajectoriesOf());
      });
      // the part itself stays in sight, below its card: the map makes way, until the card goes
      const base = mapBefore || state.mapZoom || d3.zoomIdentity;
      const at = (dy) => base.y + base.k * (n.py - dy);
      const down = n
        ? Math.min(
            ends.firstElementChild.offsetHeight + 60 - at(n.tall),
            el.map.clientHeight - 20 - at(0)
          )
        : 0;
      if (down > 0) {
        moveMap(d3.zoomIdentity.translate(base.x, base.y + down).scale(base.k));
        mapBefore = base;
      } else mapBack();
    }
    const moveMap = (to) =>
      d3.select(el.map).select("svg").transition().duration(250).call(mapZoom.transform, to);
    /** Where the map stood before it made way for a card; null once it is moved for anything else. */
    let mapBefore = null;
    function mapBack() {
      if (mapBefore) moveMap(mapBefore);
      mapBefore = null;
    }
    function focusBoundary(name) {
      state.boundaryFocus = state.boundaryFocus === name ? null : name;
      applyMapFocus(trajectoriesOf());
    }

    /** A path's lines go in `parent`, its numbered steps in `over`, which no part covers. */
    function drawTrajectory(parent, over, t, lay) {
      const NODE_MID = (n) => omkitShapes.of(n.spec).tall / 2 - 4; // a node's middle, above its ground point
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
        const { wide, tall } = omkitShapes.of(b.spec);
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
            restStep();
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
        const hop = ev.target.closest(".map-hop");
        if (hop && state.trajFocus === t.name) goToStep(t, +hop.dataset.step);
        else revealTrajRow(t.name);
      });
    }

    /** What a node covers at zoom `k`, px from the map's origin: its shape and its name. */
    function nodeBoxes(n, k) {
      const [x, y] = [k * n.px, k * n.py];
      const grow = Math.max(k, FAR);
      const size = k < FAR ? n.names.far : n.names.near;
      const top = y - k * (n.tall + 9);
      return {
        shape: { x0: x - k * n.wide, x1: x + k * n.wide, y0: y - k * n.tall, y1: y + k * 12 },
        name: {
          x0: x - grow * size.left,
          x1: x + grow * size.right,
          y0: top - grow * size.h,
          y1: top,
        },
      };
    }
    /** What a slanted name's letters cover, in the same px: small boxes along it, not one around. */
    function slantBoxes(text) {
      const b = text.getBBox();
      const m = text.getCTM();
      const { x: tx, y: ty } = state.mapZoom || d3.zoomIdentity;
      const n = Math.max(1, Math.ceil((3 * b.width) / b.height)); // thin, to follow the slant closely
      return Array.from({ length: n }, (_, i) => {
        const at = [i, i + 1].flatMap((j) =>
          [b.y + b.height * 0.2, b.y + b.height * 0.9].map((y) => {
            const x = b.x + (b.width * j) / n;
            return [m.a * x + m.c * y + m.e - tx, m.b * x + m.d * y + m.f - ty];
          })
        );
        const [xs, ys] = [0, 1].map((a) => at.map((p) => p[a]));
        return {
          x0: Math.min(...xs),
          x1: Math.max(...xs),
          y0: Math.min(...ys),
          y1: Math.max(...ys),
        };
      });
    }

    const boundaryNames = () => [...el.map.querySelectorAll(".map-blabel")].flatMap(slantBoxes);

    /**
     * A place for each sign, in the order given: the lowest on its pole, nearest its plate's back
     * corner, where it touches nothing in `taken` and no sign placed before it, inside `within`,
     * and off the `line` (points along the picked path) when it can. `null` for a sign with no such
     * place: a name left out reads better than two on each other.
     */
    function placeSigns(signs, taken, line, within, rises) {
      const AIR = 3; // kept free around a sign
      const full = [...taken];
      const hits = (a) =>
        full.some((b) => a.x0 < b.x1 && b.x0 < a.x1 && a.y0 < b.y1 && b.y0 < a.y1);
      return signs.map(({ feet, w, h }) => {
        let best = null;
        feet.forEach(([x, y], i) => {
          for (const rise of rises)
            for (const lean of [0.5, 0.3, 0.7, 0.1, 0.9]) {
              const box = {
                x0: x - w * lean - AIR,
                x1: x + w * (1 - lean) + AIR,
                y0: y - rise - h - AIR,
                y1: y - rise + AIR,
              };
              if (box.x0 < within.x0 || box.x1 > within.x1 || box.y0 < within.y0) continue;
              // a pole that runs behind a name is worse than a longer one, or one further along
              const behind = full.filter(
                (b) => b.x0 < x && x < b.x1 && b.y0 < y && y - rise < b.y1
              ).length;
              const over = line.filter(
                ([px, py]) => box.x0 < px && px < box.x1 && box.y0 < py && py < box.y1
              ).length;
              const cost = rise + i * 5 + Math.abs(lean - 0.5) * 20 + behind * 45 + over * 15;
              if ((!best || cost < best.cost) && !hits(box))
                best = { foot: i, rise, lean, cost, box };
            }
        });
        if (best) full.push(best.box);
        return best;
      });
    }

    /**
     * Stand every folder's and module's sign where it covers no part, name, step or other sign.
     * Room goes to the ones holding something in focus first, then to modules, then by how much
     * they hold. Sizes on screen depend on the zoom, so it is done again when that ends.
     */
    /** Whether a folder or module holds any of the parts `keys`, in the boundary it is drawn in. */
    function holdsAny(p, keys) {
      return p.specs.some((s) =>
        keys.has(instKey({ id: s.id, boundary: p.group.name || undefined }))
      );
    }
    function settleSigns() {
      const k = state.mapZoom?.k || 1;
      const shown = mapLay.nodes.filter((n) => !n.el.classList.contains("dim"));
      const lit = new Set(shown.map((n) => n.key));
      // where the step you are on starts and ends is what its signs are to say: they go first
      const step = trajectoriesOf().find((t) => t.name === state.trajFocus)?.edges[state.mapStep];
      const ends = new Set(step ? [step.from, step.to] : []);
      const taken = shown.flatMap((n) => {
        const { shape, name } = nodeBoxes(n, k);
        return n.el.classList.contains("crowded") ? [shape] : [shape, name];
      });
      taken.push(...boundaryNames());
      const { x: tx, y: ty } = state.mapZoom || d3.zoomIdentity;
      const view = el.map.getBoundingClientRect();
      const line = [];
      d3.select(el.map)
        .selectAll(".map-traj.focused .map-step")
        .each(function ({ along }) {
          const r = this.getBoundingClientRect();
          const [x, y] = [r.left - view.left - tx, r.top - view.top - ty];
          taken.push({ x0: x, x1: x + r.width, y0: y, y1: y + r.height });
          for (let u = 0; u <= 1; u += 0.04) line.push(along(u).map((v) => v * k));
        });
      const order = mapLay.plates
        .map((p) => ({ p, lit: holdsAny(p, lit), here: holdsAny(p, ends) }))
        .sort(
          (a, b) =>
            b.here - a.here ||
            b.lit - a.lit ||
            (b.p.type === "file") - (a.p.type === "file") ||
            b.p.specs.length - a.p.specs.length
        );
      const grow = Math.max(1, k);
      const edge = phone.matches ? 10 : 40; // how far past the map one may reach
      const spots = placeSigns(
        order.map(({ p }) => ({
          feet: p.feet.map(([x, y]) => [k * x, k * y]),
          w: grow * p.signW,
          h: grow * p.signH,
        })),
        taken,
        line,
        {
          x0: k * mapBounds.x0 - edge,
          x1: k * mapBounds.x1 + edge,
          y0: k * mapBounds.y0 - edge,
        },
        SIGN_RISES.map((r) => grow * r)
      );
      order.forEach(({ p, lit }, i) => {
        const at = spots[i];
        const both = d3.selectAll([p.sign.node(), p.pole.node()]);
        both.classed("off", !at).classed("dim", !lit);
        if (!at) return;
        p.foot = p.feet[at.foot];
        both.attr("transform", signAt);
        const rise = at.rise / grow;
        p.head.attr("transform", `translate(${p.signW * (0.5 - at.lean)},${-rise})`);
        p.pole.select("line").attr("y2", -rise);
      });
    }

    /**
     * From far off, or on a small screen, the names would lie on top of each other: keep those that
     * have room, the ones in focus and on most paths first. Zooming in makes room for the rest. A
     * boundary's name goes before them all, but for the parts of a picked path.
     */
    function thinLabels() {
      const k = state.mapZoom?.k || 1;
      const is = (n, c) => n.el.classList.contains(c);
      const uses = (n) => trajs.filter((t) => t.steps.includes(n.key)).length;
      const trajs = trajectoriesOf();
      const rank = new Map(
        mapLay.nodes.map((n) => [n, (is(n, "hop-end") || is(n, "focus") ? 1000 : 0) + uses(n)])
      );
      const kept = state.trajFocus ? [] : boundaryNames();
      for (const n of [...mapLay.nodes].sort((a, b) => rank.get(b) - rank.get(a))) {
        const b = nodeBoxes(n, k).name;
        const hit = kept.some((a) => a.x0 < b.x1 && b.x0 < a.x1 && a.y0 < b.y1 && b.y0 < a.y1);
        const crowded = !is(n, "dim") && hit;
        n.el.classList.toggle("crowded", crowded);
        if (!crowded && !is(n, "dim")) kept.push(b);
      }
    }
    /** Give every name its room: the parts', then the picked path's numbers, then the signs. */
    function settleMap() {
      if (!mapLay) return;
      thinLabels();
      settleSteps();
      settleSigns();
    }

    /**
     * Slide each number of the picked path along its line to a spot clear of the path's parts,
     * their names and the numbers before it. It starts from the middle, and stays there when
     * nowhere is free.
     */
    function settleSteps() {
      const t = state.trajFocus && trajectoriesOf().find((x) => x.name === state.trajFocus);
      if (!t) return;
      const k = state.mapZoom?.k || 1;
      const taken = t.steps
        .map((key) => mapLay.byKey.get(key))
        .filter(Boolean)
        .flatMap((n) => Object.values(nodeBoxes(n, k)));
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
    function lightStep(t, i, reveal = true) {
      unlightStep();
      if (asDiagram() && state.trajFocus === t.name) diagram.step(i, false);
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
      wearPath(t, [...(state.trajFocus === t.name ? t.steps : []), edge.from, edge.to]);
      // the folders and modules its ends live in stay lit with them: their signs and their plates
      const ends = new Set([edge.from, edge.to]);
      el.map.style.setProperty("--step", t.color);
      for (const p of mapLay.plates)
        if (holdsAny(p, ends))
          d3.selectAll([p.sign.node(), p.pole.node(), p.el]).classed("hop-sign", true);
      // the card stands in for the part's label, so it carries its code button: only on the step
      // you are on, as a card shown by hovering is gone before the pointer gets to it
      const here = state.trajFocus === t.name && state.mapStep === i;
      const card = (key, role) => {
        const n = mapLay.byKey.get(key);
        if (!n) return "";
        // code opens its code; a concept, which has none, what it is
        const concept = isConcept(n.spec);
        const code = here && (concept || mapCodeTabs(n.spec).length > 0);
        const button = concept
          ? `<button class="icon-btn map-end-code" data-show-code title="What it is" aria-label="What ${esc(n.spec.label)} is">${svgIcon("info")}</button>`
          : `<button class="icon-btn map-end-code" data-show-code title="Show the code" aria-label="Show the code of ${esc(n.spec.label)}">&lt;/&gt;</button>`;
        return `<div class="map-end${code ? " has-code" : ""}" data-key="${esc(key)}" style="--end:${t.color}">
          ${code ? button : ""}
          <div class="map-end-role"><span class="map-end-no" style="background:${t.color};color:${inkOn(t.color)}">${edge.no ?? i + 1}</span><b>${role}</b></div>
          ${
            here
              ? `<button class="map-end-name map-end-go" title="Go to it on the map">${esc(n.spec.label)}${svgIcon("locate")}</button>`
              : `<div class="map-end-name">${esc(n.spec.label)}</div>`
          }
          <div class="map-end-where">${n.group.platform ? `in ${esc(n.group.name)}` : "outside every boundary"}</div>
          ${concept || omkitShapes.PATTERNS.includes(n.shape.key) ? `<div class="map-end-kind">${esc(kindWord(n.spec))}</div>` : ""}${concept ? "" : `<div class="map-end-sym">${esc(symbolLine(n.spec))}</div>`}
          ${n.spec.description ? `<div class="map-end-desc">${esc(n.spec.description)}</div>` : ""}
        </div>`;
      };
      el.map.querySelector(".map-ends").innerHTML =
        edge.from === edge.to
          ? card(edge.from, "From and to")
          : card(edge.from, "From") + card(edge.to, "To");
      el.map.querySelectorAll(".map-end-code").forEach((b) =>
        b.addEventListener("click", (ev) => {
          ev.stopPropagation();
          openLandmark(mapLay.byKey.get(b.parentNode.dataset.key), ev);
        })
      );
      el.map.querySelectorAll(".map-end-go").forEach((b) =>
        b.addEventListener("click", (ev) => {
          ev.stopPropagation();
          goToPart(mapLay.byKey.get(b.parentNode.dataset.key), ev);
        })
      );
      placeEnds();
      if (state.trajFocus !== t.name) return;
      const row = el.lower.querySelector(`.map-er[data-step="${i}"]`);
      if (!row) return;
      row.classList.add("on");
      if (reveal) row.scrollIntoView({ block: "nearest" });
    }

    /** The picked path's parts take a tint of its colour; every other one is neutral. */
    function tintNodes() {
      const t = trajectoriesOf().find((x) => x.name === state.trajFocus);
      wearPath(t, t ? t.steps : []);
    }
    /** Tint the parts `keys` as `t`'s; how much is report.css's to say, in "map shapes". */
    function wearPath(t, keys) {
      const on = new Set(keys);
      d3.select(el.map)
        .selectAll(".map-node")
        .classed("on-path", function () {
          return on.has(this.dataset.key);
        })
        .style("--hue", function () {
          return on.has(this.dataset.key) ? t.color : null;
        });
    }

    function unlightStep() {
      const root = d3.select(el.map).classed("hop-hover", false);
      tintNodes();
      root.selectAll(".map-hop.on").classed("on", false);
      root.selectAll(".hop-end").classed("hop-end", false);
      root.selectAll(".hop-sign").classed("hop-sign", false);
      const ends = el.map.querySelector(".map-ends");
      if (ends) ends.innerHTML = "";
      el.lower.querySelectorAll(".map-er.on").forEach((x) => x.classList.remove("on"));
    }

    /** Nothing hovered: back to the step you are on, if any. A focused part or boundary hides it. */
    function restStep() {
      const t = trajectoriesOf().find((x) => x.name === state.trajFocus);
      if (t?.edges[state.mapStep] && !state.nodeFocus && state.boundaryFocus === null)
        lightStep(t, state.mapStep, false);
      else {
        unlightStep();
        if (asDiagram()) diagram.step(-1, false);
      }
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
      clearSwitch(at, switchCorner(), GAP, H);
      for (const p of at) p.c.style.transform = `translate(${p.left}px, ${p.y}px)`;
    }
    /** Where the Map / Diagram switch lies over the map; null when it isn't in the way. */
    function switchCorner() {
      const sw = app.querySelector('[data-switch="map"]');
      if (phone.matches || sw.hidden) return null;
      const view = el.map.getBoundingClientRect();
      const r = sw.getBoundingClientRect();
      return { left: r.left - view.left, foot: r.bottom - view.top };
    }
    /**
     * Keep a step's cards off the switch: left of it, one standing beside the other moving along,
     * or below it on a map `max` high with no room at the left.
     */
    function clearSwitch(cards, corner, gap, max) {
      const over = (p) => p.left + p.w > corner.left - gap && p.y < corner.foot + gap;
      const under = corner ? cards.filter(over) : [];
      if (!under.length) return;
      const by = Math.max(...under.map((p) => p.left + p.w)) - (corner.left - gap);
      const row = cards.filter((p) => under.some((u) => p.y < u.y + u.h && u.y < p.y + p.h));
      if (Math.min(...row.map((p) => p.left)) - by >= gap) for (const p of row) p.left -= by;
      else for (const p of under) p.y = Math.max(gap, Math.min(corner.foot + gap, max - p.h - gap));
    }

    function stepTip(t, no) {
      return `<div class="tt">${esc(t.name)}</div><div class="ts">step ${no} of ${t.edges.length}</div>`;
    }

    function drawMapNode(parent, n, trajs) {
      const g = parent
        .append("g")
        .attr("class", "map-node")
        .attr("data-node", n.spec.id)
        .attr("data-key", n.key)
        .attr("transform", `translate(${n.px},${n.py})`);
      // how it looks is shapes.js's; the map only needs to know how big it is
      const shape = omkitShapes.of(n.spec);
      g.append("g").attr("class", "map-shape").html(omkitShapes.draw(shape.key));
      n.el = g.node();
      n.shape = shape;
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
      // code opens its code; a concept, which has none, what it is
      const concept = isConcept(n.spec);
      const hasCode = concept || mapCodeTabs(n.spec).length > 0;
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
        if (concept)
          btn
            .append("path")
            .attr("class", "map-code-ico")
            .attr("d", ICON.info)
            .attr("transform", "translate(-6.5,-6.5) scale(0.54)");
        else btn.append("text").attr("text-anchor", "middle").attr("dy", "0.35em").text("</>");
        btn
          .on("mouseenter", (ev) => {
            ev.stopPropagation();
            showTip(ev, `<div class="tt">${concept ? "What it is" : "Show the code"}</div>`);
          })
          .on("mouseleave", hideTip)
          .on("click", (ev) => {
            ev.stopPropagation();
            openLandmark(n, ev);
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
        showTip(ev, mapNodeTip(n), true);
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
          if (state.nodeFocus) showMapInfo(mapNodeTip(n), n);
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
    /** A concept (`Concept(...)`): a person, a place, some data; anything on the map but code. */
    function isConcept(s) {
      return s.kind !== "code";
    }
    /**
     * A concept's type in a word, what that means, and the icon it wears; a type of its own is
     * its own word.
     */
    function conceptKind(kind) {
      const known = {
        actor: ["Actor", "someone or something that acts", "cursor"],
        storage: ["Storage", "where data is kept", "box"],
        environment: ["Environment", "something the system runs in or beside", "window"],
        external: ["Outside system", "", "globe"],
        event: ["Event", "", "bolt"],
        message: ["Message", "", "chat"],
        ui: ["Screen", "", "window"],
        concept: ["Concept", "", "info"],
      }[kind];
      return known
        ? { word: known[0], hint: known[1], icon: known[2] }
        : { word: propLabel(kind || "concept"), hint: "", icon: "info" };
    }
    /** What a landmark is in a word: the pattern it plays, else its concept's type, else code. */
    function kindWord(s) {
      const shape = omkitShapes.of(s);
      if (omkitShapes.PATTERNS.includes(shape.key)) return shape.word;
      return isConcept(s) ? conceptKind(s.kind).word : "Code";
    }
    /** A landmark's button: code opens its code, a concept what it is. */
    function openLandmark(n, ev) {
      if (isConcept(n.spec)) toggleConceptInfo(n, ev);
      else toggleMapCode(n.spec, ev);
    }
    /**
     * What a concept is, in the popover the code buttons use: its name and kind, what it says it
     * is, then its facts in rows (where it stands, its own `meta`, the paths through it, each of
     * which it picks), and where it is declared, for whoever wants that code after all.
     */
    function toggleConceptInfo(n, ev) {
      const s = n.spec;
      const key = `concept:${s.id}`;
      if (codeFor === key) return closeCode();
      hideTip();
      const kind = conceptKind(s.kind);
      const value = (v) =>
        /^https?:\/\/\S+$/.test(v)
          ? `<a href="${esc(v)}" target="_blank" rel="noopener">${esc(v)}</a>`
          : esc(v);
      const where = s.placements.length
        ? s.placements
            .map((p) => {
              const g = mapLay.groups.find((x) => x.platform && x.name === p);
              return `<div>${esc(p)}${g && g.description ? `<div class="muted">${esc(g.description)}</div>` : ""}</div>`;
            })
            .join("")
        : "Outside every boundary";
      const paths = walkOrder().filter((t) => t.ids.includes(s.id));
      const rows = [
        ["Where", where],
        ...Object.entries(s.meta || {}).map(([k, v]) => [esc(propLabel(k)), value(String(v))]),
        paths.length
          ? [
              paths.length === 1 ? "On the path" : "On the paths",
              paths
                .map(
                  (t) =>
                    `<button class="map-ci-path" data-traj="${esc(t.name)}"><span class="map-sw${t.broken ? " broken" : ""}" style="--path:${t.color}"></span><span>${esc(t.trajectory)}<small>${esc(t.path)}</small></span></button>`
                )
                .join(""),
            ]
          : null,
      ].filter(Boolean);
      const declared = s.definedAt && codeOf(s.definedAt);
      codeEl.innerHTML = `<div class="cp-head"><div class="who">
            <span class="icon map-ci-icon">${svgIcon(kind.icon)}</span>
            <span class="who-t"><span class="nm">${esc(s.label)}</span><span class="who-st">${esc(kind.word)}${kind.hint ? ` · ${esc(kind.hint)}` : ""}</span></span>
          </div>
          <button class="icon-btn" data-a="close" aria-label="Close">${svgIcon("close")}</button>
        </div>
        <div class="cp-body map-act-body">
          ${s.description ? `<p class="map-ci-desc">${esc(s.description)}</p>` : ""}
          <div class="kv">${rows.map(([k, v]) => `<div class="k">${k}</div><div class="v">${v}</div>`).join("")}</div>
          ${declared ? `<button class="linkish" data-a="declared">${svgIcon("code")}Where it is declared</button>` : ""}
        </div>`;
      codeEl.querySelector('[data-a="close"]').addEventListener("click", closeCode);
      codeEl.querySelectorAll(".map-ci-path").forEach((b) =>
        b.addEventListener("click", () => {
          closeCode();
          const t = walkOrder().find((x) => x.name === b.dataset.traj);
          if (t) pickPath(t);
        })
      );
      codeEl
        .querySelector('[data-a="declared"]')
        ?.addEventListener("click", (e) => toggleMapCode(s, e, "node"));
      showPop(key, ev, "map-act");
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
      wireCodeSearch(codeEl);
      showPop(key, ev);
    }

    /** A snapshot's gallery item — its recorded value — by the file it was written to. */
    function snapshotItem(file) {
      const want = String(file).toLowerCase();
      return model.gallery.find(
        (g) => g.type === "snapshot" && String(g.s.file).toLowerCase() === want
      );
    }

    /**
     * One record of a proof in the code popover: an assert as the code it is — its line marked,
     * the action around it shaded — and a snapshot as the state it recorded, with the code that
     * took it a tab away. A report from before records carried their line falls back to the
     * action the record came from.
     */
    function toggleEvidence(proof, e, ev, want) {
      const key = `ev:${e.sequence}`;
      if (codeFor === key && !want) return closeCode();
      const n = model.nodes.find((x) => x.v.path === e.node);
      const isAssert = e.assert !== undefined;
      const shot = isAssert ? null : snapshotItem(e.file);
      const site = e.site && codeOf(e.site) ? e.site : null;
      const tabs = [
        shot ? { key: "state", label: "State" } : null,
        site ? { key: "code", label: isAssert ? "Assertion" : "Taken at" } : null,
      ].filter(Boolean);
      if (!tabs.length) {
        if (n)
          toggleActionPop(
            n,
            ev,
            proof.evidence.filter((x) => x.node === e.node)
          );
        return;
      }
      const tab = tabs.find((x) => x.key === want) || tabs[0];
      hideTip();
      const rel = site ? relOf(site) : "";
      const line = site ? (/:(\d+)(?::\d+)?$/.exec(site) || [])[1] : "";
      const mark = isAssert
        ? `<span class="cp-ev ${e.passed ? "ok" : "bad"}">${e.passed ? "⊨" : "⊭"}</span>`
        : `<span class="cp-ev">${svgIcon("camera", ' width="12" height="12"')}</span>`;
      const state = () => {
        const s = shot.s;
        if (s.value !== undefined) return jsonHtml(s.value, "snapshot");
        return `<pre class="code">${esc(s.text || "")}</pre>${s.truncated ? '<div class="muted cp-more">Truncated — the snapshot file holds the rest.</div>' : ""}`;
      };
      // where it was written, and the action it came from
      const foot =
        (site
          ? `<span class="cp-path" title="${esc(site)}">${esc(rel)}<span class="muted">${line ? ":" + line : ""}</span></span><button class="icon-btn" data-a="copy" aria-label="Copy path">${svgIcon("copy")}</button>`
          : "") +
        (n
          ? `<button class="linkish" data-a="action" title="The action it came from">${svgIcon("flow")}${esc(displayName(n))}</button>`
          : "");
      codeEl.innerHTML = `<div class="cp-head">
          ${mark}<span class="cp-title" title="${esc(isAssert ? e.assert : e.snapshot)}">${esc(isAssert ? e.assert : e.snapshot)}</span>
          <button class="icon-btn" data-a="close" aria-label="Close">${svgIcon("close")}</button>
        </div>
        ${tabs.length > 1 ? `<div class="cp-tabs">${tabs.map((x) => `<button class="tab ${x === tab ? "active" : ""}" data-tab="${x.key}">${esc(x.label)}</button>`).join("")}</div>` : ""}
        <div class="cp-body">${tab.key === "state" ? state() : codeHtml(site, true)}</div>
        ${foot ? `<div class="cp-foot">${foot}</div>` : ""}`;
      codeEl.querySelector('[data-a="close"]').addEventListener("click", closeCode);
      codeEl
        .querySelector('[data-a="copy"]')
        ?.addEventListener("click", () => copy(rel, `Copied ${rel}`));
      codeEl
        .querySelector('[data-a="copy-json"]')
        ?.addEventListener("click", () => copy(json(shot.s.value), "Copied the snapshot"));
      codeEl.querySelector('[data-a="action"]')?.addEventListener("click", (x) => {
        closeCode();
        toggleActionPop(
          n,
          x,
          proof.evidence.filter((r) => r.node === e.node)
        );
      });
      codeEl
        .querySelectorAll(".cp-tabs .tab")
        .forEach((b) =>
          b.addEventListener("click", () => toggleEvidence(proof, e, null, b.dataset.tab))
        );
      wireCodeSearch(codeEl);
      showPop(key, ev, "ev-pop");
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
            ${isProof(n.v) ? proofRows(n.v.proof) : ""}
            ${site ? `<div class="k">${siteLabel(n)}</div><div class="v"><span title="${esc(site)}">${esc(basename(sourceOf(n)))}</span></div>` : ""}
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
      settleMap();
      restStep();
      if (!nf && state.boundaryFocus === null) mapBack();
      syncDiagram();
      mapPlay();
    }

    // ── a picked path as a diagram (diagram.js): it lies over the map, which stays as it was under
    // it. The list at the right and the panel below drive both, so switching keeps path and step ──
    const diagram = omkitDiagram({
      root: el.diagram,
      titleOf: (t) => words.pathLabel(t.trajectory, t.path),
      boundaries: runMap ? runMap.boundaries || [] : [],
      corner: () => (phone.matches ? 0 : 160),
      onStep: (i) => goToStep(pickedPath(), i),
    });
    const pickedPath = () => trajectoriesOf().find((t) => t.name === state.trajFocus);
    const asDiagram = () =>
      state.view === "map" && state.mapMode === "diagram" && state.trajFocus !== null;
    /** Show what the switch says; every path at once is only ever the map. */
    function syncDiagram() {
      const on = asDiagram();
      app.querySelector('[data-switch="map"]').hidden =
        state.view !== "map" || state.trajFocus === null;
      markSwitch("map", state.mapMode);
      el.map.classList.toggle("under", on);
      el.diagram.hidden = !on;
      if (!on) return;
      hideTip();
      diagram.draw(pickedPath());
      diagram.step(state.mapStep);
    }
    function setMapMode(mode) {
      state.mapMode = mode;
      syncDiagram();
      mapPlay();
    }

    // ── what moves: a packet along the picked path (or the step you are on), and the part it
    // reaches. Nothing else on the map does. Both are drawn on a layer over the map: anything
    // moving inside its svg would have the browser paint the whole map again for each frame ──
    const [roomX, roomY, roomW, roomH] = omkitShapes.ROOM;
    const PLAY_HTML =
      `<div class="map-play" aria-hidden="true"><svg class="map-play-part" style="width:${roomW}px;height:${roomH}px" viewBox="${omkitShapes.ROOM.join(" ")}"></svg>` +
      '<svg class="map-play-packet" viewBox="-20 -28 40 40"></svg></div>';
    const PLAY_REST = 1400; // between one time through and the next, ms
    const still = window.matchMedia("(prefers-reduced-motion: reduce)");
    const touch = window.matchMedia("(hover: none)"); // a phone plays it once, for its battery
    let playNo = 0; // the play that is on: raising it ends the one before
    let endReaction = null;
    let slow = touch.matches; // …and there, or where frames come late, a part is redrawn less often
    /** Keep the layer over the map, however that is moved or zoomed. */
    function placePlay() {
      const layer = el.map.querySelector(".map-play");
      const { x, y, k } = state.mapZoom || d3.zoomIdentity;
      if (layer) layer.style.transform = `translate(${x}px, ${y}px) scale(${k})`;
    }
    function mapStop() {
      playNo++;
      if (endReaction) endReaction();
      for (const a of el.map.querySelector(".map-play-packet")?.getAnimations() || []) a.cancel();
    }
    const wait = (ms) => new Promise((done) => setTimeout(done, ms));
    /** Send the packet along step `i` of `t`; done when it gets there. */
    async function sendPacket(t, i) {
      const line = [...el.map.querySelectorAll(".map-hop .map-edge")].find((x) => {
        const hop = x.parentNode;
        return +hop.dataset.step === i && hop.parentNode.dataset.traj === t.name;
      });
      if (!line) return; // from a part to itself: it is there already
      const length = line.getTotalLength();
      const SAMPLES = 24;
      const frames = Array.from({ length: SAMPLES + 1 }, (_, s) => {
        const v = s / SAMPLES;
        const { x, y } = line.getPointAtLength(length * v * v * (3 - 2 * v));
        return {
          transform: `translate(${x.toFixed(1)}px, ${y.toFixed(1)}px)`,
          opacity: s === 0 || s === SAMPLES ? 0 : 1,
        };
      });
      const packet = el.map.querySelector(".map-play-packet");
      // about one speed whatever the distance, but never a crawl
      const duration = Math.max(600, Math.min(1500, length * 1.6));
      // cancelling it rejects: the play it belonged to is over, and says so itself
      await packet.animate(frames, { duration }).finished.catch(() => {});
    }
    /** Have the part `key` react to what arrived; done when the packet may go on, before its end. */
    function reactAt(key, t) {
      if (endReaction) endReaction();
      const n = mapLay.byKey.get(key);
      if (!n) return Promise.resolve();
      const { react, leave } = omkitShapes.STYLE;
      const at = el.map.querySelector(".map-play-part");
      const shape = n.el.querySelector(".map-shape");
      at.style.setProperty("--hue", t.color);
      at.style.transform = `translate3d(${n.px + roomX}px, ${n.py + roomY}px, 0)`;
      return new Promise((goOn) => {
        const t0 = performance.now();
        let frame = 0;
        let [last, drawn] = [t0, 0];
        const draw = (now) => {
          const p = Math.max(0, now - t0) / react;
          if (p >= leave) goOn();
          if (p >= 1) return endReaction();
          if (now - last > 40) slow = true;
          last = now;
          if (!slow || now - drawn > 45) {
            drawn = now;
            at.innerHTML = omkitShapes.draw(n.shape.key, p);
          }
          frame = requestAnimationFrame(draw);
        };
        endReaction = () => {
          endReaction = null;
          cancelAnimationFrame(frame);
          shape.style.visibility = "";
          at.innerHTML = "";
          goOn();
        };
        draw(t0);
        shape.style.visibility = "hidden"; // its copy on the layer stands in for it
      });
    }
    /** Play what is selected, from its start: the picked path, or the one step you are on. */
    async function mapPlay() {
      mapStop();
      const me = playNo;
      const t = trajectoriesOf().find((x) => x.name === state.trajFocus);
      if (!t || !t.edges.length || still.matches || document.hidden || state.view !== "map") return;
      if (state.nodeFocus || state.boundaryFocus !== null || asDiagram()) return;
      const steps = state.mapStep < 0 ? t.edges.map((_, i) => i) : [state.mapStep];
      const packet = el.map.querySelector(".map-play-packet");
      packet.innerHTML = omkitShapes.packet();
      packet.style.setProperty("--hue", t.color);
      placePlay();
      await wait(350); // the map is still gliding to it
      do {
        for (const i of steps) {
          if (me === playNo) await sendPacket(t, i);
          if (me === playNo) await reactAt(t.edges[i].to, t);
          if (me !== playNo) return;
        }
        await wait(PLAY_REST);
      } while (me === playNo && !touch.matches);
    }
    document.addEventListener("visibilitychange", () => (document.hidden ? mapStop() : mapPlay()));
    still.addEventListener("change", mapPlay);

    /** Pick one path, letting go of any other; picking it again, or `null`, draws them all. */
    function focusTrajectory(name, trajs) {
      state.trajFocus = state.trajFocus === name ? null : name;
      state.mapStep = -1;
      state.nodeFocus = null;
      applyMapFocus(trajs);
      syncPathPanels(trajs);
      showDetails(false); // on a small screen the list lies over the map
      if (state.trajFocus) fitPath(state.trajFocus);
      else fitMap();
    }

    /** To step `i` of the picked path, zoomed in on its two ends; -1 is back to the whole path. */
    function goToStep(t, i) {
      state.mapStep = i;
      state.nodeFocus = null;
      state.boundaryFocus = null;
      hideTip();
      applyMapFocus(trajectoriesOf());
      markStep(t);
      if (i < 0) return fitPath(t.name);
      el.lower.querySelector(".map-er.on")?.scrollIntoView({ block: "nearest" });
      // keep the step clear of the cards saying what its ends are: along the top on a phone,
      // elsewhere one above the upper end and one below the lower
      const ends = [t.edges[i].from, t.edges[i].to];
      const card = Math.max(
        0,
        ...[...el.map.querySelectorAll(".map-end")].map((c) => c.offsetHeight)
      );
      if (phone.matches) fitNodes(ends, 30, { top: card + 50, bottom: 20, side: 55 });
      else fitNodes(ends, 0, { top: card + 24, bottom: card + 24, side: 90 });
    }
    /**
     * Say which step you are on, in the heading of the panel below: Start begins the path, Next
     * goes on and stops at its last step. "Choose a path", beside them all along, is the way to
     * another — a walk never slides on into the next path by itself.
     */
    function markStep(t) {
      const n = t.edges.length;
      el.lower.querySelector(".map-at").textContent =
        state.mapStep < 0 ? `${n} step${n === 1 ? "" : "s"}` : `${state.mapStep + 1} / ${n}`;
      el.lower.querySelector("[data-whole]").hidden = state.mapStep < 0;
      const next = el.lower.querySelector(".map-next");
      next.querySelector("span").textContent = state.mapStep < 0 && n ? "Start" : "Next";
      next.disabled = state.mapStep >= n - 1;
      el.lower.querySelector("[data-nav='-1']").disabled = state.mapStep < 0;
    }

    /** Pick a path (never letting it go, as picking it again in the list does), on step `i`. */
    function pickPath(t, i = -1) {
      const trajs = trajectoriesOf();
      state.trajFocus = t.name;
      state.mapStep = -1;
      state.nodeFocus = null;
      state.boundaryFocus = null;
      applyMapFocus(trajs);
      syncPathPanels(trajs);
      revealTrajRow(t.name);
      if (i >= 0) goToStep(t, i);
      else fitPath(t.name);
    }
    /**
     * One step along the picked path, as Start, Next and Back (and the arrow keys) go: from its
     * overview to its last step and no further — the next path is chosen, not walked into. With
     * every path drawn, → begins the first.
     */
    function mapGo(by) {
      const order = walkOrder();
      const at = order.findIndex((x) => x.name === state.trajFocus);
      if (at < 0) {
        if (by > 0 && order.length) pickPath(order[0], order[0].edges.length ? 0 : -1);
        return;
      }
      // within the path only: from its last step the button offers the paths, the keys stop
      const t = order[at];
      const i = state.mapStep + by;
      if (i >= -1 && i < t.edges.length) goToStep(t, i);
    }

    /** Zoom the map in on one path: its landmarks, with room around them for labels. */
    function fitPath(name) {
      const t = trajectoriesOf().find((x) => x.name === name);
      if (!t) return;
      if (asDiagram()) diagram.fit();
      if (phone.matches) fitNodes(t.steps, 30, { top: 20, bottom: 20, side: 55 });
      else fitNodes(t.steps, 140);
    }
    /** Bring one part to the middle of the map, close enough to read, and ring it for a moment. */
    function goToPart(n, ev) {
      const svg = d3.select(el.map).select("svg");
      if (!n || svg.empty()) return;
      mapBefore = null;
      const k = Math.max(FAR, Math.min(1.4, state.mapZoom?.k || 1));
      const [w, h] = [el.map.clientWidth, el.map.clientHeight];
      // on a phone the cards lie along the top: the middle is that of the room under them
      const top = phone.matches ? el.map.querySelector(".map-ends").offsetHeight : 0;
      const to = d3.zoomIdentity
        .translate(w / 2 - k * n.px, (top + h) / 2 - k * (n.py - n.tall / 2))
        .scale(k);
      svg.transition().duration(350).call(mapZoom.transform, to);
      if (!touch.matches) {
        // no tooltip for a part that slides under the mouse: only once the mouse itself moves
        el.map.classList.add("slid");
        const moved = (e) => {
          if (e.clientX === ev.clientX && e.clientY === ev.clientY) return;
          el.map.classList.remove("slid");
          el.map.removeEventListener("pointermove", moved);
        };
        el.map.addEventListener("pointermove", moved);
      }
      d3.select(el.map).selectAll(".map-node.found").classed("found", false);
      n.el.classList.add("found");
      setTimeout(() => n.el.classList.remove("found"), 1800);
    }
    function fitNodes(keys, pad, room) {
      const pts = mapLay ? keys.map((k) => mapLay.byKey.get(k)).filter(Boolean) : [];
      if (!pts.length) return;
      fitMap(
        false,
        {
          x0: Math.min(...pts.map((n) => n.px)) - pad,
          y0: Math.min(...pts.map((n) => n.py - (pad ? 0 : n.tall))) - pad,
          x1: Math.max(...pts.map((n) => n.px)) + pad,
          y1: Math.max(...pts.map((n) => n.py + (pad ? 0 : 20))) + pad,
        },
        1.4,
        room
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
      state.mapStep = -1;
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
      el.details.innerHTML = `<div class="dh">Trajectories${closeBtn}</div>
        <div class="scroll map-trajs">${ran.map(row).join("")}${rest}</div>`;
      el.details
        .querySelectorAll(".map-t")
        .forEach((b) => b.addEventListener("click", () => focusTrajectory(b.dataset.traj, trajs)));
      markPicked();
    }

    /** Mark the picked path in the list, in place: the row keeps its scroll and keyboard focus. */
    function markPicked() {
      el.details.querySelectorAll(".map-t").forEach((b) => {
        const on = b.dataset.traj === state.trajFocus;
        b.classList.toggle("active", on);
        b.setAttribute("aria-pressed", String(on));
      });
    }

    function syncPathPanels(trajs) {
      markPicked();
      renderPath(trajs);
    }

    /** The Map tab's bottom panel, in place of Snapshots, Logs and the rest: the picked path. */
    function renderPath(trajs) {
      const t = trajs.find((x) => x.name === state.trajFocus);
      if (!t) {
        // on a phone the paths are picked right here, with the map in sight
        const { ran, unproven } = byProof(trajs);
        el.lower.innerHTML = `<div class="tabs map-ph"><span class="map-ph-name">Choose a path</span>${foldBtn}</div>
          <div class="body"><div class="muted map-hint">Pick a path at the right to walk it step by step.</div>
          <div class="map-picks">${[...ran, ...unproven]
            .map(
              (x) =>
                `<button class="map-t" data-pick="${esc(x.name)}"><span class="map-sw${x.broken ? " broken" : ""}" style="--path:${x.color}"></span><span class="map-t-name"><small>${esc(x.trajectory)}</small>${esc(x.path)}</span>${badgeHtml(x)}</button>`
            )
            .join("")}</div></div>`;
        el.lower
          .querySelectorAll("[data-pick]")
          .forEach((b) =>
            b.addEventListener("click", () => focusTrajectory(b.dataset.pick, trajs))
          );
        foldLower();
        return;
      }
      el.lower.innerHTML = `<div class="tabs map-ph">
          <span class="map-sw${t.broken ? " broken" : ""}" style="--path:${t.color}"></span>
          <span class="map-ph-traj">${esc(t.trajectory)}</span>
          <span class="map-ph-name">${esc(t.path)}</span>
          ${badgeHtml(t)}${foldBtn}
          <span class="map-nav">
            <span class="map-at"></span>
            <button class="btn solo" data-whole>Whole path</button>
            <button class="btn solo" data-all>Choose a path</button>
            <button class="btn solo map-back" data-nav="-1" aria-label="Back" title="Back">${svgIcon("chevron")}</button>
            <button class="btn primary map-next" data-nav="1"><span>Start</span>${svgIcon("chevron")}</button>
          </span>
        </div>
        <div class="body map-path">${edgesHtml(t)}${proofsHtml(t)}</div>`;
      markStep(t);
      foldLower();
      el.lower.querySelector("[data-whole]").addEventListener("click", () => goToStep(t, -1));
      el.lower
        .querySelectorAll("[data-nav]")
        .forEach((b) => b.addEventListener("click", () => mapGo(+b.dataset.nav)));
      // the paths are listed in this panel on a phone: a folded one opens to show them, before
      // the map is fitted to the room it leaves
      el.lower.querySelector("[data-all]").addEventListener("click", () => {
        state.lowerShut.map = false;
        focusTrajectory(null, trajs);
      });
      el.lower.querySelectorAll(".map-er").forEach((row) => {
        const go = () => goToStep(t, +row.dataset.step);
        row.addEventListener("click", go);
        row.addEventListener("keydown", (e) => e.key === "Enter" && go());
        const light = () => lightStep(t, +row.dataset.step);
        row.addEventListener("mouseenter", light);
        row.addEventListener("mouseleave", restStep);
        row.addEventListener("focus", light);
        row.addEventListener("blur", restStep);
      });
      // a proof's record: its code, or a snapshot's state, in a popover — never another tab
      el.lower.querySelectorAll(".map-e").forEach((b) =>
        b.addEventListener("click", (ev) => {
          const p = t.proofs[+b.closest(".map-proof").dataset.proof];
          toggleEvidence(p, p.evidence[+b.dataset.e], ev);
        })
      );
      el.lower.querySelectorAll("[data-checked]").forEach((b) =>
        b.addEventListener("click", () => {
          setView("flow");
          flowTo(flowNode(b.dataset.checked));
        })
      );
    }
    /** The steps that checked a path in this run, each once. */
    function checkedIn(t) {
      const steps = t.proofs.map((p) => model.nodes.find((n) => n.v.path === p.node)?.parent);
      return [...new Set(steps)].filter((n) => n && n.depth);
    }

    /** What proved a path in this run: each proof's records, and where both were written. */
    function proofsHtml(t) {
      // only what was checked: each assertion's or snapshot's words, a link to the action that made it
      const evidenceHtml = (e, j) =>
        e.assert !== undefined
          ? `<button class="map-e ${e.passed ? "ok" : "bad"}" data-e="${j}" data-node="${esc(e.node)}"><span class="map-e-ic">${e.passed ? "⊨" : "⊭"}</span>${esc(e.assert)}</button>`
          : `<button class="map-e" data-e="${j}" data-node="${esc(e.node)}"><span class="map-e-ic">${svgIcon("camera")}</span>${esc(e.snapshot)}</button>`;
      if (!t.proofs.length)
        return `<div class="map-proofs"><div class="muted">Not proven in this run.</div></div>`;
      return `<div class="map-proofs">${t.proofs
        .map(
          (p, i) =>
            `<div class="map-proof" data-proof="${i}">${p.evidence.map(evidenceHtml).join("")}</div>`
        )
        .join("")}${checkedIn(t)
        .map(
          (n) =>
            `<button class="linkish map-checked" data-checked="${esc(n.id)}" title="Go to this step in the flow">Checked in “${esc(words.title(n))}”</button>`
        )
        .join("")}</div>`;
    }

    /**
     * A landmark's tooltip: what it is, where it stands, and the code it is. The panel of a focused
     * landmark says the same: the paths through it are lit on the map, not listed.
     */
    function mapNodeTip(n) {
      const s = n.spec;
      const where =
        s.placements.length > 1
          ? `in ${s.placements.map(esc).join(", ")}`
          : n.group.platform
            ? `in ${esc(n.group.name)}`
            : "outside every boundary";
      const code = s.code
        ? `<div class="map-tip-code"><span class="mono">${esc(symbolLine(s))}</span><span class="mono muted">${esc(relOf(s.code.site))}:${s.code.line}</span></div>`
        : "";
      // its own facts (`meta`), a row each, as a boundary's are
      const facts = Object.entries(s.meta || {})
        .map(
          ([k, v]) =>
            `<div class="map-tip-row"><span class="muted">${esc(propLabel(k))}</span><span>${esc(v)}</span></div>`
        )
        .join("");
      const kind = kindWord(s);
      return `<div class="tt">${esc(s.label)}</div>
        <div class="tmeta"><span>${esc(kind)}</span><span class="sep">·</span><span>${where}</span></div>
        ${s.description ? `<div class="summary">${esc(s.description)}</div>` : ""}
        ${facts}
        ${code}`;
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
            `<div class="map-er" data-step="${i}" tabindex="0" role="button"><span class="map-n" style="background:${t.color};color:${inkOn(t.color)}">${e.no ?? i + 1}</span><span>${copyLabel(e.from)}<span class="map-arrow"> → </span>${copyLabel(e.to)}${e.label ? ` <span class="muted">· ${esc(e.label)}</span>` : ""}</span></div>`
        )
        .join("")}</div>`;
    }

    /** Zoom to `b`, in the part of the view left by `room`: pixels to keep free at its edges. */
    function fitMap(instant, b = mapBounds, maxK = 1.6, room = null) {
      const svg = d3.select(el.map).select("svg");
      if (svg.empty() || !b) return;
      mapBefore = null;
      const w = el.map.clientWidth;
      const free = room ||
        (phone.matches && { top: 20, bottom: 20, side: 6 }) || {
          top: el.map.clientHeight * 0.09,
          bottom: el.map.clientHeight * 0.09,
          side: w * 0.09,
        };
      const h = Math.max(40, el.map.clientHeight - free.top - free.bottom);
      const fit = Math.min((w - 2 * free.side) / (b.x1 - b.x0), h / (b.y1 - b.y0));
      const k = Math.min(maxK, Math.max(0.01, fit));
      const t = d3.zoomIdentity
        .translate(w / 2 - (k * (b.x0 + b.x1)) / 2, free.top + h / 2 - (k * (b.y0 + b.y1)) / 2)
        .scale(k);
      (instant ? svg : svg.transition().duration(250)).call(mapZoom.transform, t);
    }

    // ── selection + details ──
    // On a narrow page the details panel is a sheet over the graph, opened by a selection or its
    // button. On a wide one it stands beside the graph: always, but in the flow, where the run's
    // own text says the same, only once a step is picked.
    const narrow = window.matchMedia("(max-width: 1100px)");
    const phone = window.matchMedia("(max-width: 700px), (max-height: 560px)");
    function showDetails(open) {
      el.details.classList.toggle("open", open);
      app.classList.toggle("with-details", open);
      if (open) hideTip();
      else flowBack();
    }
    el.details.addEventListener("click", (ev) => {
      if (ev.target.closest("[data-close-details]")) showDetails(false);
    });
    app.querySelector("#details-btn").addEventListener("click", () => showDetails(true));
    const closeBtn = `<button class="icon-btn details-close" data-close-details aria-label="Close">${svgIcon("close")}</button>`;
    /** Selects a step of the flow. An act has no details of its own: they are its action's. */
    function selectStep(n) {
      if (!n.act) select(n.id);
      else {
        state.pin = n.start;
        select(n.parent.id, n.act.op === "emit" ? "events" : "links", n.id);
      }
      // the panel that just opened may lie where its card was
      const p = !narrow.matches && flowView.pos.get(n.id);
      if (!p) return;
      const t = d3.zoomTransform(flowView.svg.node());
      const over = (p.x + FLOW.CW) * t.k + t.x - (flowView.canvas.clientWidth - 20);
      if (over <= 0) return syncFlowHeads();
      const to = clampFlow(t.x - over, t.y, t.k);
      flowSlid = { from: flowSlid ? flowSlid.from : t.x, to: to.x, k: t.k };
      glideFlow(to);
    }
    /** The panel is shut: back to where the flow stood before it, unless it was moved sideways since. */
    function flowBack() {
      if (!flowSlid) return;
      const t = d3.zoomTransform(flowView.svg.node());
      if (Math.abs(t.x - flowSlid.to) < 1 && t.k === flowSlid.k)
        glideFlow(clampFlow(flowSlid.from, t.y, t.k));
      flowSlid = null;
    }
    function select(id, tab, act) {
      state.selected = id;
      state.act = act || null;
      if (tab) state.detailOpen.add(tab);
      el.tree
        .querySelectorAll(".row")
        .forEach((r) => r.classList.toggle("selected", r.dataset.id === id));
      if (chartSvg) {
        chartSvg.selectAll("rect.bar").classed("selected", (n) => n.id === id);
        chartSvg.selectAll("g.r").classed("sel", (n) => n.id === id);
        if (state.view === "timeline") drawRows(xz());
        const n = model.byId.get(id);
        const x = xz();
        if (n && state.view === "timeline" && (x(n.end) < 0 || x(n.start) > W)) {
          const k = state.zoom.k;
          const mid = baseX((n.start + n.end) / 2);
          chartSvg
            .transition()
            .duration(250)
            .call(chartZoom.transform, d3.zoomIdentity.translate(W / 2 - k * mid, 0).scale(k));
        }
      }
      d3.select(el.flow)
        .selectAll("g.flow-card")
        .classed("selected", (n) => n.id === id || n.id === act);
      renderDetails();
      showDetails(true);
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
        if (g.node) flowTo(g.node);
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
    /** An action's icon, name and status: the head of the details panel and of its popover. */
    function whoHtml(n) {
      const color = colorOf(n);
      return `<div class="who">
          <span class="icon" style="color:${color};background:${alpha(color, 0.16)}">${svgIcon(iconOf(n))}</span>
          <span class="who-t">
            <span class="nm" title="${esc(n.name)}">${esc(displayName(n))}</span>
            <span class="who-st ${lookOf(n)}" title="${esc(statusText(n))}"><span class="dot ${lookOf(n)}"></span>${lookOf(n) === "ok" ? "" : `${esc(statusText(n))} · `}${fmtDur(n.duration)}</span>
          </span>
        </div>`;
    }

    function renderDetails() {
      el.details.classList.toggle("map-panel", state.view === "map");
      if (state.view === "map") return renderPathList(trajectoriesOf());
      const n = model.byId.get(state.selected) || model.root;
      const call = callOf(n);
      el.details.innerHTML = `
        <div class="dh">Action details${closeBtn}</div>
        ${whoHtml(n)}
        <div class="scroll">
          ${call ? `<div class="tcall who-call">${callHtml(n, call)}</div>` : ""}
          <div class="kv">
            ${isProof(n.v) ? proofRows(n.v.proof) : ""}
            ${n.v.description ? descriptionRows(n.v.description) : ""}
            ${n.v.tags.length ? `<div class="k">Tags</div><div class="v">${chipsHtml(n.v.tags, Infinity, 40)}</div>` : ""}
            ${n.v.mcp ? `<div class="k">MCP</div><div class="v"><span class="badge-inline">${esc(n.v.mcp.mode)}</span></div>` : ""}
          </div>
          ${actTimelineHtml(n)}
          ${actLogsHtml(n)}
          ${
            userSite(n)
              ? `<div class="d-foot"><span class="muted">${siteLabel(n)}</span>
              <span class="defined-name" title="${esc(sourceOf(n))}">${esc(basename(sourceOf(n)))}</span>
              <button class="icon-btn" data-copy-source aria-label="Copy relative path">${svgIcon("copy")}</button>
              ${hasPopup(n) ? `<button class="icon-btn" data-show-code aria-label="Show source">${svgIcon("code")}</button>` : ""}
            </div>`
              : ""
          }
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
      wireCodeSearch(el.details);
    }

    /** A proof node's facts: the trajectory and path it proved, whether it held, its evidence. */
    function proofRows(pr) {
      const ev = pr.evidence
        .map((e) =>
          e.assert !== undefined
            ? `<div class="proof-e ${e.passed ? "ok" : "bad"}">${e.passed ? "⊨" : "⊭"} ${esc(e.assert)}</div>`
            : `<div class="proof-e">${svgIcon("camera", ' width="12" height="12"')} ${esc(e.snapshot)}</div>`
        )
        .join("");
      return `<div class="k">Trajectory</div><div class="v">${esc(pr.trajectory)}</div>
        <div class="k">Path</div><div class="v">${esc(pr.path)}</div>
        <div class="k">Result</div><div class="v"><span class="dot ${pr.ok ? "ok" : "failed"}"></span> ${pr.ok ? "held" : "an assert failed"}</div>
        <div class="k">Evidence</div><div class="v">${ev}</div>
        ${runMap && state.view !== "map" ? `<div class="k"></div><div class="v"><button class="linkish" data-map-path="${esc(`${pr.trajectory} · ${pr.path}`)}">${svgIcon("map", ' width="14" height="14"')}Show path on map</button></div>` : ""}`;
    }

    /**
     * What an action did, as one timeline: what it was called with, then everything it recorded
     * in the order it happened (events, asserts, snapshots, links, errors), then what it returned.
     */
    function actTimelineHtml(n) {
      const rows = [];
      const add = (t, html) => rows.push({ t: t ?? n.end, html, i: rows.length });
      const shown = new Set();
      for (const i of n.entries) {
        if (i.kind === "info" || i.kind === "link" || i.kind === "error") continue;
        // the first and last stops already say it launched and how it ended
        if (i.kind === "lifecycle" && /^(launched|done\b)/.test(i.e.message)) continue;
        if (i.gallery) {
          shown.add(i.gallery);
          add(i.t, tlRow(i.t - n.start, "shot", shotHtml(i.gallery, n), "camera", "--text-2"));
        } else add(i.t, tlEntry(i, n));
      }
      for (const g of model.gallery)
        if (g.node === n && !shown.has(g))
          add(g.t, tlRow((g.t ?? n.end) - n.start, "shot", shotHtml(g, n), "camera", "--text-2"));
      // the actions it called, when each started; waiting for one to be done says nothing more
      for (const c of n.children) {
        const bad = c.status === "failed" || c.status === "cancelled";
        const name = `<b>${esc(displayName(c))}</b>`;
        const text =
          c.v.kind === "proof"
            ? `${bad ? "not proved" : "proved"} ${name}`
            : `→ ${name} · ${fmtDur(c.duration)}${bad ? ` · ${c.status}` : ""}`;
        add(
          c.start,
          tlRow(
            c.start - n.start,
            `ev call${bad ? " fail" : ""}`,
            `<span class="m">${text}</span>`,
            iconOf(c) || "play",
            bad ? "--fail" : colorOf(c),
            ` data-child="${esc(c.id)}"`
          )
        );
      }
      // waiting for a called action to be done, on either end, repeats the call
      const quiet = (l) =>
        l.op === "once" && l.key === "done" && l.outcome === "fired" && l.to.parent === l.from;
      for (const r of linkRows(
        n,
        model.links.filter((l) => (l.from === n || l.to === n) && !quiet(l))
      ))
        add(r.t, r.html);
      // failed asserts are entries already; failures and error output come from the errors
      for (const e of model.errors.filter((e) => e.node === n && e.type !== "assert")) {
        const kind = e.type === "output" ? "Error output" : "Failure";
        add(
          e.t,
          tlRow(
            e.t - n.start,
            `err ${e.type}`,
            `<div class="tl-h">${esc(kind)}</div><pre class="code err-text">${esc(e.text)}</pre>`,
            e.type === "output" ? "terminal" : "x",
            "--fail"
          )
        );
      }
      rows.sort((a, b) => a.t - b.t || a.i - b.i);
      const params = schemaFields(n.v.inputSchema);
      const start =
        hasArgs(n) || params.length
          ? tlRow(
              0,
              "start",
              `<div class="tl-h">Called with</div>${params.length ? `<div class="params">${params.map(paramHtml).join("")}</div>` : ""}${hasArgs(n) ? `<div class="code-box">${argsHtml(n)}</div>` : ""}`,
              "play",
              "--accent"
            )
          : tlRow(
              0,
              "start",
              '<div class="tl-h">Started <span class="muted">· no arguments</span></div>',
              "play",
              "--accent"
            );
      const endWord =
        n.status === "failed" ? "Failed" : n.status === "cancelled" ? "Cancelled" : "Returned";
      const endColor =
        n.status === "failed" ? "--fail" : n.status === "cancelled" ? "--cancel" : "--ok";
      const end = tlRow(
        n.duration,
        `end ${n.status}`,
        hasValue(n)
          ? `<div class="tl-h">${endWord}</div><div class="code-box">${valueHtml(n)}</div>`
          : `<div class="tl-h">${n.status === "ok" ? "Done" : endWord}</div>`,
        n.status === "ok" ? "check" : n.status === "cancelled" ? "stop" : "x",
        endColor
      );
      return `<ol class="tl">${start}${rows.map((r) => r.html).join("")}${end}</ol>`;
    }
    /** One stop on an action's timeline: when (from the action's start), a dot, and what. */
    function tlRow(dt, cls, body, icon, color, attrs = "") {
      const c = color.startsWith("--") ? css(color) : color;
      return `<li class="tl-i ${cls}"${attrs}>
          <span class="tl-t">${fmtRel(Math.max(0, dt))}</span>
          <span class="tl-dot" style="background:${alpha(c, 0.18)};color:${c}">${svgIcon(icon)}</span>
          <div class="tl-b">${body}</div>
        </li>`;
    }
    function tlEntry(i, n) {
      const mk = MARK[i.kind] || MARK.event;
      const text = i.kind === "lifecycle" ? i.e.message : i.label;
      return tlRow(
        i.t - n.start,
        `ev ${i.kind}`,
        `<span class="m" title="${esc(i.e.message)}">${esc(truncate(text, 140))}</span>`,
        mk.icon,
        mk.color,
        ` data-item="${i.idx}"`
      );
    }
    /** An action's log lines: many, so they stay folded under the timeline. */
    function actLogsHtml(n) {
      const logs = n.entries.filter((i) => i.kind === "info" || i.kind === "error");
      if (!logs.length && !n.v.logFile) return "";
      const open = state.detailOpen.has("logs");
      return `<details class="acc-sec logs" data-sec="logs" ${open ? "open" : ""}>
          <summary class="acc-h">${svgIcon("chevron")}<span>Logs</span><span class="acc-n">${logs.length}</span></summary>
          <div class="acc-b">${n.v.logFile ? `<div class="acc-file">${svgIcon("file", ' width="14" height="14"')}<a href="${esc(fileUrl(n.v.logFile))}" target="_blank" rel="noopener" title="${esc(n.v.logFile)}">${esc(basename(n.v.logFile))}</a></div>` : ""}${logs.length ? `<div class="code-box logs-box"><div class="cp-code">${logs.map((i) => `<div class="cl${i.kind === "error" ? " err" : ""}"><span class="ln">${esc(fmtRel(i.t - n.start))}</span><span class="lc">${esc(i.e.message)}</span></div>`).join("")}</div></div>` : ""}</div>
        </details>`;
    }

    /**
     * The details panel's links: what `n` did to other actions and what they did to it. Ref
     * calls fold into one row per (other action, method), with a count and their total time.
     */
    function linkRows(n, lks) {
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
      return rows.map(({ l, n: count, ms }) => {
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
        return {
          t: l.t,
          html: tlRow(
            l.t - n.start,
            "ev link",
            `<span class="m">${out ? "→ " : "← "}${text}</span>`,
            l.op === "cancel" ? "stop" : l.op === "once" ? "pulse" : "code",
            l.op === "cancel" ? "--cancel" : color,
            ` data-link="${model.links.indexOf(l)}"`
          ),
        };
      });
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
      root.querySelectorAll("[data-gallery]").forEach((t) =>
        t.addEventListener("click", (ev) => {
          ev.stopPropagation(); // a thumb sits in a row that opens the same item
          openGallery(model.gallery[+t.dataset.gallery]);
        })
      );
      root
        .querySelectorAll("[data-link]")
        .forEach((t) => t.addEventListener("click", () => setPin(model.links[+t.dataset.link].t)));
      root
        .querySelectorAll("[data-item]")
        .forEach((t) => t.addEventListener("click", () => openItem(model.items[+t.dataset.item])));
      root.querySelectorAll("[data-child]").forEach((t) =>
        t.addEventListener("click", () => {
          const c = model.byId.get(t.dataset.child);
          if (!c) return;
          revealRow(c);
          select(c.id);
        })
      );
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
    /**
     * The bottom panel's first tab: Errors when something failed, else the one picked last time,
     * else Assertions — on a green run, the summary worth reading.
     */
    function firstTab() {
      if (seriousCount()) return "errors";
      let saved = null;
      try {
        saved = localStorage.getItem("omkit-report-lower-tab");
      } catch {}
      return LOWER_TABS.includes(saved) ? saved : model.asserts.length ? "asserts" : "logs";
    }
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
    /** What the run warns of: not an error, so counted and listed apart from them. */
    const warnings = model.data.warnings || [];
    function warningsHtml() {
      const list = warnings.filter((w) => matches(w));
      if (!list.length) return "";
      return `<div class="err-sec warning"><div class="err-sec-h">${svgIcon("alert")}Warnings <span class="muted">${list.length}</span></div>${list.map((w) => `<div class="err-warning" role="note">${esc(w)}</div>`).join("")}</div>`;
    }
    function errorsHtml() {
      if (!model.errors.length && !warnings.length)
        return '<div class="muted">No errors: nothing failed, no assertion failed, and nothing wrote error output.</div>';
      if (!model.errors.length)
        return warningsHtml() || '<div class="muted">Nothing matches.</div>';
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
        if (type === "output" && state.errFilter !== "output") {
          const open = state.errOutputOpen;
          return `<div class="err-sec output"><button class="err-sec-h fold" data-err-output aria-expanded="${open}"><span class="twist ${open ? "open" : ""}">${svgIcon("chevron")}</span>${svgIcon(icon)}${label} <span class="muted">${list.length}</span></button>${open ? list.map(errEntryHtml).join("") : ""}</div>`;
        }
        return `<div class="err-sec"><div class="err-sec-h">${svgIcon(icon)}${label} <span class="muted">${list.length}</span></div>${list.map(errEntryHtml).join("")}</div>`;
      }).join("");
      return `<div class="err-bar"><div class="segs">${seg}</div>
          <button class="btn solo small ${state.errHl ? "active" : ""}" data-err-hl>${svgIcon("locate")}Highlight in graphs</button></div>
        ${warningsHtml() + sections || '<div class="muted">Nothing matches.</div>'}`;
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
      const outFold = body.querySelector("[data-err-output]");
      if (outFold)
        outFold.addEventListener("click", () => {
          state.errOutputOpen = !state.errOutputOpen;
          refreshErrors();
        });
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
      state.lowerShut[lowerKind()] = false;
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
    const foldBtn = `<button class="icon-btn lower-fold" data-fold>${svgIcon("chevron")}</button>`;
    const lowerKind = () => (state.view in state.lowerShut ? state.view : "rest");
    /**
     * Fold the bottom panel to its heading or open it. The flow shows it folded on any screen; the
     * other tabs only on a phone, short of room.
     */
    function foldLower(shut) {
      const kind = lowerKind();
      if (shut !== undefined) state.lowerShut[kind] = shut;
      const now = state.lowerShut[kind];
      el.lower.classList.toggle("shut", now);
      const b = el.lower.querySelector("[data-fold]");
      if (!b) return;
      b.setAttribute("aria-expanded", String(!now));
      b.setAttribute("aria-label", now ? "Open the panel" : "Fold the panel");
    }
    el.lower.addEventListener("click", (ev) => {
      if (!ev.target.closest("[data-fold]")) return;
      foldLower(!el.lower.classList.contains("shut"));
      if (state.view !== "map") return;
      // the map has another height now: fit what it was showing to it
      const t = trajectoriesOf().find((x) => x.name === state.trajFocus);
      if (t) goToStep(t, state.mapStep);
      else fitMap();
    });
    function renderLower() {
      if (state.view === "map") return renderPath(trajectoriesOf());
      // by how often they are needed: what went wrong, the proof, then the record
      const serious = seriousCount();
      const output = model.errors.length - serious;
      const failed = model.asserts.filter((i) => i.kind === "fail").length;
      const count = (n, cls = "") => (n ? ` <span class="tab-count ${cls}">${n}</span>` : "");
      const tabs = [
        [
          "errors",
          `Errors${count(serious, "bad")}${count(warnings.length, "warn")}${output ? ` <span class="muted tab-more">+${output} output</span>` : ""}`,
        ],
        [
          "asserts",
          `Assertions${failed ? count(`${failed} failed`, "bad") : count(model.asserts.length)}`,
        ],
        ["logs", "Logs"],
        ["events", "Events"],
        ["snapshots", `Snapshots${count(model.gallery.length)}`],
      ];
      el.lower.innerHTML = `<div class="tabs">${tabs
        .map(
          ([k, l]) =>
            `<button class="tab ${state.lowerTab === k ? "active" : ""}" data-tab="${k}">${l}</button>`
        )
        .join(
          ""
        )}<span class="spacer"></span><input class="filter" placeholder="Filter…" value="${esc(state.filter)}">${foldBtn}</div>
        <div class="body">${lowerBodyHtml()}</div>`;
      el.lower.querySelectorAll(".tab").forEach((b) =>
        b.addEventListener("click", () => {
          state.lowerTab = b.dataset.tab;
          state.lowerShut[lowerKind()] = false;
          try {
            localStorage.setItem("omkit-report-lower-tab", state.lowerTab);
          } catch {}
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
      foldLower();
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
      // the failed assertions first; each group keeps its time order
      if (tab === "asserts")
        rows.sort((a, b) => (b.i.kind === "fail") - (a.i.kind === "fail") || a.idx - b.idx);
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
            ? `<pre class="code">${esc(g.f.text)}</pre>${g.f.truncated ? `<div class="muted">The first ${fmtSize(g.f.text.length)} — the file holds the rest.</div>` : ""}`
            : `<div class="muted">Not embedded (${esc(g.f.omitted || "binary")}). Open it from the run folder.</div>`;
      } else {
        body = `<pre class="code">${esc(g.s.value !== undefined ? json(g.s.value) : g.s.text)}</pre>${g.s.truncated ? '<div class="muted">Truncated — the snapshot file holds the rest.</div>' : ""}`;
      }
      const sub = [
        g.t != null ? fmtRel(g.t) : null,
        g.type === "file" ? fmtSize(g.f.size) : "snapshot",
      ]
        .filter(Boolean)
        .join(" · ");
      const m = document.createElement("div");
      m.className = "modal";
      m.innerHTML = `<div class="box"><div class="mh"><span class="nm">${esc(g.name)} <span class="muted" style="font-weight:400">${esc(sub)}</span></span>
        ${actions}
        <a class="btn solo" href="${esc(fileUrl(pathOf))}" target="_blank" rel="noopener">${svgIcon("file")}Open</a>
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
      m.innerHTML = `<button data-a="theme">${svgIcon("sun", ' width="14" height="14"')} Toggle light / dark</button>
        <button data-a="data">${svgIcon("download", ' width="14" height="14"')} Download run data (JSON)</button>
        <button data-a="folder">${svgIcon("copy", ' width="14" height="14"')} Copy run folder path</button>
        <button data-a="expand">Expand all</button>
        <button data-a="collapse">Collapse all</button>
        <button data-a="quick">${state.quickRows ? "Quick steps as ticks" : "Quick steps as rows"}</button>`;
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
        if (a === "quick") {
          state.quickRows = !state.quickRows;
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
      // its right edge under the button's, unless that would put it off the page
      const left = Math.min(r.right, window.innerWidth - 8) - m.offsetWidth;
      m.style.left = `${Math.max(8, left)}px`;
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
      if (n.act) return actTip(n);
      hovered = n; // the node `C` copies while its tooltip is up
      const v = n.v;
      const shown = n.depth === 0 ? model.data.name : displayName(n);
      const call = callOf(n);
      const meta = [
        `<span class="dot ${lookOf(n)}"></span>${esc(statusText(n))}`,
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
        ${n.idle && n.idle.why ? `<div class="summary">It printed: ${esc(truncate(firstLine(n.idle.why), 160))}</div>` : ""}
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
      return mod
        ? { ...mod, start: mod.start || 1, from: c.from, to: c.to, scope: c.scope }
        : undefined;
    }
    /**
     * How the user's code launched `n`, read off the source at its call site: the variable it
     * was bound to and the callee — `page = chromePage(…)`. Sites carry a line but no column, so
     * of several calls on that line this takes the one named like the action (`intent` for an
     * intent). When none is, the code called it by another name, as with an action passed as a
     * parameter (`named(x, (a) => run(a))`), and the variable holding the action names it better.
     * An action a function made has no such variable: its first call stands as written. Null when
     * the site is library source.
     */
    function callExpr(n) {
      const site = n.v.calledAt;
      const c = site && !isLib(site) && codeOf(site);
      if (!c) return null;
      const at = Number((/:(\d+)$/.exec(site) || [])[1]);
      const lines = c.text.split("\n");
      const line = lines[at - c.start];
      if (line == null) return null;
      const calls = [
        ...line.matchAll(/(?:^|[^\w$.])([A-Za-z_$][\w$]*(?:\.[A-Za-z_$][\w$]*)*)\s*\(/g),
      ]
        .map((m) => ({ callee: m[1], index: m.index }))
        .filter(
          (x) =>
            !/^(if|for|while|switch|return|catch|function|await|typeof|new|async)$/.test(x.callee)
        );
      if (!calls.length) return null;
      const bound = (!n.v.kind && (model.data.code[n.v.definedAt] || {}).binding) || "";
      const names = isIntent(n.v) ? ["intent", "step"] : [bound];
      const named = calls.find((x) => names.includes(x.callee.split(".").pop()));
      const call = named || calls[0];
      const callee = named || !holdsAction(n, bound) ? call.callee : bound;
      // what the line assigns is the outer call's, not that of a call inside it
      const between = line.slice(call.index, calls[calls.length - 1].index);
      if (call !== calls[0] || (callee !== call.callee && between.includes("=>")))
        return { callee, bind: "" };
      const DECL = /\b(?:const|let|var)\s+([\w$]+|\{[^}]*\}|\[[^\]]*\])/;
      const prefix = line.slice(0, call.index);
      const prev = lines[at - c.start - 1] || "";
      const m =
        DECL.exec(prefix) ||
        /^\s*([\w$.]+)\s*=(?!=)/.exec(prefix) ||
        (/^\s*(?:await\s+)?$/.test(prefix) && /=\s*(?:await\s*)?$/.test(prev)
          ? DECL.exec(prev)
          : null);
      return { callee, bind: m ? m[1].replace(/\s+/g, " ") : "" };
    }
    /** Whether `name` is a variable holding `n`'s action itself: `const name = action(…)…`. */
    function holdsAction(n, name) {
      const c = name && codeOf(n.v.definedAt);
      if (!c) return false;
      const def = c.text.split("\n").slice(c.from - c.start, c.to - c.start + 1);
      return new RegExp(
        `(?<![\\w$])${name.replace(/[^\w]/g, "\\$&")}\\s*(?::[^=]+)?=\\s*action\\b`
      ).test(def.join("\n"));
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
      return `<div class="cp-tools">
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
    /**
     * Every code view in `root` gets a toolbar with a find box: its matches are marked, and the
     * current one is scrolled to inside the view, so the page around it stays where it was.
     */
    function wireCodeSearch(root) {
      root.querySelectorAll(".cp-code").forEach((code) => {
        if (code.dataset.cs) return;
        code.dataset.cs = "1";
        const box = code.closest(".code-box");
        let scroller = code.closest(".cp-body");
        let bar = code.previousElementSibling;
        if (!bar || !bar.classList.contains("cp-tools")) {
          bar = document.createElement("div");
          bar.className = "cp-tools";
          code.before(bar);
        }
        if (box) {
          // the toolbar stays on top; only the code under it scrolls
          scroller = document.createElement("div");
          scroller.className = "cb-scroll";
          code.before(scroller);
          scroller.append(code);
          box.prepend(bar);
        } else if (scroller) {
          scroller.before(bar);
        } else return;
        // only source is code; logs and values are found as what they are
        const what = code.closest(".logs-box")
          ? "Find in logs"
          : code.closest(".code-pop")
            ? "Find in code"
            : "Find";
        bar.insertAdjacentHTML(
          "afterbegin",
          `<label class="cs">${svgIcon("search")}<input type="search" placeholder="${what}" spellcheck="false" aria-label="${what}"><span class="cs-n"></span><button class="icon-btn" data-cs="-1" aria-label="Previous match" disabled>${svgIcon("up")}</button><button class="icon-btn" data-cs="1" aria-label="Next match" disabled>${svgIcon("down")}</button></label>`
        );
        searchCode(code, scroller, bar);
      });
    }
    function searchCode(code, scroller, bar) {
      const input = bar.querySelector(".cs input");
      const count = bar.querySelector(".cs-n");
      const btns = bar.querySelectorAll("[data-cs]");
      const lines = [...code.querySelectorAll(".cl .lc")];
      const orig = lines.map((l) => l.innerHTML);
      let hits = [];
      let cur = -1;
      const run = () => {
        lines.forEach((l, i) => {
          if (l.dataset.hit) {
            l.innerHTML = orig[i];
            delete l.dataset.hit;
          }
        });
        hits = [];
        cur = -1;
        const q = input.value.toLowerCase();
        if (q) {
          lines.forEach((l) => {
            const t = l.textContent.toLowerCase();
            const ranges = [];
            for (let at = t.indexOf(q); at >= 0; at = t.indexOf(q, at + q.length))
              ranges.push([at, at + q.length]);
            if (!ranges.length) return;
            l.dataset.hit = "1";
            hits.push(...markRanges(l, ranges));
          });
        }
        count.textContent = !q ? "" : hits.length ? `${hits.length}` : "No match";
        count.classList.toggle("none", !!q && !hits.length);
        btns.forEach((b) => (b.disabled = hits.length < 2));
        if (hits.length) go(1);
      };
      const go = (d) => {
        if (!hits.length) return;
        if (cur >= 0) hits[cur].forEach((m) => m.classList.remove("cur"));
        cur = (cur + d + hits.length) % hits.length;
        hits[cur].forEach((m) => m.classList.add("cur"));
        count.textContent = `${cur + 1} / ${hits.length}`;
        const m = hits[cur][0].getBoundingClientRect();
        const r = scroller.getBoundingClientRect();
        scroller.scrollTop += m.top - r.top - r.height / 2 + m.height / 2;
        const gutter = 56;
        if (m.left < r.left + gutter || m.right > r.right - 16)
          scroller.scrollLeft += m.left - r.left - gutter - 24;
        hits[cur][0].scrollIntoView({ block: "nearest", inline: "nearest" });
      };
      let timer = 0;
      input.addEventListener("input", () => {
        clearTimeout(timer);
        timer = setTimeout(run, 80);
      });
      input.addEventListener("keydown", (e) => {
        if (e.key === "Enter") {
          e.preventDefault();
          clearTimeout(timer);
          if (!hits.length && input.value) run();
          else go(e.shiftKey ? -1 : 1);
        } else if (e.key === "Escape" && input.value) {
          e.stopPropagation();
          input.value = "";
          run();
        }
      });
      btns.forEach((b) => b.addEventListener("click", () => go(Number(b.dataset.cs))));
    }
    /** Wraps each [start, end) of `el`'s text in a mark, across its token spans: one array a match. */
    function markRanges(el, ranges) {
      const nodes = [];
      const walk = document.createTreeWalker(el, NodeFilter.SHOW_TEXT);
      for (let off = 0, t; (t = walk.nextNode()); off += t.length)
        nodes.push({ t, off, len: t.length });
      const out = [];
      // back to front, so a split never moves text an earlier match still points into
      for (let r = ranges.length - 1; r >= 0; r--) {
        const [s, e] = ranges[r];
        const marks = [];
        for (let k = nodes.length - 1; k >= 0; k--) {
          const { t, off, len } = nodes[k];
          if (off >= e || off + len <= s) continue;
          const a = Math.max(s, off) - off;
          const b = Math.min(e, off + len) - off;
          if (b < t.length) t.splitText(b);
          const mid = a > 0 ? t.splitText(a) : t;
          const mark = document.createElement("mark");
          mark.className = "cs-hit";
          mid.before(mark);
          mark.append(mid);
          marks.unshift(mark);
        }
        out.unshift(marks);
      }
      return out;
    }
    /**
     * The code around `site`: its line marked, its statement shaded, and with `scoped` the code it
     * runs inside (the `intent(…)` or action around an assert) shaded lighter.
     */
    function codeHtml(site, scoped) {
      const c = codeOf(site);
      const line = Number((/:(\d+)(?::\d+)?$/.exec(site) || [])[1]);
      const sc = scoped && c.scope;
      const lines = highlight(c.text).map((html, i) => {
        const ln = c.start + i;
        const cls =
          ln === line
            ? " at"
            : ln >= c.from && ln <= c.to
              ? " in"
              : sc && ln >= sc[0] && ln <= sc[1]
                ? " sc"
                : "";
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
    /** The popover on the whole file holding `site`, scrolled to it. */
    function openFile(n, site, ev) {
      if (codeFor === n.id) return closeCode();
      const tab = codeTabs(n).find((t) => t.site === site);
      if (tab) return toggleCode(n, ev, tab.key);
      // its steps are called from a file of their own: the code of the first one there
      const k = stepsOf(n).find((s) => s.v.calledAt === site);
      if (k) toggleCode(k, ev, (codeTabs(k).find((t) => t.site === site) || {}).key);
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
          <button class="icon-btn" data-a="copy" aria-label="Copy path">${svgIcon("copy")}</button>`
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
      wireCodeSearch(codeEl);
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
    // Whether a finger is in use: what the device says it can do is wrong on some phones, and a
    // laptop may have both. A tap reports a hover too, but nothing ever reports its end.
    let finger = window.matchMedia("(hover: none)").matches;
    // touched itself: it must outlast the "left it" of what it is about, or the tap lands below it
    let tipHeld = false;
    const sense = (ev) => {
      finger = ev.pointerType === "touch";
      if (!finger) tipHeld = false;
      else if (ev.type === "pointerdown") {
        tipHeld = tip.contains(ev.target);
        if (!tipHeld) hideTip();
      }
    };
    document.addEventListener("pointerover", sense, true);
    document.addEventListener("pointerdown", sense, true);
    const closeTipBtn = `<button class="icon-btn tip-close" data-tip-close aria-label="Close">${svgIcon("close")}</button>`;
    tip.addEventListener("click", (ev) => {
      if (!ev.target.closest("[data-tip-close]")) return;
      tipHeld = false;
      hideTip();
      if (state.view === "map") restStep();
    });
    // what a tap on these opens says it all: a tooltip would only lie over that
    const OPENS =
      "button, a, .row, .bar, .mark, .mark-label, .code-btn, .flow-card, .flow-fold, .flow-stop, .shot, .map-node, .map-blabel";
    function showTip(ev, html, wide, delay) {
      if (finger && ev.target.closest?.(OPENS)) return;
      clearTimeout(tipTimer);
      lastEv = ev;
      const open = () => {
        tip.innerHTML = finger ? closeTipBtn + html : html;
        tip.classList.toggle("pinned", finger);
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
      tip.style.left = `${Math.max(8, Math.min(x, window.innerWidth - r.width - 8))}px`;
      tip.style.top = `${Math.max(8, y)}px`;
    }
    function hideTip() {
      if (tipHeld) return;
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
      // Ctrl+F in an open code popover goes to its own find box
      if ((e.ctrlKey || e.metaKey) && e.key === "f" && codeFor) {
        const find = codeEl.querySelector(".cs input");
        if (find) {
          e.preventDefault();
          find.focus();
          find.select();
          return;
        }
      }
      if (e.key === "Escape") showDetails(false);
      if (e.target.closest && e.target.closest("input")) return;
      // the Map tab steps through the picked path: →/↓ on, ←/↑ back
      if (state.view === "map" && runMap && /^Arrow(Right|Left|Down|Up)$/.test(e.key)) {
        e.preventDefault();
        return mapGo(e.key === "ArrowRight" || e.key === "ArrowDown" ? 1 : -1);
      }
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

    setView("flow");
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
    const warned = (model.data.warnings || []).length;
    const warns = warned
      ? `<span class="sep">•</span><button class="linkish warn" id="go-warnings" title="Open the Errors tab, where it is told">${warned} warning${warned > 1 ? "s" : ""}</button>`
      : "";
    return `
      <header class="top">
        <div class="titles">
          <div class="kicker"><span>Local automation run</span><span class="sep">·</span><a class="npm-link" href="${NPM_URL}" target="_blank" rel="noopener" title="omkit, the tool that ran it, on npm">${NPM_LOGO}omkit</a></div>
          <div class="title-row">
            <h1 title="${esc(model.data.folder)}">Run: ${esc(model.data.name)}</h1>
            <button class="info-btn" id="om-info" aria-label="What is this page?" title="What is this page?" aria-expanded="false" aria-controls="about">${svgIcon("info")}</button>
          </div>
          <div class="meta"><span class="dot ${ok ? "ok" : "failed"}"></span><span>${ok ? "passed" : "failed"}</span>
            <span class="sep">•</span><span>${fmtDate(run.startedAt)}</span>
            <span class="sep">•</span><span title="body ${fmtDur(run.duration)} · record ${fmtDur(model.span)}">${fmtDur(run.duration)}</span>
            <span class="sep">•</span><span>${assertText}</span>${fails}${warns}
          </div>
          ${(model.data.banners || []).map((b) => `<div class="redaction-banner" role="note">${esc(b)}</div>`).join("")}
        </div>
        <div class="btn-group">
          <button class="btn active" data-view="flow" title="What the run did, step by step">${svgIcon("flow")}<span class="lbl">Flow</span></button>
          ${run.map ? `<button class="btn" data-view="map" title="The product, and the paths through it this run proved">${svgIcon("map")}<span class="lbl">Map</span></button>` : ""}
          <button class="btn" data-view="timeline" title="When each step ran">${svgIcon("timeline")}<span class="lbl">Timeline</span></button>
        </div>
        <div class="btn-group zoom-group">
          <button class="btn" id="zout" title="Zoom out (-)">${svgIcon("zoomOut")}</button>
          <button class="btn" id="zin" title="Zoom in (+)">${svgIcon("zoomIn")}</button>
          <button class="btn" id="fit" title="Fit (0)">${svgIcon("fit", ' class="ph-ico"')}<span class="lbl">Fit</span></button>
        </div>
        <button class="btn solo" id="more" title="More">${svgIcon("more")}</button>
      </header>
      <div class="about-pop" id="about" role="dialog" aria-label="What is this page?" hidden></div>
      <div class="main">
        <section class="card timeline" style="--tree-w:360px;--row-h:${ROW_H}px;position:relative">
          <div class="tl-head">
            <div class="cols"><div>Action / Event</div></div>
            <svg class="axis"></svg>
            <button class="icon-btn tree-fold" id="tree-fold" aria-label="Hide the actions" title="Hide the actions">${svgIcon("chevron")}</button>
          </div>
          <div class="tl-body"><div class="tree"></div><div class="chart"></div></div>
          <div class="flow-view" hidden></div>
          <div class="map-view" hidden></div>
          <div class="diagram-view" hidden></div>
          <div class="view-switch btn-group" data-switch="flow" role="group" aria-label="Show the flow" hidden>
            <button class="btn" data-mode="read" title="What each step is for and what came of it, in words">Readable</button>
            <button class="btn" data-mode="code" title="The same steps, beside the code that ran them">Code</button>
          </div>
          <div class="view-switch btn-group" data-switch="map" role="group" aria-label="Show the path" hidden>
            <button class="btn" data-mode="map" title="The path across the whole product">Map</button>
            <button class="btn" data-mode="diagram" title="The path alone: who hands what to whom">Diagram</button>
          </div>
          <div class="tab-intro" id="tab-intro" role="note" hidden></div>
          <button class="info-btn legend-btn" id="legend-btn" aria-label="Legend" aria-expanded="false" title="Legend">${svgIcon("info")}</button>
          <button class="btn solo details-btn" id="details-btn">${svgIcon("info")}<span>Details</span></button>
          <div class="legend legend-pop" id="legend" hidden>
          <button class="icon-btn tip-close" data-legend-close aria-label="Close">${svgIcon("close")}</button>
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
  // ── what this page is, for someone who has never seen one ──
  const NPM_URL = "https://www.npmjs.com/package/omkit";
  const NPM_LOGO =
    '<svg class="npm-logo" viewBox="0 0 24 24" aria-hidden="true"><rect width="24" height="24" rx="3" fill="#CB3837"/><path d="M5 5h14v14h-3.5V8.5H12V19H5z" fill="#fff"/></svg>';
  /** Each tab in a word, a line on what it shows, and how to read it. */
  const TAB_INFO = {
    flow: {
      name: "Flow",
      kind: "the run, step by step",
      short:
        "What this run did, step by step: what each step was for, and what came of it. “Code” shows the same steps beside the code that ran them.",
      how: [
        "Read down the line: each numbered box is a step, in the order they started, with what it is for in words beside it.",
        "“+3” on a box opens the 3 steps inside it.",
        "Blue text leads somewhere: “Proves …” to that route through the product, a failure to the step that failed.",
        "Click a box for its details. Ctrl + wheel zooms, drag pans.",
      ],
    },
    map: {
      name: "Map",
      kind: "the product, and the paths through it",
      short:
        "The product as a map: its people, programs and data, by where they run. A path is one route across it; Start walks it.",
      how: [
        "Press Start to walk the path a step at a time, then Next.",
        "“Diagram” draws the path alone: who hands what to whom.",
        "“Choose a path” switches to another; each says whether this run proved it.",
        "Click a box on the map to see what it is.",
      ],
    },
    timeline: {
      name: "Timeline",
      kind: "when each step ran",
      short: "Every step on a clock: each bar runs from when the step started to when it finished.",
      how: [
        "Long bars took long; bars one above another ran at the same time.",
        "Click a bar for its details, its logs and the checks it made.",
        "Red marks a failure. Ctrl + wheel zooms, drag pans.",
      ],
    },
  };
  /** The ⓘ panel: what the page is, the tab you are on, the other tabs, and the words it uses. */
  function aboutHtml(model, view) {
    const d = model.root.v.description;
    const summary = d && d.summary ? String(d.summary).replace(/`/g, "") : "";
    const paths = (model.run.trajectories || []).length > 0;
    const tab = TAB_INFO[view];
    const tabs = Object.keys(TAB_INFO).filter((v) => v !== view && (v !== "map" || model.run.map));
    const words = [
      ["Om", "a script of automated steps, run with omkit. This page is one run of one."],
      ["Step", "one piece of work the run did. The code calls it an action."],
      ["Check", "something the run verified, which passed or failed (an assertion)."],
      ...(paths
        ? [
            ["Path", "one route through the product: who hands what to whom, start to end."],
            [
              "Proven",
              "a check in this run showed the path works. Broken: a check on it failed. Not proven: nothing checked it.",
            ],
          ]
        : []),
    ];
    return `<button class="icon-btn tip-close" data-about-close aria-label="Close">${svgIcon("close")}</button>
      <div class="ab-kicker">Local automation run</div>
      <h3>What is this page?</h3>
      <p>The record of one run of <b>${esc(model.data.name)}</b>: an automated script that ran on a developer's machine with omkit. It shows what the run did, what it checked, and whether it passed. It is a saved record: nothing on it is happening now.</p>
      ${summary ? `<p class="ab-om"><span>What this one checks</span>${esc(summary)}</p>` : ""}
      ${
        tab
          ? `<div class="ab-sec">This tab · ${tab.name}</div>
      <p>${esc(tab.short)}</p>
      <ul>${tab.how.map((x) => `<li>${esc(x)}</li>`).join("")}</ul>`
          : ""
      }
      <div class="ab-sec">The other tabs</div>
      <div class="ab-tabs">${tabs.map((v) => `<button data-about-view="${v}"><b>${TAB_INFO[v].name}</b><span>${esc(TAB_INFO[v].kind)}</span>${svgIcon("chevron")}</button>`).join("")}</div>
      <div class="ab-sec">Words it uses</div>
      <dl class="ab-words">${words.map(([w, x]) => `<dt>${w}</dt><dd>${esc(x)}</dd>`).join("")}</dl>
      <a class="ab-npm" href="${NPM_URL}" target="_blank" rel="noopener">${NPM_LOGO}<span><b>Made with omkit</b>A Node toolkit for the workflows around your code. See it on npm</span>${svgIcon("chevron")}</a>`;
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
    if (n.act && n.act.op === "cancel") return css("--cancel");
    if (n.v && n.v.kind === "proof") return css(n.v.proof && n.v.proof.ok ? "--ok" : "--fail");
    return hueOf(n);
  }
  /** The colour of the top-level action a node is under; neutral for the run itself. */
  function hueOf(n) {
    return css(n.branch < 0 ? "--part" : PALETTE[n.branch]);
  }
  /** How a node's status looks: its own, or `idle` when it ran none of its steps ({@link markIdle}). */
  function lookOf(n) {
    return n.idle ? "idle" : n.status;
  }
  /** …and in words. */
  function statusText(n) {
    if (n.v.cached) return "skipped, nothing changed";
    return n.idle ? "ran no steps" : n.status;
  }
  function statusVar(s) {
    if (s === "idle") return "--text-3";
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
  /** True for a `pollUntil` gate. It is named after its description, so only its file tells. */
  function isPoll(v) {
    return /[\\/]poll-until\.[jt]s\b/.test(v.definedAt || "");
  }
  /** What a node is, for a card's subtitle: the om, an intent, a prompt, a poll, or an action. */
  function nodeKind(n) {
    if (n.depth === 0) return "om";
    if (n.act)
      return { ref: "ref call", once: "wait", cancel: "cancel", emit: "emitted" }[n.act.op];
    if (promptOf(n)) return "prompt";
    if (isProof(n.v)) return "proof";
    if (isPoll(n.v)) return "poll";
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
    if (n.act) return { ref: "code", once: "clock", cancel: "stop", emit: "bolt" }[n.act.op];
    if (n.v.kind === "proof") return "proof";
    if (n.name === "prompt") return "chat";
    if (isPoll(n.v)) return "clock";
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
    const data = window.omkitData;
    delete window.omkitData;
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
