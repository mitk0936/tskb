/**
 * Adds a drag handle that resizes a column through a CSS variable on `host` and
 * remembers the width. `edge` is the side of `host` the column is attached to.
 */
export function mountSplitter(
  host: HTMLElement,
  opts: { name: string; edge: "left" | "right"; min: number; max: number }
): void {
  const cssVar = `--${opts.name}-w`;
  const key = `tskb-${opts.name}-w`;
  const handle = document.createElement("div");
  handle.className = `split split-${opts.name}`;
  host.appendChild(handle);

  const set = (width: number): number => {
    const max = Math.min(opts.max, host.clientWidth * 0.45);
    const w = Math.round(Math.max(opts.min, Math.min(max, width)));
    host.style.setProperty(cssVar, `${w}px`);
    return w;
  };
  try {
    const stored = Number(window.localStorage.getItem(key));
    if (stored) set(stored);
  } catch {
    /* storage blocked: keep the default width */
  }

  handle.addEventListener("pointerdown", (down) => {
    down.preventDefault();
    handle.setPointerCapture(down.pointerId);
    handle.classList.add("dragging");
    let width = 0;
    const move = (e: PointerEvent): void => {
      const box = host.getBoundingClientRect();
      width = set(opts.edge === "left" ? e.clientX - box.left - 5 : box.right - e.clientX - 5);
    };
    const end = (): void => {
      handle.classList.remove("dragging");
      handle.removeEventListener("pointermove", move);
      if (!width) return;
      try {
        window.localStorage.setItem(key, String(width));
      } catch {
        /* not remembered */
      }
    };
    handle.addEventListener("pointermove", move);
    handle.addEventListener("lostpointercapture", end, { once: true });
  });
}
