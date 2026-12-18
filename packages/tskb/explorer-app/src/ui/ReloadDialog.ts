// ─── ReloadDialog ──────────────────────────────────────────────────────────────
// Persistent bottom-center bar shown when the graph changes under a live server.
// "Reload" does a full page reload (re-fetches fresh chunks); ✕ just hides it.

let el: HTMLDivElement | null = null;

export function showReloadDialog(): void {
  el ??= buildDialog();
  // Next frame, so the first appearance animates too.
  requestAnimationFrame(() => el?.classList.add("on"));
}

export function hideReloadDialog(): void {
  el?.classList.remove("on");
}

function buildDialog(): HTMLDivElement {
  const dialog = document.createElement("div");
  dialog.id = "reload-dialog";
  dialog.setAttribute("role", "status");

  const label = document.createElement("span");
  label.textContent = "Graph updated";

  const reload = document.createElement("button");
  reload.className = "primary";
  reload.textContent = "Reload";
  reload.addEventListener("click", () => location.reload());

  const dismiss = document.createElement("button");
  dismiss.textContent = "✕";
  dismiss.setAttribute("aria-label", "Dismiss");
  dismiss.addEventListener("click", hideReloadDialog);

  dialog.append(label, reload, dismiss);
  document.body.appendChild(dialog);
  return dialog;
}
