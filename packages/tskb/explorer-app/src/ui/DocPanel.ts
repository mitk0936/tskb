import "./doc-panel.css";
import { createHeaderButton } from "./HeaderActions";
import { highlightSnippets } from "./CodeTooltip";
import type { Entry, Router, View } from "../router";

/**
 * Thin host shell for the panel. Owns the chrome (`#doc-panel`, header, body,
 * back and close buttons) and subscribes to the {@link Router} so that whenever
 * the active view changes, it clears the slots and asks the view to render into
 * them. Views are responsible for their own interaction wiring.
 *
 * `restingView` fills the panel while the router has nothing open.
 */
export class DocPanel {
  private readonly panel: HTMLElement;
  private readonly title: HTMLElement;
  private readonly body: HTMLElement;
  private readonly backSlot: HTMLElement;
  private readonly closeSlot: HTMLElement;
  private unsubscribe: (() => void) | null = null;
  private depth: number | null = null;
  /** Scroll position per history entry, so going back lands where the reader left. */
  private readonly scrolls = new Map<number, number>();
  /** Where to scroll once the content is long enough; dropped when the reader scrolls. */
  private wantedScroll: number | null = null;

  constructor(
    private readonly router: Router,
    private readonly restingView?: View
  ) {
    this.panel = document.getElementById("doc-panel")!;
    this.title = document.getElementById("doc-panel-title")!;
    this.body = document.getElementById("doc-panel-body")!;
    this.backSlot = document.getElementById("doc-panel-back")!;
    this.closeSlot = document.getElementById("doc-panel-actions")!;

    this.backSlot.appendChild(
      createHeaderButton("back", { title: "Back", onClick: () => this.router.back() })
    );
    this.closeSlot.appendChild(
      createHeaderButton("close", { title: "Close (Esc)", onClick: () => this.router.close() })
    );
    for (const event of ["wheel", "pointerdown", "keydown"] as const) {
      this.body.addEventListener(event, () => (this.wantedScroll = null), { passive: true });
    }

    this.unsubscribe = this.router.subscribe((view, entry) => this.onViewChange(view, entry));
  }

  destroy(): void {
    this.unsubscribe?.();
    this.unsubscribe = null;
  }

  get isOpen(): boolean {
    return this.panel.classList.contains("open");
  }

  private onViewChange(active: View | null, entry: Entry): void {
    this.panel.classList.toggle("open", active !== null);
    this.backSlot.hidden = !this.router.canGoBack();
    this.closeSlot.hidden = active === null;

    const view = active ?? this.restingView;
    if (!view) return;

    const scroll = this.scrollFor(entry);
    this.resetTitle();
    this.body.innerHTML = "";
    view.renderHeader(this.title, this.router.context());
    view.renderBody(this.body);
    this.body.scrollTop = scroll;
    void highlightSnippets(this.body);
  }

  /** Remembers where the entry being left was scrolled to; returns where the next one goes. */
  private scrollFor(entry: Entry): number {
    const top = this.body.scrollTop;
    if (entry.depth === this.depth) return this.wantedScroll ?? top; // same entry, drawn again
    if (this.depth !== null) this.scrolls.set(this.depth, this.wantedScroll ?? top);
    this.depth = entry.depth;
    if (!entry.restored) {
      for (const depth of this.scrolls.keys()) {
        if (depth >= entry.depth) this.scrolls.delete(depth);
      }
    }
    this.wantedScroll = this.scrolls.get(entry.depth) ?? null;
    return this.wantedScroll ?? 0;
  }

  private resetTitle(): void {
    this.title.innerHTML = "";
    // Strip any data-* attributes a previous view may have set.
    for (const attr of Array.from(this.title.attributes)) {
      if (attr.name.startsWith("data-")) this.title.removeAttribute(attr.name);
    }
  }
}
