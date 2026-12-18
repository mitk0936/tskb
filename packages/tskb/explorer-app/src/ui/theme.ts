// The inline script in index.html sets the first theme before paint; this takes
// over from there. Until the user picks one, the theme follows the system.

const KEY = "tskb-theme";
type Theme = "light" | "dark";

const icon = (shapes: string): string =>
  `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"` +
  ` stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${shapes}</svg>`;
const SUN = icon(
  `<circle cx="12" cy="12" r="4"/><path d="M12 2v2M12 20v2M4.9 4.9l1.4 1.4M17.7 17.7l1.4 1.4M2 12h2M20 12h2M4.9 19.1l1.4-1.4M17.7 6.3l1.4-1.4"/>`
);
const MOON = icon(`<path d="M21 12.8A9 9 0 1 1 11.2 3a7 7 0 0 0 9.8 9.8z"/>`);

// Storage can be blocked (some private windows); the toggle still works then.
function saved(): string | null {
  try {
    return window.localStorage.getItem(KEY);
  } catch {
    return null;
  }
}

export function mountThemeToggle(button: HTMLButtonElement): void {
  const root = document.documentElement;
  const apply = (theme: Theme): void => {
    root.dataset.theme = theme;
    button.innerHTML = theme === "dark" ? SUN : MOON;
    button.title = `Switch to ${theme === "dark" ? "light" : "dark"} theme`;
  };
  apply(root.dataset.theme === "light" ? "light" : "dark");

  button.addEventListener("click", () => {
    const next: Theme = root.dataset.theme === "light" ? "dark" : "light";
    apply(next);
    try {
      window.localStorage.setItem(KEY, next);
    } catch {
      /* not remembered, still applied */
    }
  });
  window.matchMedia("(prefers-color-scheme: light)").addEventListener("change", (e) => {
    if (!saved()) apply(e.matches ? "light" : "dark");
  });
}
