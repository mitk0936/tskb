import { readFileSync } from "node:fs";
import path from "node:path";
import vm from "node:vm";
import { describe, expect, test } from "vitest";

/**
 * `words.js` says a run in words, for the report's readable Flow: what a step is called, what it
 * is for, and what came of it. It draws nothing, so it runs here as it does in the page.
 */
const source = readFileSync(
  path.resolve(import.meta.dirname, "../../../src/output/writers/report/words.js"),
  "utf8"
);

interface Spec {
  name?: string;
  status?: string;
  kind?: string;
  summary?: string;
  facts?: Record<string, unknown>;
  binding?: string;
  cached?: true;
  idle?: { why: string };
  end?: number;
  /** Another step called `.cancel()` on it. */
  stopped?: true;
  checks?: { text: string; ok: boolean }[];
  proof?: { trajectory: string; path: string; ok: boolean };
  prompt?: string;
  error?: string;
  act?: Record<string, unknown>;
  children?: Spec[];
}

/** The viewer's model of a run, as far as the words need it, from a short outline. */
function wordsOf(root: Spec, run: Record<string, unknown> = {}) {
  const nodes: any[] = [];
  const asserts: any[] = [];
  const errors: any[] = [];
  const links: any[] = [];
  const stepsBy = new Map<string, any[]>();
  const code: Record<string, { binding?: string }> = {};
  const build = (s: Spec, parent: any, depth: number): any => {
    const id = `n${nodes.length}`;
    const n: any = {
      id,
      name: s.name ?? "step",
      parent,
      depth,
      children: [],
      status: s.status ?? "ok",
      duration: 1200,
      endAbs: s.end ?? 1000,
      idle: s.cached ? { why: "" } : s.idle,
      act: s.act,
      prompt: s.prompt,
      v: {
        kind: s.kind,
        cached: s.cached,
        proof: s.proof,
        definedAt: s.binding ? `a.ts:${nodes.length}` : undefined,
        description: s.summary || s.facts ? { summary: s.summary, ...s.facts } : undefined,
      },
    };
    if (s.binding) code[n.v.definedAt] = { binding: s.binding };
    nodes.push(n);
    for (const c of s.checks ?? [])
      asserts.push({ node: n, label: c.text, kind: c.ok ? "pass" : "fail" });
    if (s.stopped) links.push({ op: "cancel", from: nodes[0], to: n });
    if (s.error) errors.push({ type: "failure", node: n, title: s.error });
    n.children = (s.children ?? []).map((c) => build(c, n, depth + 1));
    stepsBy.set(id, n.children);
    return n;
  };
  build(root, null, 0);
  const failed = asserts.filter((a) => a.kind === "fail").length;
  const model = {
    data: { name: "shop", code },
    run: {
      ok: true,
      duration: 5000,
      assertions: { passed: asserts.length - failed, failed },
      ...run,
    },
    nodes,
    root: nodes[0],
    asserts,
    errors,
    links,
    stepsBy,
  };
  const window: any = {};
  vm.runInNewContext(source, { window });
  const words = window.omkitWords({
    model,
    promptOf: (n: any) => (n.prompt ? { message: n.prompt } : null),
    propLabel: (k: string) => k.charAt(0).toUpperCase() + k.slice(1),
  });
  return { words, nodes, step: nodes[1] };
}
const one = (s: Spec) => {
  const { words, step } = wordsOf({ children: [s] });
  return { words, step };
};
/** Objects made in another realm, as plain ones here. */
const plain = (v: unknown) => JSON.parse(JSON.stringify(v));

describe("what a step is called", () => {
  const title = (s: Spec) => {
    const { words, step } = one(s);
    return words.title(step);
  };
  test("is its variable in words, with its string name beside it", () => {
    const { words, step } = one({ name: "omkit-runtime:bare-run", binding: "proveBareRun" });
    expect(words.title(step)).toBe("Prove Bare Run");
    expect(words.codeName(step)).toBe("omkit-runtime:bare-run");
  });
  test("is its string name when it has no variable", () => {
    const { words, step } = one({ name: "seed the store" });
    expect(words.title(step)).toBe("seed the store");
    expect(words.codeName(step)).toBe("");
  });
  test("is not a command line too long to read", () => {
    expect(title({ name: `node ./scripts/build.mjs ${"--flag ".repeat(12)}` })).toBe("Run Command");
  });
  test("is an intent's own sentence, and a prompt's question", () => {
    expect(title({ kind: "intent", name: "check the `cart` is empty" })).toBe(
      "Check the cart is empty"
    );
    expect(title({ name: "prompt", prompt: "Which port?" })).toBe("Asks “Which port?”");
  });
  test("is the path, for a proof", () => {
    const proof = { trajectory: "Checkout", path: "card accepted" };
    const trajectories = [
      { name: "Checkout", paths: [{ name: "card accepted" }, { name: "card declined" }] },
    ];
    const { words, nodes } = wordsOf(
      {
        children: [
          { kind: "proof", proof: { ...proof, ok: true } },
          { kind: "proof", proof: { ...proof, ok: false } },
        ],
      },
      { trajectories, proofs: [{ ...proof, ok: true, evidence: [] }] }
    );
    expect(words.title(nodes[1])).toBe("Proved “Checkout: card accepted”");
    expect(words.title(nodes[2])).toBe("Did not prove “Checkout: card accepted”");
  });
});

describe("a wait, a call, a stop and an event", () => {
  const app = { binding: "appServer", name: "app" };
  const title = (act: Record<string, unknown>, status = "ok") => {
    const { words, nodes } = wordsOf({ children: [app] });
    return words.title({ act: { to: nodes[1], ...act }, status, depth: 1, v: {}, children: [] });
  };
  const row = (key: string, extra = {}) => ({ key, count: 1, ...extra });
  test("say what was done, and to which step", () => {
    expect(title({ op: "once", rows: [row("ready")], count: 1 })).toBe(
      "Waited for “ready” from App Server"
    );
    expect(title({ op: "ref", rows: [row("goto"), row("click")], count: 3 })).toBe(
      "Used App Server · 3 calls"
    );
    expect(title({ op: "ref", rows: [row("goto")], count: 1 })).toBe("Used App Server");
    expect(title({ op: "cancel", rows: [row("")], count: 1 })).toBe("Stopped App Server");
    expect(title({ op: "emit", to: null, rows: [row("ready")], count: 1 })).toBe(
      "Announced “ready”"
    );
    expect(title({ op: "emit", to: null, rows: [row("a"), row("b")], count: 5 })).toBe(
      "Announced 5 events"
    );
  });
  test("say when the wait was over without its event", () => {
    const ended = row("ready", { link: { outcome: "ended" } });
    const failed = row("ready", { link: { outcome: "failed" } });
    expect(title({ op: "once", rows: [ended], count: 1 })).toBe(
      "Waited for “ready” from App Server, which ended first"
    );
    expect(title({ op: "once", rows: [failed], count: 1 }, "failed")).toBe(
      "Waited for “ready” from App Server, which failed"
    );
  });
});

describe("what came of a step", () => {
  const outcome = (s: Spec) => {
    const { words, step } = one(s);
    return plain(words.outcome(step));
  };
  const pass = (text = "it holds") => ({ text, ok: true });
  test("is its checks, when it made any, its own steps' too", () => {
    expect(outcome({ checks: [pass(), pass()], children: [{ checks: [pass()] }] })).toEqual({
      status: "ok",
      text: "All 3 checks passed",
    });
    expect(outcome({ checks: [pass(), pass()] }).text).toBe("Both checks passed");
    expect(outcome({ checks: [pass()] }).text).toBe("1 check passed");
  });
  test("is that it finished, when it made none", () => {
    expect(outcome({})).toEqual({ status: "ok", text: "Finished" });
  });
  test("names the check that failed, even when the step itself went on", () => {
    const checks = [pass(), { text: "the cart is empty", ok: false }, pass()];
    const said = { status: "failed", text: "1 of 3 checks failed", quote: "the cart is empty" };
    expect(outcome({ checks, status: "failed" })).toEqual(said);
    expect(outcome({ checks, status: "ok" })).toEqual(said);
  });
  test("is the error, its own or that of the step inside that broke it", () => {
    expect(outcome({ status: "failed", error: "port 80 is taken" })).toEqual({
      status: "failed",
      text: "Failed",
      quote: "port 80 is taken",
    });
    expect(
      outcome({ status: "failed", children: [{ status: "failed", error: "no such file" }] }).quote
    ).toBe("no such file");
    expect(outcome({ status: "failed" })).toEqual({ status: "failed", text: "Failed" });
    // the kind of error is for the code view; one with no more to say keeps it
    for (const error of ["Error: port 80 is taken", "TypeError: port 80 is taken"])
      expect(outcome({ status: "failed", error }).quote).toBe("port 80 is taken");
    expect(outcome({ status: "failed", error: "Error" }).quote).toBe("Error");
  });
  test("tells a step that was stopped from one left running until the end", () => {
    expect(outcome({ status: "cancelled", end: 100 }).text).toBe("Stopped");
    expect(outcome({ status: "cancelled", end: 1000 })).toEqual({
      status: "cancelled",
      text: "Kept running until the run ended",
    });
    expect(outcome({ status: "running" }).text).toBe("Still running");
  });
  test("is that it was stopped when a step did that, however close to the end", () => {
    expect(outcome({ status: "cancelled", end: 1000, stopped: true }).text).toBe("Stopped");
    // what a stopped step had started goes with it
    const { words, nodes } = wordsOf({
      children: [{ status: "cancelled", stopped: true, children: [{ status: "cancelled" }] }],
    });
    expect(words.outcome(nodes[2]).text).toBe("Stopped");
  });
  test("doesn't call work that was skipped finished", () => {
    expect(outcome({ cached: true })).toEqual({
      status: "idle",
      text: "Skipped, nothing changed",
    });
    expect(outcome({ idle: { why: "no case matched\nmore" } })).toEqual({
      status: "idle",
      text: "Ran no steps",
      quote: "no case matched",
    });
    expect(outcome({ idle: { why: "" } })).toEqual({ status: "idle", text: "Ran no steps" });
  });
});

describe("what a step is for", () => {
  test("is its description, whole; nothing when it has none", () => {
    const { words, step } = one({ summary: "starts the `api`. Then waits." });
    expect(words.about(step)).toBe("Starts the api. Then waits.");
    const bare = one({ name: "seed" });
    expect(bare.words.about(bare.step)).toBe("");
    expect(plain(bare.words.facts(bare.step))).toEqual([]);
  });
  test("is not said twice when the title says it already", () => {
    const { words, step } = one({
      kind: "intent",
      name: "seed the store",
      summary: "Seed the store.",
    });
    expect(words.about(step)).toBe("");
  });
  test("has its other facts as a list", () => {
    const facts = { needs: ["docker", "node"], docs: "https://x.dev/a", owner: "", retries: 0 };
    const { words, step } = one({ summary: "s", facts });
    expect(plain(words.facts(step))).toEqual([
      { key: "Needs", text: "docker, node" },
      { key: "Docs", text: "https://x.dev/a", url: "https://x.dev/a" },
      { key: "Retries", text: "0" },
    ]);
  });
  test("counts the steps inside it", () => {
    const { words, step } = one({ children: [{}, {}] });
    expect(words.foot(step)).toBe("2 steps inside");
    expect(words.foot(step.children[0])).toBe("");
  });
});

describe("the run", () => {
  const trajectories = [
    { name: "Checkout", paths: [{ name: "accepted" }, { name: "declined" }] },
    { name: "Refund", paths: [{ name: "refunded" }] },
  ];
  const proof = (trajectory: string, p: string, ok: boolean) => ({
    trajectory,
    path: p,
    ok,
    evidence: [],
  });
  test("passed: how many steps, checks and paths", () => {
    const { words } = wordsOf(
      { children: [{ checks: [{ text: "a", ok: true }] }, {}] },
      {
        trajectories,
        proofs: [proof("Checkout", "accepted", true), proof("Refund", "refunded", true)],
      }
    );
    const run = words.run();
    expect(run).toMatchObject({ status: "ok", title: "Passed", failedStep: null });
    expect(run.line).toBe("It ran to the end");
    expect(run.facts).toBe("2 steps · 1 check passed · 2 of 2 paths proven");
  });
  test("lists only the paths it checked, a broken one as broken", () => {
    const { words } = wordsOf(
      { children: [{}] },
      {
        ok: false,
        trajectories,
        // proven twice, once without success: broken
        proofs: [proof("Checkout", "declined", true), proof("Checkout", "declined", false)],
      }
    );
    expect(plain(words.paths)).toEqual([
      {
        trajectory: "Checkout",
        path: "declined",
        name: "Checkout · declined",
        label: "Checkout: declined",
        ok: false,
      },
    ]);
    expect(words.run().facts).toContain("0 of 1 path proven");
  });
  test("failed: names the step that broke, not the ones around it", () => {
    const { words, nodes } = wordsOf(
      {
        status: "failed",
        children: [
          {
            status: "failed",
            binding: "startShop",
            children: [{ status: "failed", binding: "openPort", error: "taken" }],
          },
        ],
      },
      { ok: false }
    );
    const run = words.run();
    expect(run).toMatchObject({ status: "failed", title: "Failed", line: "“Open Port” failed" });
    expect(run.failedStep).toBe(nodes[2]);
  });
  test("failed by a check alone: leads to the step that made it", () => {
    const { words, nodes } = wordsOf(
      {
        children: [
          {
            name: "pay",
            checks: [
              { text: "a", ok: true },
              { text: "b", ok: false },
            ],
          },
        ],
      },
      { ok: false }
    );
    const run = words.run();
    expect(run.line).toBe("A check failed in “pay”");
    expect(run.facts).toBe("1 step · 1 of 2 checks failed");
    expect(run.failedStep).toBe(nodes[1]);
  });
  test("stopped by hand, and with nothing in it", () => {
    const stopped = wordsOf({ status: "cancelled", children: [{}] }, { ok: false }).words.run();
    expect(stopped).toMatchObject({ status: "cancelled", title: "Stopped before the end" });
    const empty = wordsOf({}).words;
    expect(empty.run()).toMatchObject({ status: "ok", title: "Passed", line: "It ran to the end" });
    expect(empty.run().facts).toBe("No steps");
    expect(plain(empty.paths)).toEqual([]);
  });
});
