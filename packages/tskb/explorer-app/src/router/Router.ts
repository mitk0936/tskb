import type { View, ViewContext } from "./types";

/** Where in the reader's history a view is shown. */
export interface Entry {
  /** How many steps the reader has taken since the page was opened. */
  depth: number;
  /** The reader came back (or forward) to this entry, rather than opening it. */
  restored: boolean;
}

type Listener = (view: View | null, entry: Entry) => void;

interface EntryState {
  tskbDepth: number;
}

const depthOf = (state: unknown): number | null =>
  typeof (state as EntryState | null)?.tskbDepth === "number"
    ? (state as EntryState).tskbDepth
    : null;

/**
 * Panel router. The browser's history is the stack: every opened view is one
 * history entry, whose address is enough to build the view again. The panel's own
 * Back button and the browser's are therefore the same thing, and both return to
 * exactly what the reader left.
 *
 *   push(view)  → new entry
 *   rewrite()   → the active view changed its own address: same entry, no render
 *   back()      → the entry before
 *   close()     → new entry with nothing open, so Back reopens what was closed
 */
export class Router {
  private view: View | null = null;
  private depth = 0;
  private listeners = new Set<Listener>();
  private viewFactories = new Map<string, (rest: string) => View | null>();

  /**
   * Registers a factory for rebuilding a view from its address. Deps are bound at
   * registration time so the router never needs to know about them.
   */
  registerView<D>(
    viewClass: { prefix: string; parse(rest: string, deps: D): View | null },
    deps: D
  ): void {
    this.viewFactories.set(viewClass.prefix, (rest) => viewClass.parse(rest, deps));
  }

  /** Starts following the browser's history, and opens the view the URL names. */
  init(): void {
    window.addEventListener("popstate", this.onPopState);
    // A reload keeps the entry's state, so Back still knows there is something behind.
    this.depth = depthOf(window.history.state) ?? 0;
    this.writeState("replaceState", window.location.href);
    this.restoreFromHash();
  }

  /**
   * Re-renders the active view in place. Call after the graph store loads new
   * chunks, so a view opened from a link refreshes with real data.
   */
  refresh(): void {
    this.notify(false);
  }

  push(view: View): void {
    if (this.view?.route === view.route) return;
    this.open(view);
  }

  /** Puts the active view's current address in the URL, without a new entry or a render. */
  rewrite(): void {
    if (this.view) this.writeState("replaceState", hrefOf(this.view));
  }

  back(): void {
    if (this.canGoBack()) window.history.back();
    else this.close();
  }

  close(): void {
    if (this.view) this.open(null);
  }

  active(): View | null {
    return this.view;
  }

  canGoBack(): boolean {
    return this.depth > 0;
  }

  context(): ViewContext {
    return {
      canGoBack: this.canGoBack(),
      back: () => this.back(),
      close: () => this.close(),
    };
  }

  subscribe(listener: Listener): () => void {
    this.listeners.add(listener);
    return () => {
      this.listeners.delete(listener);
    };
  }

  private open(view: View | null): void {
    this.setView(view);
    this.depth++;
    this.writeState("pushState", hrefOf(view));
    this.notify(false);
  }

  private setView(view: View | null): void {
    this.view?.onLeave?.();
    this.view = view;
  }

  private notify(restored: boolean): void {
    for (const l of this.listeners) l(this.view, { depth: this.depth, restored });
  }

  // ── History ────────────────────────────────────────────────────────────────

  private writeState(method: "pushState" | "replaceState", href: string): void {
    const state: EntryState = { tskbDepth: this.depth };
    window.history[method](state, "", href);
  }

  private onPopState = (e: PopStateEvent): void => {
    const depth = depthOf(e.state);
    // No state of ours: the reader edited the address, which is a step forward.
    this.depth = depth ?? this.depth + 1;
    if (depth === null) this.writeState("replaceState", window.location.href);
    this.restoreFromHash();
  };

  private restoreFromHash(): void {
    const raw = window.location.hash.replace(/^#\/?/, "");
    // An unknown or malformed address leaves what is open alone.
    const view = raw ? this.parseRoute(raw) : null;
    if (!raw || view) this.setView(view);
    this.notify(true);
  }

  private parseRoute(route: string): View | null {
    const slash = route.indexOf("/");
    const prefix = slash < 0 ? route : route.slice(0, slash);
    const rest = slash < 0 ? "" : route.slice(slash + 1);
    return this.viewFactories.get(prefix)?.(rest) ?? null;
  }
}

/** The page's address with this view open; search terms in the URL are kept. */
const hrefOf = (view: View | null): string =>
  window.location.pathname + window.location.search + (view ? `#/${view.route}` : "");

/**
 * Default panel router instance. Inject this into views/components that need
 * a router rather than importing it directly so call sites stay testable.
 */
export const panelRouter = new Router();
