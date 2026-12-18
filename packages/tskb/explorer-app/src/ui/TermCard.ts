// ─── TermCard ────────────────────────────────────────────────────────────────
// What a term means and where it is used, in a card next to the word itself. A term
// is something to look up while reading, so it never takes the reader anywhere.

import { createHeaderButton } from "./HeaderActions";
import { escapeHtml } from "./html";
import { placeTip } from "./tip";
import { nodeLink } from "../router/components/Details";
import { wireRefs } from "../router/components/RefLinks";
import type { ExplorerNode, NodeRefHooks } from "../types";

/** More than this many uses are folded away. */
const SHOWN_USES = 5;

export class TermCard {
  private readonly el: HTMLElement;
  private at: DOMRect | null = null;
  private opener: HTMLElement | null = null;
  private termId: string | null = null;

  constructor(private readonly onClose: () => void) {
    this.el = document.createElement("div");
    this.el.id = "term-card";
    this.el.hidden = true;
    this.el.tabIndex = -1;
    this.el.setAttribute("role", "dialog");
    document.body.appendChild(this.el);

    document.addEventListener("pointerdown", (e) => {
      if (this.isOpen && !this.el.contains(e.target as Element)) this.close();
    });
    this.el.addEventListener("keydown", (e) => {
      if (e.key !== "Escape") return;
      e.stopPropagation();
      this.close();
      this.opener?.focus();
    });
    window.addEventListener("resize", () => this.close());
    // The word it belongs to scrolls away with the text.
    document.addEventListener(
      "scroll",
      (e) => {
        if (!this.el.contains(e.target as Element)) this.close();
      },
      { capture: true, passive: true }
    );
  }

  get isOpen(): boolean {
    return !this.el.hidden;
  }

  /** Shows `term` next to `anchor`. From inside the card itself, it stays where it is. */
  show(term: ExplorerNode, anchor: HTMLElement | DOMRect, deps: NodeRefHooks): void {
    const nested = anchor instanceof HTMLElement && this.el.contains(anchor);
    if (!nested) {
      this.at = anchor instanceof HTMLElement ? anchor.getBoundingClientRect() : anchor;
      this.opener = anchor instanceof HTMLElement ? anchor : null;
    }
    this.termId = term.id;
    this.el.setAttribute("aria-label", term.id);
    this.el.innerHTML =
      `<div class="term-head k-term"><span class="dot"></span><strong>${escapeHtml(term.id)}</strong></div>` +
      `<p class="term-desc">${escapeHtml(term.description || "No explanation yet.")}</p>` +
      this.usesHtml(term.id, deps);
    this.el
      .querySelector(".term-head")!
      .appendChild(
        createHeaderButton("close", { title: "Close (Esc)", onClick: () => this.close() })
      );
    wireRefs(this.el, {
      ...deps,
      onNodeRef: (id, link) => {
        deps.onNodeRef(id, link);
        if (this.termId === term.id) this.close(); // unless it was another term
      },
    });
    this.el.hidden = false;
    this.place();
    this.el.focus({ preventScroll: true });
  }

  close(): void {
    if (!this.isOpen) return;
    this.el.hidden = true;
    this.termId = null;
    this.onClose();
  }

  private usesHtml(id: string, deps: NodeRefHooks): string {
    const rows = new Map<string, string>();
    for (const l of deps.getLinks(id)) {
      const other = l.source === id ? l.target : l.source;
      const note = l.type === "related-to" ? (l.label ?? "related") : "";
      if (!rows.has(other)) rows.set(other, nodeLink(other, deps, note));
    }
    const all = [...rows.values()].map((r) => `<li>${r}</li>`);
    if (!all.length) return "";
    const rest = all.slice(SHOWN_USES);
    return (
      `<div class="term-uses"><div class="term-uses-title">Used in</div>` +
      `<ul class="node-list">${all.slice(0, SHOWN_USES).join("")}</ul>` +
      (rest.length
        ? `<details><summary>${rest.length} more</summary><ul class="node-list">${rest.join("")}</ul></details>`
        : "") +
      `</div>`
    );
  }

  /** Under the word, or above it when there is more room there. */
  private place(): void {
    const at = this.at!;
    const below = window.innerHeight - at.bottom - 16;
    const above = at.top - 16;
    this.el.style.maxHeight = `${Math.max(180, Math.max(below, above))}px`;
    const fits = this.el.offsetHeight <= below || below >= above;
    placeTip(this.el, at.left, fits ? at.bottom + 8 : at.top - this.el.offsetHeight - 8);
  }
}
