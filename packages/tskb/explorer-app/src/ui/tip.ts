// Shared pieces of the two hover cards: NodeTooltip (canvas) and DomTooltip (panel links).

import type { NodeType } from "../types";
import { escapeHtml } from "./html";

export function mountTip(id: string): HTMLDivElement {
  const el = document.createElement("div");
  el.id = id;
  el.className = "tip";
  el.setAttribute("role", "tooltip");
  document.body.appendChild(el);
  return el;
}

export function tipHtml(content: {
  title: string;
  type: NodeType | null;
  path?: string;
  description?: string;
  hint?: string;
}): string {
  const { title, type, path, description, hint } = content;
  return (
    `<div class="tip-name${type ? ` k-${type}` : ""}">${type ? `<span class="dot"></span>` : ""}` +
    `${escapeHtml(title)}</div>` +
    (path && path !== title ? `<div class="tip-path">${escapeHtml(path)}</div>` : "") +
    (description && description !== title
      ? `<div class="tip-desc">${escapeHtml(description)}</div>`
      : "") +
    (hint ? `<div class="tip-hint">${escapeHtml(hint)}</div>` : "")
  );
}

/** Moves a tip to a screen position, kept inside the window. */
export function placeTip(el: HTMLElement, left: number, top: number): void {
  const maxLeft = window.innerWidth - el.offsetWidth - 8;
  const maxTop = window.innerHeight - el.offsetHeight - 8;
  el.style.left = `${Math.max(8, Math.min(left, maxLeft))}px`;
  el.style.top = `${Math.max(8, Math.min(top, maxTop))}px`;
}
