import { type File, Doc, H1, P, List, Li, ref } from "tskb";

// ─── Registry ─────────────────────────────────────────────────────────────────

declare global {
  namespace tskb {
    interface Files {
      "explorer.spa.html": File<{
        desc: "HTML entry point for the explorer SPA. Defines the toolbar, outline, canvas, and side-panel skeleton.";
        path: "/packages/tskb/explorer-app/index.html";
      }>;
    }
  }
}

// ─── Refs ─────────────────────────────────────────────────────────────────────

const HtmlFile = ref as tskb.Files["explorer.spa.html"];
const MainModule = ref as tskb.Modules["explorer.spa.main"];
const ChunkTypesModule = ref as tskb.Modules["explorer.spa.chunk-types"];
const LaneEngineModule = ref as tskb.Modules["explorer.spa.lane-engine"];
const GraphViewModule = ref as tskb.Modules["explorer.spa.graph-view"];
const NodeBaseModule = ref as tskb.Modules["explorer.spa.node-base"];
const NodeTooltipModule = ref as tskb.Modules["explorer.spa.node-tooltip"];
const SidebarModule = ref as tskb.Modules["explorer.spa.sidebar"];
const DocPanelModule = ref as tskb.Modules["explorer.spa.doc-panel"];

// ─── Documentation ────────────────────────────────────────────────────────────

export default (
  <Doc explains="What are the main parts of the explorer SPA?">
    <H1>Explorer SPA</H1>
    <P>
      {HtmlFile} defines the toolbar and the three columns: outline, map, details. {MainModule}{" "}
      brings them to life. The app is built before the package is published, so users never build
      it.
    </P>
    <P>The SPA is split into seven layers, each documented separately:</P>
    <List>
      <Li>
        <strong>Data layer</strong> ({ChunkTypesModule}) — loads and caches chunks of the graph on
        demand.
      </Li>
      <Li>
        <strong>Layout</strong> ({LaneEngineModule}) — arranges the visible code in columns by
        depth, with the external dependencies below.
      </Li>
      <Li>
        <strong>Graph</strong> ({GraphViewModule}) — the other way to look at the repo: what is
        connected to what, with docs, flows and terms included.
      </Li>
      <Li>
        <strong>Nodes, edges, and boundaries</strong> ({NodeBaseModule}) — draws the cards, parent–
        child edges, and architectural boundary outlines.
      </Li>
      <Li>
        <strong>Tooltips and spinners</strong> ({NodeTooltipModule}) — hover, code-preview, and
        per-node loading overlays that track their anchors as the canvas pans and zooms.
      </Li>
      <Li>
        <strong>Outline and search results</strong> ({SidebarModule}) — the left column: the same
        tree as the map, plus lists of docs, flows and terms, which the map does not draw.
      </Li>
      <Li>
        <strong>Doc panel</strong> ({DocPanelModule}) — the right column, which shows one view at a
        time. Every view has an address.
      </Li>
    </List>
  </Doc>
);
