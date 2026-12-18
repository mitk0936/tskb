import * as d3 from "d3";
import type { PositionedNode, ExplorerLink } from "../../types";
import { isGhost } from "../../types";
import type { LaneLayout } from "../../layout/lane-engine";
import { mountTip, placeTip } from "../../ui/tip";
import { NODE_COLORS, nodeTitle } from "../nodes/title";

export interface StructureLink {
  sourceId: string;
  targetId: string;
  sourceX: number;
  sourceY: number;
  targetX: number;
  targetY: number;
  targetType: PositionedNode["type"];
  ghost?: boolean;
}

/**
 * Derives parent → child links from parentId references in the positioned node list.
 */
export function buildStructureLinks(nodes: PositionedNode[]): StructureLink[] {
  // First-write-wins: in depth-first order parents precede children, so a folder
  // lands in the map before a same-id module and stays there as the authoritative
  // parent target even when both share an id.
  const byId = new Map<string, PositionedNode>();
  for (const n of nodes) if (!byId.has(n.id)) byId.set(n.id, n);
  const links: StructureLink[] = [];

  for (const node of nodes) {
    if (!node.parentId) continue;
    const parent = byId.get(node.parentId);
    if (!parent || parent === node) continue;

    const ghost = isGhost(node);

    links.push({
      sourceId: parent.id,
      targetId: node.id,
      sourceX: parent.x + parent.w,
      sourceY: edgeY(parent),
      targetX: node.x,
      targetY: edgeY(node),
      targetType: node.type,
      ghost,
    });
  }

  return links;
}

/** Edges run level with the card's title, where its expand pill sits. */
const edgeY = (n: PositionedNode): number => n.y + (isGhost(n) ? n.h / 2 : 16);

/**
 * Renders structure-lane parent→child links as cubic bezier curves.
 */
export function renderStructureEdges(
  container: d3.Selection<SVGGElement, unknown, null, undefined>,
  links: StructureLink[]
): void {
  const paths = container
    .selectAll<SVGPathElement, StructureLink>("path.struct-link")
    .data(links, (d) => `${d.sourceId}→${d.targetId}`);

  paths.exit().remove();

  const merged = paths
    .enter()
    .append("path")
    .attr("class", "struct-link")
    .attr("fill", "none")
    .attr("stroke-width", 1.5)
    .merge(paths);

  merged
    .style("stroke", (d) => NODE_COLORS[d.targetType])
    .attr("stroke-opacity", (d) => (d.ghost ? 0.4 : 0.55))
    .attr("stroke-dasharray", (d) => (d.ghost ? "4,3" : "none"))
    .transition("layout")
    .duration(220)
    .ease(d3.easeCubicOut)
    .attrTween("d", function (d) {
      const el = d3.select(this);
      // Fall back to target coords on first render (no stored position yet)
      const sx0 = +(el.attr("data-sx") ?? d.sourceX);
      const sy0 = +(el.attr("data-sy") ?? d.sourceY);
      const tx0 = +(el.attr("data-tx") ?? d.targetX);
      const ty0 = +(el.attr("data-ty") ?? d.targetY);
      el.attr("data-sx", d.sourceX)
        .attr("data-sy", d.sourceY)
        .attr("data-tx", d.targetX)
        .attr("data-ty", d.targetY);
      const iSx = d3.interpolateNumber(sx0, d.sourceX);
      const iSy = d3.interpolateNumber(sy0, d.sourceY);
      const iTx = d3.interpolateNumber(tx0, d.targetX);
      const iTy = d3.interpolateNumber(ty0, d.targetY);
      return (t) => cubicH(iSx(t), iSy(t), iTx(t), iTy(t));
    });
}

/** Names the two lanes, with a rule between them. */
export function renderLanes(
  container: d3.Selection<SVGGElement, unknown, null, undefined>,
  layout: LaneLayout
): void {
  const lanes = [{ label: "Structure", y: 0 }];
  if (layout.externalNodes.length) lanes.push({ label: "Externals", y: layout.externalsLaneY });

  const right = Math.max(
    ...[...layout.structureNodes, ...layout.externalNodes].map((n) => n.x + n.w),
    0
  );
  container
    .selectAll<SVGLineElement, unknown>("line.lane-line")
    .data(lanes.slice(1))
    .join("line")
    .attr("class", "lane-line")
    .attr("x1", 24)
    .attr("x2", right)
    .attr("y1", (d) => d.y)
    .attr("y2", (d) => d.y);

  container
    .selectAll<SVGTextElement, unknown>("text.lane-label")
    .data(lanes)
    .join("text")
    .attr("class", "lane-label")
    .attr("x", 24)
    .attr("y", (d) => d.y + 20)
    .text((d) => d.label);
}

// ─── Relation edges ───────────────────────────────────────────────────────────

export interface RelationLink {
  source: PositionedNode;
  target: PositionedNode;
  label?: string;
  type: "related-to" | "imports" | "imports-type";
}

/**
 * Pairs cross-edges with their positioned source and target nodes.
 * Both endpoints must be directly visible (present in the nodes list).
 * No ancestor fallback — edges appear only once both sides are rendered.
 */
export function buildRelationLinks(
  nodes: PositionedNode[],
  crossEdges: ExplorerLink[]
): RelationLink[] {
  const byId = new Map(nodes.map((n) => [n.id, n]));

  const seen = new Set<string>();
  return crossEdges.flatMap((e) => {
    if (e.type !== "related-to" && e.type !== "imports" && e.type !== "imports-type") return [];
    const src = byId.get(e.source);
    const tgt = byId.get(e.target);
    if (!src || !tgt || src.id === tgt.id) return [];
    const key = `${src.id}→${tgt.id}`;
    if (seen.has(key)) return [];
    seen.add(key);
    return [{ source: src, target: tgt, label: e.label, type: e.type }];
  });
}

// ─── Relation tooltip (HTML overlay) ─────────────────────────────────────────

let relTooltipEl: HTMLDivElement | null = null;

function ensureRelTooltip(): HTMLDivElement {
  relTooltipEl ??= mountTip("relation-tooltip");
  return relTooltipEl;
}

function showRelTooltip(text: string, clientX: number, clientY: number): void {
  const el = ensureRelTooltip();
  el.textContent = text;
  placeTip(el, clientX - el.offsetWidth / 2, clientY - el.offsetHeight - 14);
  el.classList.add("on");
}

function hideRelTooltip(): void {
  relTooltipEl?.classList.remove("on");
}

function relImportPath(fromPath: string | undefined, toPath: string | undefined): string | null {
  if (!fromPath || !toPath) return null;
  const fromDir = fromPath.split("/").slice(0, -1);
  const toParts = toPath.split("/");
  let common = 0;
  while (
    common < fromDir.length &&
    common < toParts.length &&
    fromDir[common] === toParts[common]
  ) {
    common++;
  }
  const up = fromDir.length - common;
  const down = toParts.slice(common);
  const rel = [...Array(up).fill(".."), ...down].join("/");
  return up === 0 ? `./${rel}` : rel;
}

function relationTooltipText(d: RelationLink): string {
  if (d.type === "imports" || d.type === "imports-type") {
    const typeLabel = d.type === "imports-type" ? "imports type from" : "imports from";
    const packageName = d.target.detail?.packageName as string | undefined;
    const path =
      packageName ?? relImportPath(d.source.path, d.target.path) ?? d.target.path ?? d.target.label;
    return `${nodeTitle(d.source)} ${typeLabel} ${path}`;
  }
  const prefix = d.label;
  return prefix
    ? `${nodeTitle(d.source)} → ${prefix} → ${nodeTitle(d.target)}`
    : `${nodeTitle(d.source)} → ${nodeTitle(d.target)}`;
}

/**
 * Resting opacity of an arc. With a node selected, its own arcs step forward and
 * the others step back, so its connections can be followed through the crowd.
 */
let focusId: string | null = null;

function restOpacity(d: RelationLink): number {
  const base = d.type === "imports-type" ? 0.08 : 0.2;
  if (!focusId) return base;
  return d.source.id === focusId || d.target.id === focusId ? base * 2.5 : base * 0.3;
}

/** The dashed outline of a type-only import is thin, so it needs more than its fill to show. */
const lineOpacity = (fill: number): number => Math.min(1, fill * 4);

/** Brings the arcs of one node forward; pass null to show all arcs alike. */
export function setRelationFocus(
  container: d3.Selection<SVGGElement, unknown, null, undefined>,
  nodeId: string | null
): void {
  focusId = nodeId;
  container
    .selectAll<SVGGElement, RelationLink>("g.relation-link")
    .select(".relation-path")
    .attr("fill-opacity", restOpacity)
    .attr("stroke-opacity", (d) => lineOpacity(restOpacity(d as RelationLink)));
}

/**
 * Renders semantic relation edges as tapered filled shapes —
 * wide at source (outgoing bubble), tapering to a point at target (ingoing bubble).
 * On hover: highlight + floating label tooltip.
 */
export function renderRelationEdges(
  container: d3.Selection<SVGGElement, unknown, null, undefined>,
  links: RelationLink[]
): void {
  const groups = container
    .selectAll<SVGGElement, RelationLink>("g.relation-link")
    .data(links, (d) => `${d.source.id}→${d.target.id}`);

  groups.exit().remove();

  const entered = groups.enter().append("g").attr("class", "relation-link");
  entered.append("path").attr("class", "relation-path");

  const merged = entered.merge(groups);

  merged.each(function (d) {
    const { sx, sy, tx, ty, fromColor } = relAnchorPoints(d.source, d.target, d.type);
    const isTypeOnly = d.type === "imports-type";
    d3.select(this)
      .select(".relation-path")
      .style("stroke", isTypeOnly ? fromColor : "none")
      .attr("stroke-width", isTypeOnly ? 1 : 0)
      .attr("stroke-dasharray", isTypeOnly ? "4,3" : "none")
      .style("fill", fromColor)
      .attr("fill-opacity", restOpacity(d))
      .attr("stroke-opacity", lineOpacity(restOpacity(d)))
      .attr("d", bandBubble(sx, sy, tx, ty));
  });

  merged
    .on("mouseenter", function (event: MouseEvent, d) {
      const isTypeOnly = d.type === "imports-type";
      d3.select(this)
        .select(".relation-path")
        .attr("fill-opacity", isTypeOnly ? 0.35 : 0.65)
        .attr("stroke-opacity", 1);
      showRelTooltip(relationTooltipText(d), event.clientX, event.clientY);
    })
    .on("mousemove", function (event: MouseEvent, d) {
      showRelTooltip(relationTooltipText(d), event.clientX, event.clientY);
    })
    .on("mouseleave", function (_event: MouseEvent, d) {
      d3.select(this)
        .select(".relation-path")
        .attr("fill-opacity", restOpacity(d))
        .attr("stroke-opacity", lineOpacity(restOpacity(d)));
      hideRelTooltip();
    });
}

/**
 * Programmatically highlights one relation arc by its `${from}→${to}` key
 * (or clears all when key is null). Mirrors the arc's own hover affordance —
 * raised fill-opacity — and adds a colour-matched glow so the arc is findable
 * when the trigger is elsewhere (e.g. hovering a relation in the doc panel).
 * Non-matching arcs are reset to their resting opacity and de-glowed.
 */
export function setRelationEdgeHighlight(
  container: d3.Selection<SVGGElement, unknown, null, undefined>,
  key: string | null
): void {
  container.selectAll<SVGGElement, RelationLink>("g.relation-link").each(function (d) {
    const active = key !== null && `${d.source.id}→${d.target.id}` === key;
    const isTypeOnly = d.type === "imports-type";
    const hotOpacity = isTypeOnly ? 0.35 : 0.65;
    const g = d3.select(this);
    const path = g
      .select(".relation-path")
      .attr("fill-opacity", active ? hotOpacity : restOpacity(d))
      .attr("stroke-opacity", active ? 1 : lineOpacity(restOpacity(d)));
    if (active) {
      path.style("filter", `drop-shadow(0 0 4px ${NODE_COLORS[d.source.type]})`);
      g.raise();
    } else {
      path.style("filter", null);
    }
  });
}

/**
 * Renders relation edge endpoint indicators (circle + arrow) in a separate layer
 * so they appear above node cards.
 */
export function renderRelationEndpoints(
  container: d3.Selection<SVGGElement, unknown, null, undefined>,
  links: RelationLink[]
): void {
  const groups = container
    .selectAll<SVGGElement, RelationLink>("g.relation-endpoint")
    .data(links, (d) => `${d.source.id}→${d.target.id}`);

  groups.exit().remove();

  const entered = groups
    .enter()
    .append("g")
    .attr("class", "relation-endpoint")
    .style("pointer-events", "none");

  // Source endpoint ("from"): top-right of source, arrow ↗
  const srcEnd = entered.append("g").attr("class", "relation-end relation-end-src");
  srcEnd.append("circle").attr("r", 7);
  srcEnd
    .append("path")
    .attr("class", "arrow-icon")
    .attr("fill", "none")
    .attr("stroke-width", 1)
    .attr("stroke-linecap", "round");

  // Target endpoint ("to"): bottom-right of target, arrow ↖
  const tgtEnd = entered.append("g").attr("class", "relation-end relation-end-tgt");
  tgtEnd.append("circle").attr("r", 7);
  tgtEnd
    .append("path")
    .attr("class", "arrow-icon")
    .attr("fill", "none")
    .attr("stroke-width", 1)
    .attr("stroke-linecap", "round");

  const merged = entered.merge(groups);

  merged.each(function (d) {
    const { sx, sy, tx, ty, fromColor, toColor } = relAnchorPoints(d.source, d.target, d.type);
    const g = d3.select(this);

    g.select(".relation-end-src").attr("transform", `translate(${sx},${sy})`);
    g.select<SVGPathElement>(".relation-end-src .arrow-icon")
      .style("stroke", fromColor)
      .attr("d", "M -3,3 L 3,-3 M 0.5,-3 L 3,-3 L 3,-0.5"); // ↗

    g.select(".relation-end-tgt").attr("transform", `translate(${tx},${ty})`);
    g.select<SVGPathElement>(".relation-end-tgt .arrow-icon")
      .style("stroke", toColor)
      .attr("d", "M 3,3 L -3,-3 M -0.5,-3 L -3,-3 L -3,-0.5"); // ↖
  });
}

/**
 * Returns anchor points and endpoint colors for a relation edge.
 * - related-to: natural direction — "from" on source, "to" on target.
 * - imports: source=importer, target=imported. Edge flows FROM imported TO importer,
 *   so anchors are swapped: "from" on target (imported), "to" on source (importer).
 */
function relAnchorPoints(
  src: PositionedNode,
  tgt: PositionedNode,
  type: RelationLink["type"]
): { sx: number; sy: number; tx: number; ty: number; fromColor: string; toColor: string } {
  if (type === "imports" || type === "imports-type") {
    return {
      sx: tgt.x + tgt.w,
      sy: tgt.y, // "from" — top-right of imported (target)
      tx: src.x + src.w,
      ty: src.y + src.h, // "to"   — bottom-right of importer (source)
      fromColor: NODE_COLORS[tgt.type],
      toColor: NODE_COLORS[src.type],
    };
  }
  return {
    sx: src.x + src.w,
    sy: src.y, // "from" — top-right of source
    tx: tgt.x + tgt.w,
    ty: tgt.y + tgt.h, // "to"   — bottom-right of target
    fromColor: NODE_COLORS[src.type],
    toColor: NODE_COLORS[tgt.type],
  };
}

// ─── Path helper ─────────────────────────────────────────────────────────────

/** Horizontal cubic bezier: source on right, target on left */
function cubicH(sx: number, sy: number, tx: number, ty: number): string {
  const cx = (sx + tx) / 2;
  return `M${sx},${sy} C${cx},${sy} ${cx},${ty} ${tx},${ty}`;
}

/**
 * Rightward arc band for relation edges: wide at both ends, curves to the right.
 * Uses a quadratic bezier with the control point pushed rightward from the midpoint.
 *
 * For short downward arcs (dist < 2*hw), the target spread blends from vertical
 * toward horizontal so the arc stays visibly thick instead of producing an S-curve
 * artifact where the bezier overshoots the control point.
 */
function bandBubble(sx: number, sy: number, tx: number, ty: number): string {
  const hw = 8;
  const absDist = Math.abs(ty - sy);
  const bulge = Math.max(60, absDist * 0.4);
  const cpx = Math.max(sx, tx) + bulge;
  const cpy = (sy + ty) / 2;

  const vertFrac = ty > sy ? Math.max(0.5, Math.min(1, (ty - sy) / (2 * hw))) : 1;
  const horizFrac = 1 - vertFrac;

  return [
    `M${sx - hw},${sy}`,
    `Q${cpx},${cpy} ${tx - hw * horizFrac},${ty - hw * vertFrac}`,
    `L${tx + hw * horizFrac},${ty + hw * vertFrac}`,
    `Q${cpx},${cpy} ${sx + hw},${sy}`,
    "Z",
  ].join(" ");
}
