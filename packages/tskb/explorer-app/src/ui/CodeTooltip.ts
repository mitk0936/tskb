// ─── CodeTooltip ─────────────────────────────────────────────────────────────
// Click-toggled code preview popup. Opened by the <> bubble on module/file nodes.
// Closed by × button, clicking the bubble again, or clicking outside.
// Repositions itself on zoom/pan so it tracks the anchor node.

import { createHeaderButton, copyToClipboard } from "./HeaderActions";
import { escapeHtml } from "./html";

let el: HTMLDivElement | null = null;
let activeNodeId: string | null = null;
let outsideHandler: ((e: MouseEvent) => void) | null = null;

export const isCodeTooltipOpen = (): boolean => activeNodeId !== null;

// SVG-space anchor for the popup (set when opened, used to reposition on zoom)
let anchorSvgX = 0;
let anchorSvgY = 0;
let currentTransform = { k: 1, x: 0, y: 0 };
let svgRect: DOMRect | null = null;

export function mountCodeTooltip(svgEl: SVGSVGElement): void {
  svgRect = svgEl.getBoundingClientRect();
  new ResizeObserver(() => {
    svgRect = svgEl.getBoundingClientRect();
  }).observe(svgEl);

  el = document.createElement("div");
  el.id = "code-tooltip";
  document.body.appendChild(el);
}

/**
 * Called from main.ts on every zoom event so the popup tracks its anchor node.
 * Also refreshes svgRect in case the window was resized.
 */
export function updateCodeTooltipTransform(
  transform: { k: number; x: number; y: number },
  rect: DOMRect
): void {
  currentTransform = transform;
  svgRect = rect;
  if (activeNodeId) positionFromSvg();
}

/** Toggle: same node → hide; otherwise show anchored to the node's SVG position. */
export async function toggleCodeTooltip(
  nodeId: string,
  codeLines: string[],
  path: string,
  svgX: number,
  svgY: number,
  importLines?: string[],
  language?: string
): Promise<void> {
  if (activeNodeId === nodeId) {
    hideCodeTooltip();
    return;
  }
  activeNodeId = nodeId;
  anchorSvgX = svgX;
  anchorSvgY = svgY;

  let codeContent = "";
  if (importLines?.length) {
    codeContent += importLines.map((l) => `import ${l}`).join("\n") + "\n\n";
  }
  codeContent += codeLines.join("\n");

  const hljs = await hljsReady;
  // Guard: tooltip may have been closed while awaiting the highlight chunk
  if (activeNodeId !== nodeId) return;

  const lang = language ?? "javascript";
  const highlighted = hljs.highlight(codeContent, { language: lang, ignoreIllegals: true }).value;

  if (!el) return;
  el.innerHTML =
    `<div class="code-tooltip-header">` +
    `<span class="code-tooltip-path">${escapeHtml(path)}</span>` +
    `<div class="header-actions" data-slot="path"></div>` +
    `<div class="code-tooltip-gap"></div>` +
    `<div class="header-actions" data-slot="end"></div>` +
    `</div>` +
    `<pre><code>${highlighted}</code></pre>`;

  const pathSlot = el.querySelector<HTMLDivElement>('.header-actions[data-slot="path"]')!;
  pathSlot.appendChild(
    createHeaderButton("copy", {
      title: `Copy ${path}`,
      onClick: () => copyToClipboard(path),
    })
  );
  const endSlot = el.querySelector<HTMLDivElement>('.header-actions[data-slot="end"]')!;
  endSlot.appendChild(
    createHeaderButton("close", { title: "Close", onClick: () => hideCodeTooltip() })
  );

  el.classList.add("on");
  positionFromSvg();

  // Register outside-click handler after current event loop tick so the
  // opening click doesn't immediately trigger it.
  if (outsideHandler) document.removeEventListener("mousedown", outsideHandler, true);
  outsideHandler = (e: MouseEvent) => {
    if (el && !el.contains(e.target as Node)) hideCodeTooltip();
  };
  setTimeout(() => {
    if (outsideHandler) document.addEventListener("mousedown", outsideHandler, true);
  }, 0);
}

export function hideCodeTooltip(): void {
  if (!el) return;
  activeNodeId = null;
  if (outsideHandler) {
    document.removeEventListener("mousedown", outsideHandler, true);
    outsideHandler = null;
  }
  el.classList.remove("on");
}

// ─── Positioning ──────────────────────────────────────────────────────────────

function positionFromSvg(): void {
  if (!svgRect) return;
  // Convert SVG anchor coords → screen coords using current transform
  const screenX = anchorSvgX * currentTransform.k + currentTransform.x + svgRect.left;
  const screenY = anchorSvgY * currentTransform.k + currentTransform.y + svgRect.top;
  positionAt(screenX, screenY);
}

function positionAt(x: number, y: number): void {
  if (!el) return;
  const GAP = 14;
  const W = el.offsetWidth || 620;
  const H = el.offsetHeight || 220;
  const vw = window.innerWidth;
  const vh = window.innerHeight;
  const left = x + GAP + W > vw - 8 ? x - W - GAP : x + GAP;
  const top = y + GAP + H > vh - 8 ? y - H - GAP : y + GAP;
  el.style.left = `${Math.max(8, left)}px`;
  // Stay under the toolbar: the popup belongs to the map.
  el.style.top = `${Math.max((svgRect?.top ?? 0) + 8, Math.min(top, vh - H - 8))}px`;
}

// ─── Syntax highlighter (highlight.js, lazy-loaded) ──────────────────────────

// Starts fetching the highlight chunk at SPA boot (parallel to other init).
// By the time a user clicks <>, this promise is resolved.
const hljsReady = (async () => {
  const [
    { default: hljs },
    { default: json },
    { default: yaml },
    { default: sql },
    { default: dockerfile },
    { default: xml },
    { default: css },
    { default: bash },
    { default: graphql },
    { default: javascript },
    { default: typescript },
    { default: markdown },
  ] = await Promise.all([
    import("highlight.js/lib/core"),
    import("highlight.js/lib/languages/json"),
    import("highlight.js/lib/languages/yaml"),
    import("highlight.js/lib/languages/sql"),
    import("highlight.js/lib/languages/dockerfile"),
    import("highlight.js/lib/languages/xml"),
    import("highlight.js/lib/languages/css"),
    import("highlight.js/lib/languages/bash"),
    import("highlight.js/lib/languages/graphql"),
    import("highlight.js/lib/languages/javascript"),
    import("highlight.js/lib/languages/typescript"),
    import("highlight.js/lib/languages/markdown"),
  ]);
  hljs.registerLanguage("json", json);
  hljs.registerLanguage("yaml", yaml);
  hljs.registerLanguage("sql", sql);
  hljs.registerLanguage("dockerfile", dockerfile);
  hljs.registerLanguage("xml", xml);
  hljs.registerLanguage("html", xml); // html files use the xml grammar
  hljs.registerLanguage("css", css);
  hljs.registerLanguage("bash", bash);
  hljs.registerLanguage("graphql", graphql);
  hljs.registerLanguage("javascript", javascript);
  hljs.registerLanguage("typescript", typescript);
  hljs.registerLanguage("markdown", markdown);
  return hljs;
})();

/**
 * Colours the doc `<Snippet>` blocks under `root` — the extractor emits them as plain
 * `pre.tskb-snippet` text. They are TypeScript unless the block names another `data-lang`.
 */
export async function highlightSnippets(root: HTMLElement): Promise<void> {
  const blocks = root.querySelectorAll<HTMLElement>("pre.tskb-snippet > code:not(.hljs)");
  if (!blocks.length) return;
  const hljs = await hljsReady;
  for (const code of blocks) {
    // the view may have been replaced while the highlight chunk loaded
    if (!code.isConnected) continue;
    code.innerHTML = hljs.highlight(code.textContent ?? "", {
      language:
        code.dataset.lang && hljs.getLanguage(code.dataset.lang) ? code.dataset.lang : "typescript",
      ignoreIllegals: true,
    }).value;
    code.classList.add("hljs");
  }
}
