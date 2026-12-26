/* omkit run report — the run in words, for readers who don't read its code: what each step is
 * called, what it is for, and what came of it. Everything here comes from what the run recorded;
 * a step that says nothing of itself gets its name and its outcome, never a guess. It draws
 * nothing and touches no DOM. Plain script, loaded before report.js, which calls
 * `window.omkitWords(host)` once with the run's model. */
(function () {
  "use strict";

  window.omkitWords = function words({ model, promptOf, propLabel }) {
    const run = model.run;
    const cap = (s) => (s ? s.charAt(0).toUpperCase() + s.slice(1) : s);
    const plain = (s) => String(s).replace(/`/g, "");
    const plural = (n, w) => `${n} ${w}${n === 1 ? "" : "s"}`;
    const firstLine = (s) => plain(s).split("\n")[0].trim();
    const stepsOf = (n) => model.stepsBy.get(n.id) || [];
    const isProof = (n) => n.v.kind === "proof";
    const isIntent = (n) => n.v.kind === "intent" || n.v.kind === "step";

    // ── the paths this run checked: one is proven when every proof of it held ──
    const label = (trajectory, path) => {
      const t = (run.trajectories || []).find((x) => x.name === trajectory);
      return t && t.paths.length === 1 ? trajectory : `${trajectory}: ${path}`;
    };
    const paths = [];
    for (const t of run.trajectories || [])
      for (const p of t.paths) {
        const proofs = (run.proofs || []).filter(
          (x) => x.trajectory === t.name && x.path === p.name
        );
        if (proofs.length)
          paths.push({
            trajectory: t.name,
            path: p.name,
            name: `${t.name} · ${p.name}`, // as the Map tab names it
            label: label(t.name, p.name),
            ok: proofs.every((x) => x.ok),
          });
      }

    // ── what is inside a step ──
    const checksBy = new Map();
    for (const it of model.asserts) {
      if (!it.node) continue;
      const list = checksBy.get(it.node.id) || [];
      list.push({ text: plain(it.label), ok: it.kind === "pass", node: it.node });
      checksBy.set(it.node.id, list);
    }
    const deep = (n) => [n, ...n.children.flatMap(deep)];
    const memo = new Map();
    /** A step's checks, and those of every step under it. */
    function checks(n) {
      if (!memo.has(n))
        memo.set(
          n,
          deep(n).flatMap((d) => checksBy.get(d.id) || [])
        );
      return memo.get(n);
    }
    /** The paths a step, or one under it, checked. */
    function proved(n) {
      const names = new Set(
        deep(n)
          .filter((d) => isProof(d) && d.v.proof)
          .map((d) => `${d.v.proof.trajectory} · ${d.v.proof.path}`)
      );
      return paths.filter((p) => names.has(p.name));
    }

    // ── what a step is called ──
    /** An identifier as a title: `buildPlatform` → "Build Platform", `build_platform` too. */
    const readable = (id) =>
      id
        .replace(/([a-z0-9])([A-Z])/g, "$1 $2")
        .replace(/[_$]+/g, " ")
        .trim()
        .replace(/(^|\s)(\S)/g, (_, s, c) => s + c.toUpperCase());
    /** The variable or function its action is bound to in the source, as the writer read it. */
    const bindingOf = (n) => {
      const c = n.v.definedAt && model.data.code ? model.data.code[n.v.definedAt] : null;
      return (c && c.binding) || "";
    };
    /** A command line too long to read says only that it is one. */
    const technical = (s) => (/[\\/]/.test(s) && /\s/.test(s)) || s.length > 60;

    /** What a step did to another one, or told the run: a wait, a call, a stop, an event. */
    function actTitle({ op, to, rows, count }) {
      const who = to && title(to);
      if (op === "cancel") return `Stopped ${who}`;
      if (op === "ref") return `Used ${who}${count > 1 ? ` · ${count} calls` : ""}`;
      const key = `“${rows[0].key}”`;
      if (op === "emit")
        return `Announced ${rows.length > 1 ? `${count} events` : `${key}${count > 1 ? ` ${count} times` : ""}`}`;
      const how = { ended: ", which ended first", failed: ", which failed" };
      return `Waited for ${key} from ${who}${how[(rows[0].link || {}).outcome] || ""}`;
    }
    /**
     * A step's title: a prompt's question, an intent's sentence, the path a proof is of, else the
     * name its action is bound to in the code, readable. One bound to nothing has its string name.
     */
    function title(n) {
      if (n.act) return actTitle(n.act);
      if (n.depth === 0) return model.data.name;
      const p = promptOf(n);
      if (p && p.message) return `Asks “${plain(p.message)}”`;
      if (isProof(n) && n.v.proof) {
        const { trajectory, path, ok } = n.v.proof;
        return `${ok ? "Proved" : "Did not prove"} “${label(trajectory, path)}”`;
      }
      if (isIntent(n)) return cap(plain(n.name));
      const b = bindingOf(n);
      if (b) return readable(b);
      const name = n.name.trim();
      return technical(name) ? "Run Command" : name;
    }
    /** The action's string name, when its title came from somewhere else and says it differently. */
    function codeName(n) {
      if (n.act || n.depth === 0 || isIntent(n) || isProof(n) || !bindingOf(n)) return "";
      const name = n.name.trim();
      return readable(name) === title(n) ? "" : name;
    }

    // ── what it is for ──
    /** What it says of itself, whole; "" when that is nothing, or only its title again. */
    function about(n) {
      const d = n.v.description;
      const s = d && d.summary ? cap(plain(d.summary).trim()) : "";
      return s.replace(/\.$/, "") === title(n) ? "" : s;
    }
    /** What else `.describe()` was given: needs, side effects, an owner, … */
    function facts(n) {
      return Object.entries(n.v.description || {})
        .filter(([k, v]) => k !== "summary" && v !== undefined && v !== null && v !== "")
        .map(([k, v]) => {
          const text = plain(Array.isArray(v) ? v.join(", ") : v);
          return { key: propLabel(k), text, ...(/^https?:\/\/\S+$/.test(text) && { url: text }) };
        });
    }
    /** How many stops its own line has: what its "+N" unfolds. */
    function foot(n) {
      const count = stepsOf(n).length;
      return count ? `${plural(count, "step")} inside` : "";
    }

    // ── what came of it ──
    const stopped = new Set(model.links.filter((l) => l.op === "cancel").map((l) => l.to));
    /** Another step stopped it, or the step it is part of. */
    const wasStopped = (n) => !!n && (stopped.has(n) || wasStopped(n.parent));
    /** A step left running that the run stopped as it ended: a watcher, a server. */
    const keptOn = (n) => !wasStopped(n) && !!n.parent && n.endAbs >= n.parent.endAbs - 100;
    const passedText = (count) =>
      `${count > 2 ? `All ${count} checks` : count === 2 ? "Both checks" : "1 check"} passed`;
    /** `{ status, text, quote? }`: `quote` is the check, error or line that says why. */
    function outcome(n) {
      const said = (status, text, quote) => ({ status, text, ...(quote && { quote }) });
      if (n.v.cached) return said("idle", "Skipped, nothing changed");
      if (n.idle) return said("idle", "Ran no steps", firstLine(n.idle.why || ""));
      const all = checks(n);
      const bad = all.filter((c) => !c.ok);
      if (bad.length)
        return said(
          "failed",
          `${bad.length} of ${plural(all.length, "check")} failed`,
          bad[0].text
        );
      if (n.status === "failed") {
        const inside = new Set(deep(n));
        const error = model.errors.find((e) => e.type === "failure" && inside.has(e.node));
        return said("failed", "Failed", error && firstLine(error.title).replace(/^\w*Error: /, ""));
      }
      if (n.status === "cancelled")
        return said("cancelled", keptOn(n) ? "Kept running until the run ended" : "Stopped");
      if (n.status !== "ok") return said("running", "Still running");
      return said("ok", all.length ? passedText(all.length) : "Finished");
    }

    /**
     * The whole run: its verdict, one line on why, the step that failed, and its numbers. Steps
     * are the numbered stops on its line, so the number is the last one a reader sees there.
     */
    function summary() {
      const { passed = 0, failed = 0 } = run.assertions || {};
      const total = passed + failed;
      const steps = stepsOf(model.root).length;
      const status = run.ok ? "ok" : model.root.status === "cancelled" ? "cancelled" : "failed";
      const checked = failed
        ? `${failed} of ${plural(total, "check")} failed`
        : total
          ? passedText(total)
          : "";
      const broke = model.nodes.find(
        (x) =>
          x.depth > 0 &&
          x.status === "failed" &&
          !isProof(x) &&
          !x.children.some((c) => c.status === "failed" && !isProof(c))
      );
      const badCheck = checks(model.root).find((c) => !c.ok);
      const lower = checked.charAt(0).toLowerCase() + checked.slice(1);
      const failedStep = status === "ok" ? null : broke || (badCheck && badCheck.node) || null;
      const line = failedStep
        ? broke
          ? `“${title(broke)}” failed`
          : `A check failed in “${title(failedStep)}”`
        : status !== "ok"
          ? ""
          : "It ran to the end";
      const ok = paths.filter((p) => p.ok).length;
      return {
        status,
        title: { ok: "Passed", failed: "Failed", cancelled: "Stopped before the end" }[status],
        line,
        failedStep,
        facts: [
          steps ? plural(steps, "step") : "No steps",
          lower,
          paths.length ? `${ok} of ${plural(paths.length, "path")} proven` : "",
        ]
          .filter(Boolean)
          .join(" · "),
      };
    }

    return {
      title,
      codeName,
      about,
      facts,
      foot,
      outcome,
      checks,
      proved,
      paths,
      pathLabel: label,
      run: summary,
    };
  };
})();
