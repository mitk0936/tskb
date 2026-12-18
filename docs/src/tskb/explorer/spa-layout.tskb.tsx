import { type Module, type Export, Doc, H1, P, List, Li, Relation, ref } from "tskb";

// ─── Registry ─────────────────────────────────────────────────────────────────

declare global {
  namespace tskb {
    interface Modules {
      "explorer.spa.lane-engine": Module<{
        desc: "Lays out visible nodes on the canvas.";
        type: typeof import("packages/tskb/explorer-app/src/layout/lane-engine.js");
      }>;
    }

    interface Exports {
      "explorer.spa.computeLayout": Export<{
        desc: "Computes positions for all visible nodes.";
        type: typeof import("packages/tskb/explorer-app/src/layout/lane-engine.js").computeLayout;
      }>;

      "explorer.spa.buildVisibleTree": Export<{
        desc: "The tree of nodes that are visible right now. The map and the outline both draw it.";
        type: typeof import("packages/tskb/explorer-app/src/layout/lane-engine.js").buildVisibleTree;
      }>;
    }
  }
}

// ─── Refs ─────────────────────────────────────────────────────────────────────

const LaneEngineModule = ref as tskb.Modules["explorer.spa.lane-engine"];
const ComputeLayoutExport = ref as tskb.Exports["explorer.spa.computeLayout"];
const BuildVisibleTreeExport = ref as tskb.Exports["explorer.spa.buildVisibleTree"];
const SidebarModule = ref as tskb.Modules["explorer.spa.sidebar"];
const BoundaryRendererModule = ref as tskb.Modules["explorer.spa.boundary-renderer"];
const LaneTerm = ref as tskb.Terms["explorerLane"];

// ─── Documentation ────────────────────────────────────────────────────────────

export default (
  <Doc explains="How does the lane engine decide where a node goes?">
    <H1>Map layout</H1>
    <P>
      {LaneEngineModule} computes every position in one pass. The map has two {LaneTerm}s:{" "}
      <strong>Structure</strong> (folders, modules, files, exports) and, below it,{" "}
      <strong>Externals</strong>. Docs, flows and terms are not drawn on the map: they can be found
      in the outline, the search results and the panel.
    </P>
    <P>{ComputeLayoutExport} follows three rules:</P>
    <List>
      <Li>Each level of depth is a column, so the tree grows to the right.</Li>
      <Li>
        A parent is level with its first child. Opening a folder pushes down what is below it, and
        moves nothing else. The reader keeps their place.
      </Li>
      <Li>
        Every subtree owns a rectangle that no other node enters. This is what lets{" "}
        {BoundaryRendererModule} draw a boundary as a plain box that holds its members and nothing
        else.
      </Li>
    </List>
    <P>
      {BuildVisibleTreeExport} decides which nodes are visible. {SidebarModule} draws the same tree,
      so the map and the outline cannot show different things open.
    </P>

    <Relation from={SidebarModule} to={BuildVisibleTreeExport} label="draws the same tree from" />
  </Doc>
);
