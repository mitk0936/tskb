import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { Router, type Entry } from "../../explorer-app/src/router/Router.js";
import { RefsView } from "../../explorer-app/src/router/views/RefsView.js";
import type { View } from "../../explorer-app/src/router/types.js";
import type { ExplorerNode, NodeRefHooks } from "../../explorer-app/src/types.js";

/** As much of a browser window as the router uses: one tab's history and its address. */
function fakeWindow(hash = "") {
  const entries: Array<{ state: unknown; href: string }> = [{ state: null, href: `/${hash}` }];
  let at = 0;
  let onPop: ((e: { state: unknown }) => void) | null = null;
  const go = (step: number): void => {
    if (!entries[at + step]) return;
    at += step;
    onPop?.({ state: entries[at].state });
  };
  return {
    entries,
    go,
    /** The reader types another address: a new entry that carries no state. */
    visit(next: string) {
      entries.splice(++at, Infinity, { state: null, href: `/${next}` });
      onPop?.({ state: null });
    },
    addEventListener: (_: string, fn: typeof onPop) => (onPop = fn),
    location: {
      get hash() {
        return entries[at].href.match(/#.*/)?.[0] ?? "";
      },
      get href() {
        return entries[at].href;
      },
      pathname: "/",
      search: "",
    },
    history: {
      get state() {
        return entries[at].state;
      },
      pushState: (state: unknown, _: string, href: string) =>
        entries.splice(++at, Infinity, { state, href }),
      replaceState: (state: unknown, _: string, href: string) => (entries[at] = { state, href }),
      back: () => go(-1),
    },
  };
}

class Page implements View {
  static readonly prefix = "page";
  static parse = (rest: string): Page | null => (rest ? new Page(rest) : null);
  constructor(public name: string) {}
  get route(): string {
    return `page/${this.name}`;
  }
  renderHeader(): void {}
  renderBody(): void {}
}

let win: ReturnType<typeof fakeWindow>;
let seen: Array<[string | undefined, Entry]>;

function start(hash = ""): Router {
  win = fakeWindow(hash);
  return restart();
}
/** The page loads again in the same tab. */
function restart(): Router {
  vi.stubGlobal("window", win);
  seen = [];
  const router = new Router();
  router.registerView(Page, undefined);
  router.subscribe((view, entry) => seen.push([view?.route, entry]));
  router.init();
  return router;
}
afterEach(() => vi.unstubAllGlobals());

describe("Router", () => {
  it("opens the view the address names", () => {
    expect(start("#/page/a").active()?.route).toBe("page/a");
    expect(start("#/nonsense").active()).toBeNull();
  });

  it("goes back in the browser's own history, without adding entries", () => {
    const router = start();
    router.push(new Page("a"));
    router.push(new Page("b"));
    router.back();
    expect(win.location.hash).toBe("#/page/a");
    expect(win.entries).toHaveLength(3);
    expect(seen.at(-1)).toEqual(["page/a", { depth: 1, restored: true }]);
  });

  it("comes back to what the reader changed inside a view", () => {
    const router = start();
    const page = new Page("first");
    router.push(page);
    page.name = "third";
    router.rewrite();
    router.push(new Page("elsewhere"));
    router.back();
    expect(router.active()?.route).toBe("page/third");
  });

  it("can undo closing", () => {
    const router = start();
    router.push(new Page("a"));
    router.close();
    expect(router.active()).toBeNull();
    expect(win.location.hash).toBe("");
    router.back();
    expect(router.active()?.route).toBe("page/a");
  });

  it("still knows the way back after a reload", () => {
    start().push(new Page("a"));
    const router = restart();
    expect(router.canGoBack()).toBe(true);
    router.back();
    expect(router.active()).toBeNull();
    expect(router.canGoBack()).toBe(false);
  });

  it("treats an edited address as a step forward, and leaves the view alone if it makes no sense", () => {
    const router = start();
    router.push(new Page("a"));
    win.visit("#/page/b");
    expect(seen.at(-1)).toEqual(["page/b", { depth: 2, restored: true }]);
    win.visit("#/nonsense");
    expect(router.active()?.route).toBe("page/b");
  });

  it("does not open what is already open", () => {
    const router = start();
    router.push(new Page("a"));
    router.push(new Page("a"));
    expect(win.entries).toHaveLength(2);
  });
});

describe("RefsView address", () => {
  let deps: NodeRefHooks;
  beforeEach(() => {
    const docs = [
      { id: "docs/more.tsx", priority: "supplementary" },
      { id: "docs/main.tsx", priority: "essential" },
    ] as ExplorerNode[];
    deps = { getRefsFor: () => docs } as unknown as NodeRefHooks;
  });

  it("names the doc that is being read, and reads it back", () => {
    const view = new RefsView("a.b", "docs", deps, "docs/more.tsx");
    const again = RefsView.parse(view.route.slice("refs/".length), deps)!;
    expect(again.route).toBe(view.route);
    expect(again.readingId).toBe("docs/more.tsx");
  });

  it("starts with the most important one, and remembers that all were closed", () => {
    expect(RefsView.parse("a.b/docs", deps)!.readingId).toBe("docs/main.tsx");
    expect(RefsView.parse("a.b/docs/", deps)!.readingId).toBeUndefined();
  });

  it("refuses an address that makes no sense", () => {
    expect(RefsView.parse("a.b", deps)).toBeNull();
    expect(RefsView.parse("a.b/terms", deps)).toBeNull();
    expect(RefsView.parse("%E0%A4%A/docs", deps)).toBeNull();
  });
});
