import { type Module, type Export, Doc, H1, H2, P, ref } from "tskb";

// ─── Registry ─────────────────────────────────────────────────────────────────

declare global {
  namespace tskb {
    interface Modules {
      "explorer.spa.node-base": Module<{
        desc: "Default node renderer for the canvas.";
        type: typeof import("packages/tskb/explorer-app/src/components/nodes/base.js");
      }>;

      "explorer.spa.node-index": Module<{
        desc: "Picks the right node renderer for a given node type.";
        type: typeof import("packages/tskb/explorer-app/src/components/nodes/index.js");
      }>;

      "explorer.spa.node-title": Module<{
        desc: "What a node is called and which colour its kind has, the same in the map, the outline and the panel.";
        type: typeof import("packages/tskb/explorer-app/src/components/nodes/title.js");
      }>;

      "explorer.spa.edge-renderer": Module<{
        desc: "Draws the edges between nodes on the canvas.";
        type: typeof import("packages/tskb/explorer-app/src/components/edges/EdgeRenderer.js");
      }>;

      "explorer.spa.boundary-renderer": Module<{
        desc: "Draws the boundary boxes on the map.";
        type: typeof import("packages/tskb/explorer-app/src/components/BoundaryRenderer.js");
      }>;
    }

    interface Exports {
      "explorer.spa.BaseNodeRenderer": Export<{
        desc: "Default node component. Draws any node as a card.";
        type: typeof import("packages/tskb/explorer-app/src/components/nodes/base.js").BaseNodeRenderer;
      }>;

      "explorer.spa.exportDisplayLabel": Export<{
        desc: "Name of an export as the explorer shows it, marked as a function or a class.";
        type: typeof import("packages/tskb/explorer-app/src/components/nodes/title.js").exportDisplayLabel;
      }>;

      "explorer.spa.createNodeRenderer": Export<{
        desc: "Builds a node renderer wired with the SPA's interaction callbacks.";
        type: typeof import("packages/tskb/explorer-app/src/components/nodes/index.js").createNodeRenderer;
      }>;

      "explorer.spa.buildStructureLinks": Export<{
        desc: "Derives parent–child links from the visible nodes.";
        type: typeof import("packages/tskb/explorer-app/src/components/edges/EdgeRenderer.js").buildStructureLinks;
      }>;

      "explorer.spa.renderStructureEdges": Export<{
        desc: "Draws parent–child edges on the canvas.";
        type: typeof import("packages/tskb/explorer-app/src/components/edges/EdgeRenderer.js").renderStructureEdges;
      }>;

      "explorer.spa.renderBoundaryGroups": Export<{
        desc: "Draws one labelled box per boundary.";
        type: typeof import("packages/tskb/explorer-app/src/components/BoundaryRenderer.js").renderBoundaryGroups;
      }>;
    }
  }
}

// ─── Refs ─────────────────────────────────────────────────────────────────────

const NodeBaseModule = ref as tskb.Modules["explorer.spa.node-base"];
const NodeIndexModule = ref as tskb.Modules["explorer.spa.node-index"];
const EdgeRendererModule = ref as tskb.Modules["explorer.spa.edge-renderer"];
const BoundaryRendererModule = ref as tskb.Modules["explorer.spa.boundary-renderer"];
const NodeTitleModule = ref as tskb.Modules["explorer.spa.node-title"];
const LaneEngineModule = ref as tskb.Modules["explorer.spa.lane-engine"];

const BaseNodeRendererExport = ref as tskb.Exports["explorer.spa.BaseNodeRenderer"];
const CreateNodeRendererExport = ref as tskb.Exports["explorer.spa.createNodeRenderer"];
const RenderBoundaryGroupsExport = ref as tskb.Exports["explorer.spa.renderBoundaryGroups"];

const NodeComponentTerm = ref as tskb.Terms["nodeComponent"];
const GhostNodeTerm = ref as tskb.Terms["ghostNode"];

// ─── Documentation ────────────────────────────────────────────────────────────

export default (
  <Doc explains="How are nodes, edges, and boundaries rendered on the canvas?">
    <H1>Nodes, edges, and boundaries</H1>

    <H2>Node components</H2>
    <P>
      {CreateNodeRendererExport} in {NodeIndexModule} returns the {NodeComponentTerm} that draws a
      node. Today that is always {BaseNodeRendererExport} from {NodeBaseModule}; a node type that
      needs its own look gets its own renderer there.
    </P>
    <P>
      A card shows the node's name, a bar in the colour of its kind, and how many docs and flows
      mention it. A button opens the code preview, and the pill on the right edge opens the
      children. A {GhostNodeTerm} is dashed and shows only its name.
    </P>
    <P>
      {NodeTitleModule} is the one place for names and kind colours. The colours themselves are
      defined in the stylesheet, so switching between the dark and the light theme needs no new
      render.
    </P>

    <H2>Edges</H2>
    <P>
      {EdgeRendererModule} draws three things: lines from parent to child, arcs for the relations
      and imports between nodes, and the lane titles. Arcs stay faint until one of their ends is
      selected, because drawn at full strength they hide the cards.
    </P>

    <H2>Boundaries</H2>
    <P>
      A folder with <code>detail.boundary</code> starts a boundary that holds everything inside it.{" "}
      {LaneEngineModule} reserves the room and computes the box; {BoundaryRendererModule} only draws
      it, through {RenderBoundaryGroupsExport}. The label keeps a readable size when the map is
      zoomed out. Boundaries ignore the mouse, so they never block a click on a card.
    </P>
  </Doc>
);
