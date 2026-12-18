// ─── DomTooltip ──────────────────────────────────────────────────────────────
// Hover card anchored to any DOM element or spot on screen, placed to its left. Used
// by panel ref links and the graph; NodeTooltip is the canvas counterpart.

import type { NodeType } from "../types";
import { mountTip, placeTip, tipHtml } from "./tip";

let el: HTMLDivElement | null = null;

export function mountDomTooltip(): void {
  el = mountTip("dom-tooltip");
}

export function showDomTooltip(
  content: {
    title: string;
    type: NodeType | null;
    path?: string;
    description?: string;
    hint?: string;
  },
  anchor: HTMLElement | DOMRect
): void {
  if (!el) return;
  el.innerHTML = tipHtml(content);
  const r = anchor instanceof HTMLElement ? anchor.getBoundingClientRect() : anchor;
  placeTip(el, r.left - el.offsetWidth - 10, r.top + r.height / 2 - el.offsetHeight / 2);
  el.classList.add("on");
}

export function hideDomTooltip(): void {
  el?.classList.remove("on");
}
