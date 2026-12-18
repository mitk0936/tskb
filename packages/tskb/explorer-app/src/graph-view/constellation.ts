import * as d3 from "d3";
import type { KnowledgeGraph } from "./model";

export interface Point {
  x: number;
  y: number;
}

/** Work allowed for the layout, in node-steps, so a very large repo still opens quickly. */
const WORK = 150_000;

export const radiusOf = (degree: number): number => 3.5 + Math.sqrt(degree) * 1.7;

/**
 * Gives every node a place, with connected nodes close together. Starts from fixed
 * positions and uses no randomness, so a repo looks the same on every visit.
 */
export function layoutConstellation(graph: KnowledgeGraph): Map<string, Point> {
  interface SimNode extends d3.SimulationNodeDatum {
    id: string;
    r: number;
  }
  const nodes: SimNode[] = [...graph.nodes.values()].map((n) => ({
    id: n.id,
    r: radiusOf(n.degree),
  }));
  const links = graph.edges.map((e) => ({ source: e.source, target: e.target, type: e.type }));
  const sim = d3
    .forceSimulation(nodes)
    .force(
      "link",
      d3
        .forceLink<SimNode, (typeof links)[number] & d3.SimulationLinkDatum<SimNode>>(links)
        .id((n) => n.id)
        .distance((l) => (l.type === "contains" ? 36 : 70))
    )
    .force("charge", d3.forceManyBody<SimNode>().strength(-150).distanceMax(600))
    .force("x", d3.forceX(0).strength(0.045))
    .force("y", d3.forceY(0).strength(0.06))
    .force(
      "collide",
      d3.forceCollide<SimNode>((n) => n.r + 5)
    )
    .stop();
  sim.tick(Math.max(40, Math.min(300, Math.round(WORK / Math.max(1, nodes.length)))));
  return new Map(nodes.map((n) => [n.id, { x: n.x!, y: n.y! }]));
}
