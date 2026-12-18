// ─── Toast ────────────────────────────────────────────────────────────────────
// Lightweight toast. Bottom-center, auto-dismisses. Supports info (default) and
// error variants. Used for copy confirmations and chunk-load failures.

type ToastVariant = "info" | "error";

const DURATION_MS: Record<ToastVariant, number> = { info: 2000, error: 4000 };

let el: HTMLDivElement | null = null;
let hideTimer = 0;

export function showToast(message: string, variant: ToastVariant = "info"): void {
  if (!el) {
    el = document.createElement("div");
    el.setAttribute("role", "status");
    document.body.appendChild(el);
  }
  clearTimeout(hideTimer);
  el.textContent = message;
  el.className = `toast on ${variant}`;
  hideTimer = window.setTimeout(() => el?.classList.remove("on"), DURATION_MS[variant]);
}
