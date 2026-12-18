// ─── HeaderActions ───────────────────────────────────────────────────────────
// Shared factories for copy/close buttons used in panel and tooltip headers.

import "./header-actions.css";
import { COPY_ICON } from "../router/components/Details";
import { showToast } from "./Toast";

export type HeaderActionKind = "copy" | "close" | "back";

export interface HeaderButtonOptions {
  title: string;
  onClick: () => void;
  hidden?: boolean;
}

const BACK_ICON =
  `<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor"` +
  ` stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">` +
  `<path d="M15 18l-6-6 6-6"></path>` +
  `</svg>`;

const CLOSE_GLYPH = "✕";

const ICONS: Record<HeaderActionKind, string> = {
  copy: COPY_ICON,
  close: CLOSE_GLYPH,
  back: BACK_ICON,
};

export function createHeaderButton(
  kind: HeaderActionKind,
  options: HeaderButtonOptions
): HTMLButtonElement {
  const btn = document.createElement("button");
  btn.type = "button";
  btn.className = `header-action-btn header-action-${kind}`;
  btn.title = options.title;
  btn.setAttribute("aria-label", options.title);
  btn.innerHTML = ICONS[kind];
  if (options.hidden) btn.hidden = true;
  btn.addEventListener("click", options.onClick);
  return btn;
}

/** Copy text to the clipboard and flash a toast on success. */
export function copyToClipboard(text: string, toastLabel?: string): void {
  if (!text) return;
  navigator.clipboard.writeText(text).then(() => {
    showToast(`Copied ${toastLabel ?? text}`);
  });
}
