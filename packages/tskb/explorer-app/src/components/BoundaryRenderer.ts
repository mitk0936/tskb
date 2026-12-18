import * as d3 from "d3";
import { BOUNDARY_PAD, type BoundaryBox } from "../layout/lane-engine";

type Layer = d3.Selection<SVGGElement, unknown, null, undefined>;

const LABEL_INSET = 12;
/** How far labels may outgrow the map when it is zoomed out. */
const MAX_LABEL_SCALE = 2;

/**
 * Draws one outline per boundary, around its whole visible subtree, with its name
 * in the strip the layout keeps free above it. The boxes come from the layout, so
 * an outline never cuts through a card, and nested boundaries sit inside each other.
 */
export function renderBoundaryGroups(layer: Layer, boxes: BoundaryBox[], zoomK: number): void {
  const groups = layer
    .selectAll<SVGGElement, BoundaryBox>("g.boundary-group")
    .data(boxes, (d) => d.id);

  groups.exit().remove();

  const entered = groups
    .enter()
    .append("g")
    .attr("class", "boundary-group")
    .style("pointer-events", "none");
  entered
    .append("rect")
    .attr("class", "boundary-box")
    .attr("rx", 10)
    .each(function (d) {
      place(d3.select(this), d);
    });
  entered.append("g").attr("class", "boundary-label").append("text");

  const merged = entered.merge(groups).order();
  // select() hands each label its group's fresh box, which the transform below reads.
  merged
    .select<SVGGElement>(".boundary-label")
    .select("text")
    .text((d) => d.name);
  merged.select<SVGRectElement>(".boundary-box").each(function (d) {
    place(d3.select(this).transition().duration(220).ease(d3.easeCubicOut), d);
  });

  applyBoundaryLabelTransforms(layer, zoomK);
}

function place(
  rect:
    | d3.Selection<SVGRectElement, unknown, null, undefined>
    | d3.Transition<SVGRectElement, unknown, null, undefined>,
  box: BoundaryBox
): void {
  // Selection and Transition share attr() at runtime but not as one callable type.
  const target = rect as d3.Selection<SVGRectElement, unknown, null, undefined>;
  target.attr("x", box.x).attr("y", box.y).attr("width", box.w).attr("height", box.h);
}

/**
 * Keeps boundary names readable when the map is zoomed out: they shrink slower
 * than the map, but stop growing before they get wider than their own box. Called
 * on every zoom tick.
 */
export function applyBoundaryLabelTransforms(layer: Layer, zoomK: number): void {
  layer.selectAll<SVGGElement, BoundaryBox>(".boundary-label").attr("transform", (d) => {
    const fits = (d.w - LABEL_INSET * 2) / (d.name.length * 7);
    const scale = Math.max(1, Math.min(1 / zoomK, MAX_LABEL_SCALE, fits));
    return `translate(${d.x + LABEL_INSET},${d.y + BOUNDARY_PAD.top - 10}) scale(${scale})`;
  });
}
