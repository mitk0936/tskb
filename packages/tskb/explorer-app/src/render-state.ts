import type { PositionedNode } from "./types";
import type { LaneLayout } from "./layout/lane-engine";
import {
  buildStructureLinks,
  buildRelationLinks,
  type StructureLink,
  type RelationLink,
} from "./components/edges/EdgeRenderer";
import type { GraphStore } from "./store/graph-store";

export type { StructureLink, RelationLink };

export interface RenderState {
  allNodes: PositionedNode[];
  structureLinks: StructureLink[];
  relationLinks: RelationLink[];
  /** Nodes to keep lit while the rest dims; null when nothing should dim. */
  litIds: Set<string> | null;
}

/**
 * Pure computation: derives everything the renderers need from store + layout + focus.
 * No D3, no DOM — fully testable in isolation.
 *
 * `focusIds` are the nodes being pointed at (search matches, a flow's steps). Their
 * ancestors stay lit too, so a match inside a closed folder still shows where it is.
 * When the map can draw none of them, nothing dims: a fully faded map says nothing.
 */
export function computeRenderState(
  store: GraphStore,
  layout: LaneLayout,
  focusIds: Iterable<string> | null
): RenderState {
  const allNodes = [...layout.structureNodes, ...layout.externalNodes];
  const structureLinks = buildStructureLinks(layout.structureNodes);
  const relationLinks = buildRelationLinks(allNodes, store.meta?.crossEdges ?? []);

  let litIds: Set<string> | null = null;
  if (focusIds) {
    const parentOf = store.meta?.parentOf ?? {};
    const lit = new Set<string>();
    for (const focusId of focusIds) {
      let id: string | undefined = focusId;
      while (id && !lit.has(id)) {
        lit.add(id);
        id = parentOf[id];
      }
    }
    if (allNodes.some((n) => lit.has(n.id))) litIds = lit;
  }

  return { allNodes, structureLinks, relationLinks, litIds };
}
