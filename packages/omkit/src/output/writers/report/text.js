/* omkit run report — text measured and wrapped before it is drawn, for the drawings that place
 * everything by how much room its words need (the flow, a path's diagram). Plain script, loaded
 * before report.js as `window.omkitText`. */
(function () {
  "use strict";

  let ctx = null;
  let family = "";
  /** How wide `text` is at `px`, in the page's own font. */
  function measure(text, px, weight) {
    if (!ctx) {
      ctx = document.createElement("canvas").getContext("2d");
      family = getComputedStyle(document.body).fontFamily || "system-ui, sans-serif";
    }
    ctx.font = `${weight || 400} ${px}px ${family}`;
    return ctx.measureText(text).width;
  }
  /** `text` cut short with "…" to fit `maxW` on one line. */
  function clip(text, px, maxW, weight) {
    let s = text;
    while (s.length > 1 && measure(s === text ? s : `${s}…`, px, weight) > maxW) s = s.slice(0, -1);
    return s === text ? s : `${s}…`;
  }
  /** `text` in lines of `maxW`; past `maxLines`, the last ends in "…". A longer word is broken. */
  function wrap(text, px, maxW, weight, maxLines) {
    const lines = [];
    let line = "";
    for (let word of String(text).split(/\s+/).filter(Boolean)) {
      const next = line ? `${line} ${word}` : word;
      if (measure(next, px, weight) <= maxW) {
        line = next;
        continue;
      }
      if (line) lines.push(line);
      while (measure(word, px, weight) > maxW && word.length > 1) {
        let n = word.length - 1;
        while (n > 1 && measure(word.slice(0, n), px, weight) > maxW)
          n = Math.min(n - 1, n * 0.9) | 0 || 1;
        lines.push(word.slice(0, n));
        word = word.slice(n);
      }
      line = word;
    }
    if (line) lines.push(line);
    if (!maxLines || lines.length <= maxLines) return lines;
    const keep = lines.slice(0, maxLines);
    let last = `${keep[maxLines - 1]}…`;
    while (last.length > 2 && measure(last, px, weight) > maxW) last = `${last.slice(0, -2)}…`;
    keep[maxLines - 1] = last;
    return keep;
  }
  const widest = (lines, px, weight) => Math.max(0, ...lines.map((l) => measure(l, px, weight)));

  window.omkitText = { measure, clip, wrap, widest };
})();
