import * as d3 from "d3";
import type { PositionedNode } from "../../types";
import { childCount, isGhost } from "../../types";
import { showNodeTooltip, hideNodeTooltip } from "../../ui/NodeTooltip";
import { nodeTitle } from "./title";

type NodeSelection = d3.Selection<SVGGElement, PositionedNode, SVGGElement, unknown>;

// ─── NodeComponent interface ──────────────────────────────────────────────────

export interface NodeComponent {
  /** Append initial SVG elements into a newly entered <g.node> selection */
  enter(g: NodeSelection): void;
  /** Update labels, chips and state on an existing selection */
  update(g: NodeSelection): void;
}

// ─── Handlers ────────────────────────────────────────────────────────────────

export type NodeHandler = (node: PositionedNode) => void;
export type HasChildrenFn = (node: PositionedNode) => boolean;
export type IsExpandedFn = (node: PositionedNode) => boolean;
export type ChipClickHandler = (node: PositionedNode, chip: "docs" | "flows") => void;
export type CountRefsFn = (nodeId: string, chip: "docs" | "flows") => number;

export interface NodeHandlers {
  onExpand: NodeHandler;
  onSelect: NodeHandler;
  onCodePreview: NodeHandler;
  onChipClick: ChipClickHandler;
  hasChildren: HasChildrenFn;
  isExpanded: IsExpandedFn;
  countRefs: CountRefsFn;
}

const ACCENT_W = 4;
const TEXT_X = ACCENT_W + 9;
const TITLE_Y = 16;
const CHIP_Y = 28;
const CHIP_H = 16;
/** Average width of one character in the card's title and chip fonts. */
const TITLE_CHAR_W = 6.7;
const CHIP_CHAR_W = 5.7;

// ─── BaseNodeRenderer ────────────────────────────────────────────────────────

/**
 * Renders any node as a card: a kind-coloured bar and the node's name, a second
 * row of Docs / Flows chips when something references it, a `<>` button when there
 * is code to preview, and a pill on the right edge that opens its children. All
 * colours come from the stylesheet through the card's kind class, so switching
 * theme needs no re-render.
 *
 * Override enter()/update() in subclasses for custom shapes.
 */
export class BaseNodeRenderer implements NodeComponent {
  constructor(protected readonly handlers: NodeHandlers) {}

  enter(g: NodeSelection): void {
    const { onSelect, onExpand, onCodePreview, onChipClick, hasChildren } = this.handlers;

    g.attr("class", (d) => `node k-${d.type}${isGhost(d) ? " undocumented" : ""}`)
      .on("mouseenter", (_event, d) => showNodeTooltip(d))
      .on("mouseleave", () => hideNodeTooltip())
      .on("click", (_event, d) => onSelect(d))
      .on("dblclick", (_event, d) => {
        if (hasChildren(d)) onExpand(d);
      });

    g.append("rect").attr("class", "node-bg").attr("rx", 6);
    g.append("rect").attr("class", "node-accent").attr("rx", 2).attr("width", ACCENT_W);
    g.append("text").attr("class", "node-label").attr("dominant-baseline", "central");

    for (const kind of ["docs", "flows"] as const) {
      const chip = g
        .append("g")
        .attr("class", `node-chip node-chip-${kind} k-${kind === "docs" ? "doc" : "flow"}`)
        .on("click", (event: MouseEvent, d) => {
          event.stopPropagation();
          onChipClick(d, kind);
        });
      chip.append("rect").attr("rx", 4).attr("height", CHIP_H);
      chip
        .append("text")
        .attr("y", CHIP_H / 2)
        .attr("text-anchor", "middle")
        .attr("dominant-baseline", "central");
    }

    const preview = g
      .append("g")
      .attr("class", "node-preview-btn")
      .on("click", (event: MouseEvent, d) => {
        event.stopPropagation();
        onCodePreview(d);
      });
    preview.append("title").text("Preview code");
    preview.append("rect").attr("x", -12).attr("y", -10).attr("width", 24).attr("height", 20);
    preview.select("rect").attr("rx", 4);
    preview
      .append("text")
      .attr("text-anchor", "middle")
      .attr("dominant-baseline", "central")
      .text("<>");

    const expand = g
      .append("g")
      .attr("class", "node-expand-btn")
      .on("click", (event: MouseEvent, d) => {
        event.stopPropagation();
        onExpand(d);
      })
      .on("dblclick", (event: MouseEvent) => event.stopPropagation());
    expand.append("rect").attr("y", -9).attr("height", 18).attr("rx", 9);
    expand.append("text").attr("text-anchor", "middle").attr("dominant-baseline", "central");
  }

  update(g: NodeSelection): void {
    const { hasChildren, isExpanded, countRefs } = this.handlers;

    g.each(function (d) {
      const el = d3.select<SVGGElement, PositionedNode>(this);
      const ghost = isGhost(d);
      const hasCode = Array.isArray(d.detail.code) && d.detail.code.length > 0;
      const canExpand = hasChildren(d);
      const titleY = ghost ? d.h / 2 : TITLE_Y;

      el.select(".node-bg").attr("width", d.w).attr("height", d.h);
      el.select(".node-accent")
        .attr("height", d.h)
        .style("display", ghost ? "none" : "");

      const room = d.w - TEXT_X - (hasCode ? 34 : 10) - (canExpand ? 10 : 0);
      el.select(".node-label")
        .attr("x", TEXT_X)
        .attr("y", titleY)
        .text(truncate(nodeTitle(d), Math.floor(room / TITLE_CHAR_W)));

      let chipX = TEXT_X;
      for (const kind of ["docs", "flows"] as const) {
        const count = ghost ? 0 : countRefs(d.id, kind);
        const chip = el.select<SVGGElement>(`.node-chip-${kind}`);
        chip.style("display", count ? "" : "none");
        if (!count) continue;
        const noun = kind === "docs" ? "Doc" : "Flow";
        const label = `${count} ${noun}${count === 1 ? "" : "s"}`;
        const w = Math.round(label.length * CHIP_CHAR_W + 12);
        chip.attr("transform", `translate(${chipX},${CHIP_Y})`);
        chip.select("rect").attr("width", w);
        chip
          .select("text")
          .attr("x", w / 2)
          .text(label);
        chipX += w + 5;
      }

      el.select(".node-preview-btn")
        .style("display", hasCode ? "" : "none")
        .attr("transform", `translate(${d.w - (canExpand ? 26 : 18)},${titleY})`);

      const expand = el.select<SVGGElement>(".node-expand-btn");
      expand.style("display", canExpand ? "" : "none");
      if (canExpand) {
        const label = isExpanded(d) ? "−" : `+${childCount(d) || ""}`;
        const w = Math.max(18, label.length * 7 + 8);
        // Centred on the edge for "−"; a wider "+12" grows outwards, off the title.
        expand.attr("transform", `translate(${d.w},${titleY})`);
        expand.select("rect").attr("x", -9).attr("width", w);
        expand
          .select("text")
          .attr("x", w / 2 - 9)
          .text(label);
      }
    });

    // NOTE: group position (transform) is managed by main.ts to support animated transitions.
  }
}

// ─── Helpers ─────────────────────────────────────────────────────────────────

function truncate(s: string, max: number): string {
  return s.length > max ? s.slice(0, max - 1) + "…" : s;
}
