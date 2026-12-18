// ─── NodeTooltip ─────────────────────────────────────────────────────────────
// Hover card for canvas nodes. Sits under the card it describes (or above it when
// there is no room), so it never covers the node or the children to its right.
// Repositions on zoom/pan so it tracks its node.

import { NODE_NAMES, nodeTitle } from "../components/nodes/title";
import type { PositionedNode } from "../types";
import { mountTip, placeTip, tipHtml } from "./tip";

const SHOW_DELAY_MS = 250;

let el: HTMLDivElement | null = null;
let svg: SVGSVGElement | null = null;
let anchor: PositionedNode | null = null;
let transform = { k: 1, x: 0, y: 0 };
let timer = 0;

export function mountNodeTooltip(svgEl: SVGSVGElement): void {
  svg = svgEl;
  el = mountTip("node-tooltip");
}

export function showNodeTooltip(node: PositionedNode): void {
  if (!el) return;
  clearTimeout(timer);
  anchor = node;
  timer = window.setTimeout(() => {
    if (!el || anchor !== node) return;
    el.innerHTML = tipHtml({
      title: nodeTitle(node),
      type: node.type,
      path: node.path,
      description: node.description || `${NODE_NAMES[node.type]} not documented in the map yet`,
    });
    position();
    el.classList.add("on");
  }, SHOW_DELAY_MS);
}

export function hideNodeTooltip(): void {
  clearTimeout(timer);
  anchor = null;
  el?.classList.remove("on");
}

/** Called on zoom/pan — repositions the tooltip to track its node. */
export function updateNodeTooltipTransform(next: { k: number; x: number; y: number }): void {
  transform = next;
  if (el?.classList.contains("on")) position();
}

function position(): void {
  if (!el || !svg || !anchor) return;
  const box = svg.getBoundingClientRect();
  const { k, x, y } = transform;
  const left = anchor.x * k + x + box.left;
  const top = anchor.y * k + y + box.top;
  const bottom = top + anchor.h * k;
  const below = bottom + 8;
  const fitsBelow = below + el.offsetHeight < window.innerHeight - 8;
  placeTip(el, left, fitsBelow ? below : top - el.offsetHeight - 8);
}
