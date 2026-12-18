import { type Module, type Export, Doc, H1, P, Flow, Step, Relation, ref } from "tskb";

// ─── Registry ─────────────────────────────────────────────────────────────────

type ExplorerApp = typeof import("packages/tskb/explorer-app/src/main.js").ExplorerApp;

declare global {
  namespace tskb {
    interface Modules {
      "explorer.spa.main": Module<{
        desc: "Entry point of the explorer SPA.";
        type: typeof import("packages/tskb/explorer-app/src/main.js");
      }>;

      "explorer.spa.render-state": Module<{
        desc: "Pure render state. The boundary between app logic and D3 rendering.";
        type: typeof import("packages/tskb/explorer-app/src/render-state.js");
      }>;
    }

    interface Exports {
      "explorer.spa.ExplorerApp": Export<{
        desc: "Top-level controller for the explorer SPA.";
        type: ExplorerApp;
      }>;

      // ── mount phase ────────────────────────────────────────────────────────

      "explorer.spa.ExplorerApp.mount": Export<{
        desc: "Boots the SPA. Call once on startup.";
        type: InstanceType<ExplorerApp>["mount"];
      }>;

      "explorer.spa.ExplorerApp.setupCanvas": Export<{
        desc: "Creates the SVG layers and wires zoom and pan.";
        type: InstanceType<ExplorerApp>["setupCanvas"];
      }>;

      "explorer.spa.ExplorerApp.setupTooltips": Export<{
        desc: "Sets up the hover tooltip and the code preview popup.";
        type: InstanceType<ExplorerApp>["setupTooltips"];
      }>;

      "explorer.spa.ExplorerApp.setupRenderer": Export<{
        desc: "Builds the node renderer with its interaction callbacks.";
        type: InstanceType<ExplorerApp>["setupRenderer"];
      }>;

      "explorer.spa.ExplorerApp.setupShell": Export<{
        desc: "Wires everything around the map: outline, toolbar, column widths, theme, keyboard shortcuts.";
        type: InstanceType<ExplorerApp>["setupShell"];
      }>;

      "explorer.spa.ExplorerApp.setupSearch": Export<{
        desc: "Creates the search worker and connects the search box to the results list.";
        type: InstanceType<ExplorerApp>["setupSearch"];
      }>;

      "explorer.spa.ExplorerApp.loadInitialData": Export<{
        desc: "Loads the meta chunk and shows or hides the global spinner.";
        type: InstanceType<ExplorerApp>["loadInitialData"];
      }>;

      "explorer.spa.ExplorerApp.render": Export<{
        desc: "Re-runs the render loop. Computes state, then draws.";
        type: InstanceType<ExplorerApp>["render"];
      }>;

      "explorer.spa.computeRenderState": Export<{
        desc: "Pure function that produces the render state from the store, the layout, and the nodes in focus.";
        type: typeof import("packages/tskb/explorer-app/src/render-state.js").computeRenderState;
      }>;

      "explorer.spa.ExplorerApp.onExpand": Export<{
        desc: "Handles expand and collapse for folders and modules.";
        type: InstanceType<ExplorerApp>["onExpand"];
      }>;

      "explorer.spa.ExplorerApp.selectNode": Export<{
        desc: "Selects a node: opens its details in the panel.";
        type: InstanceType<ExplorerApp>["selectNode"];
      }>;

      "explorer.spa.ExplorerApp.onRouteChange": Export<{
        desc: "Makes the graph, the map and the outline follow the open view.";
        type: InstanceType<ExplorerApp>["onRouteChange"];
      }>;

      "explorer.spa.ExplorerApp.followInGraph": Export<{
        desc: "Draws the graph around what the panel shows.";
        type: InstanceType<ExplorerApp>["followInGraph"];
      }>;

      "explorer.spa.ExplorerApp.goToStep": Export<{
        desc: "Looks at one step of the open flow in the graph, the map and the panel.";
        type: InstanceType<ExplorerApp>["goToStep"];
      }>;

      "explorer.spa.ExplorerApp.reveal": Export<{
        desc: "Opens the folders around a node and brings it into view on the map.";
        type: InstanceType<ExplorerApp>["reveal"];
      }>;

      "explorer.spa.ExplorerApp.pointAt": Export<{
        desc: "Shows a node on the map while the open doc or flow stays in the panel.";
        type: InstanceType<ExplorerApp>["pointAt"];
      }>;

      "explorer.spa.ExplorerApp.showOnMap": Export<{
        desc: "Opens the map down to a set of nodes, frames them, and dims the rest.";
        type: InstanceType<ExplorerApp>["showOnMap"];
      }>;

      "explorer.spa.ExplorerApp.collapseDescendants": Export<{
        desc: "Collapses a folder and everything inside it.";
        type: InstanceType<ExplorerApp>["collapseDescendants"];
      }>;

      "explorer.spa.ExplorerApp.prefetchNodeChunk": Export<{
        desc: "Loads the chunks needed to resolve a node, without expanding it on the canvas.";
        type: InstanceType<ExplorerApp>["prefetchNodeChunk"];
      }>;
    }
  }
}

// ─── Refs ─────────────────────────────────────────────────────────────────────

const ExplorerAppExport = ref as tskb.Exports["explorer.spa.ExplorerApp"];
const MountExport = ref as tskb.Exports["explorer.spa.ExplorerApp.mount"];
const SetupCanvasExport = ref as tskb.Exports["explorer.spa.ExplorerApp.setupCanvas"];
const SetupShellExport = ref as tskb.Exports["explorer.spa.ExplorerApp.setupShell"];
const SelectNodeExport = ref as tskb.Exports["explorer.spa.ExplorerApp.selectNode"];
const OnRouteChangeExport = ref as tskb.Exports["explorer.spa.ExplorerApp.onRouteChange"];
const RevealExport = ref as tskb.Exports["explorer.spa.ExplorerApp.reveal"];
const PointAtExport = ref as tskb.Exports["explorer.spa.ExplorerApp.pointAt"];
const ShowOnMapExport = ref as tskb.Exports["explorer.spa.ExplorerApp.showOnMap"];
const SetupSearchExport = ref as tskb.Exports["explorer.spa.ExplorerApp.setupSearch"];
const LoadInitialDataExport = ref as tskb.Exports["explorer.spa.ExplorerApp.loadInitialData"];
const RenderExport = ref as tskb.Exports["explorer.spa.ExplorerApp.render"];
const OnExpandExport = ref as tskb.Exports["explorer.spa.ExplorerApp.onExpand"];

const PushExport = ref as tskb.Exports["explorer.spa.Router.push"];
const RouterExport = ref as tskb.Exports["explorer.spa.Router"];
const NodeViewExport = ref as tskb.Exports["explorer.spa.NodeView"];

const TermCardModule = ref as tskb.Modules["explorer.spa.term-card"];
const MainModule = ref as tskb.Modules["explorer.spa.main"];
const StoreModule = ref as tskb.Modules["explorer.spa.store"];
const LoaderModule = ref as tskb.Modules["explorer.spa.loader"];
const NodeBaseModule = ref as tskb.Modules["explorer.spa.node-base"];
const EdgeRendererModule = ref as tskb.Modules["explorer.spa.edge-renderer"];

const ComputeLayoutExport = ref as tskb.Exports["explorer.spa.computeLayout"];
const ComputeRenderStateExport = ref as tskb.Exports["explorer.spa.computeRenderState"];
const RenderStateModule = ref as tskb.Modules["explorer.spa.render-state"];
const ShowNodeSpinnerExport = ref as tskb.Exports["explorer.spa.showNodeSpinner"];
const BoundaryRendererModule = ref as tskb.Modules["explorer.spa.boundary-renderer"];

// ─── Documentation ────────────────────────────────────────────────────────────

export default (
  <Doc explains="How does ExplorerApp keep the map, the outline, and the panel in step?">
    <H1>ExplorerApp</H1>
    <P>
      {ExplorerAppExport} in {MainModule} is the one controller of the explorer SPA. It holds what
      is open, what is selected, and what is searched for; the other parts only draw that and report
      clicks back.
    </P>
    <P>
      {RenderExport} hands all logic to {ComputeRenderStateExport} in {RenderStateModule}, which
      needs no browser. Keep new logic there, so it can be tested without one.
    </P>
    <P>
      Selection has one source: {RouterExport}. Picking a node in the graph, on the map, in the
      outline, in the search results or in the panel only pushes its view; {OnRouteChangeExport}{" "}
      then marks the node everywhere. That is why every selection has a link, and why back and
      forward work. Do not store a second "selected node" that something else can change.
    </P>
    <P>
      Reading comes first: nothing but the reader's own choice may close a doc or flow. A link
      inside one goes through {PointAtExport}, which marks the node on the map and leaves the panel
      alone. That mark is not a selection, has no link, and ends when the panel shows another view.
      A term is explained by {TermCardModule} and opens nothing. A click on an empty part of the map
      or the graph does nothing.
    </P>
    <Relation from={NodeViewExport} to={ShowOnMapExport} label="asks to frame its nodes" />
    <Flow
      name="explorer-app-boot"
      desc="The page loads: the explorer sets itself up, loads the top of the graph, and draws it"
    >
      <Step node={MountExport} label="starts everything" />
      <Step node={SetupCanvasExport} label="prepares the map, with zoom and pan" />
      <Step
        node={SetupShellExport}
        label="connects the outline, the toolbar, the theme and the shortcuts"
      />
      <Step node={SetupSearchExport} label="starts the search worker" />
      <Step node={LoadInitialDataExport} label="loads the top of the graph" />
      <Step node={StoreModule} label="keeps it and reports the change" />
      <Step node={RenderExport} label="draws the first view" />
    </Flow>

    <Flow
      name="explorer-app-render"
      desc="Something changed: positions and highlights are worked out again, then drawn"
    >
      <Step node={RenderExport} label="runs after new data or an interaction" />
      <Step node={ComputeLayoutExport} label="gives every visible node its place" />
      <Step node={ComputeRenderStateExport} label="decides which links to draw and what to dim" />
      <Step node={BoundaryRendererModule} label="draws the boundary boxes" />
      <Step node={EdgeRendererModule} label="draws the links" />
      <Step node={NodeBaseModule} label="draws the cards" />
    </Flow>

    <Flow
      name="explorer-app-expand"
      desc="The reader opens a folder: its contents are loaded if needed and appear on the map"
    >
      <Step node={NodeBaseModule} label="reports that the reader opened a card" />
      <Step node={OnExpandExport} label="marks the folder as open" />
      <Step node={ShowNodeSpinnerExport} label="shows that the contents are on their way" />
      <Step node={LoaderModule} label="loads the contents, or takes them from its cache" />
      <Step node={StoreModule} label="keeps them and reports the change" />
      <Step node={RenderExport} label="draws the folder open" />
    </Flow>

    <Flow
      name="explorer-app-select"
      desc="A node is picked anywhere in the app: its details open, and the map and outline follow"
    >
      <Step node={SelectNodeExport} label="receives the picked node" />
      <Step node={PushExport} label="adds the node's view to the history" />
      <Step node={NodeViewExport} label="renders the node's details in the panel" />
      <Step node={OnRouteChangeExport} label="marks the node on the map and in the outline" />
      <Step node={RevealExport} label="opens its folders and brings it into view" />
    </Flow>
  </Doc>
);
