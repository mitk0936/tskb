import { type Module, type Export, Doc, H1, H2, P, Snippet, Flow, Step, Relation, ref } from "tskb";
import { panelRouter, NodeView, RefsView } from "packages/tskb/explorer-app/src/router/index.js";
import { DocPanel } from "packages/tskb/explorer-app/src/ui/DocPanel.js";

// ─── Registry ─────────────────────────────────────────────────────────────────

type Router = typeof import("packages/tskb/explorer-app/src/router/Router.js").Router;

declare global {
  namespace tskb {
    interface Modules {
      "explorer.spa.doc-panel": Module<{
        desc: "Side panel host. Owns the chrome and renders whichever view the router has open.";
        type: typeof import("packages/tskb/explorer-app/src/ui/DocPanel.js");
      }>;

      "explorer.spa.router": Module<{
        desc: "Opens panel views as steps in the browser's history.";
        type: typeof import("packages/tskb/explorer-app/src/router/Router.js");
      }>;

      "explorer.spa.router-types": Module<{
        desc: "Shared types for panel views and router.";
        type: typeof import("packages/tskb/explorer-app/src/router/types.js");
      }>;

      "explorer.spa.router-index": Module<{
        desc: "Public re-exports of the panel router module.";
        type: typeof import("packages/tskb/explorer-app/src/router/index.js");
      }>;

      "explorer.spa.refs-view": Module<{
        desc: "Panel view listing every doc or flow that references a given node.";
        type: typeof import("packages/tskb/explorer-app/src/router/views/RefsView.js");
      }>;

      "explorer.spa.node-view": Module<{
        desc: "Panel view with everything the graph knows about one node, of any kind.";
        type: typeof import("packages/tskb/explorer-app/src/router/views/NodeView.js");
      }>;

      "explorer.spa.overview-view": Module<{
        desc: "What the panel shows while nothing is selected: the docs to read first and the rules to follow.";
        type: typeof import("packages/tskb/explorer-app/src/router/views/OverviewView.js");
      }>;

      "explorer.spa.details": Module<{
        desc: "HTML builders for a collapsible section and for a list row that links to a node.";
        type: typeof import("packages/tskb/explorer-app/src/router/components/Details.js");
      }>;

      "explorer.spa.accordion": Module<{
        desc: "Renders a list of docs or flows that open in place.";
        type: typeof import("packages/tskb/explorer-app/src/router/components/Accordion.js");
      }>;

      "explorer.spa.ref-links": Module<{
        desc: "Makes the node links inside a view work.";
        type: typeof import("packages/tskb/explorer-app/src/router/components/RefLinks.js");
      }>;

      "explorer.spa.relations": Module<{
        desc: "Turns the relations in a doc into visible blocks.";
        type: typeof import("packages/tskb/explorer-app/src/router/components/Relations.js");
      }>;

      "explorer.spa.node-label": Module<{
        desc: "Short names for nodes, as the panel shows them.";
        type: typeof import("packages/tskb/explorer-app/src/router/components/NodeLabel.js");
      }>;

      "explorer.spa.types": Module<{
        desc: "Shared types for the explorer SPA — node shapes, link kinds, and panel view callbacks.";
        type: typeof import("packages/tskb/explorer-app/src/types.js");
      }>;
    }

    interface Exports {
      "explorer.spa.DocPanel": Export<{
        desc: "The side panel. Shows whichever view the router has open.";
        type: typeof import("packages/tskb/explorer-app/src/ui/DocPanel.js").DocPanel;
      }>;

      "explorer.spa.Router": Export<{
        desc: "Opens panel views and finds the way back to them.";
        type: Router;
      }>;

      "explorer.spa.Router.registerView": Export<{
        desc: "Registers a view so it can be rebuilt from a URL.";
        type: InstanceType<Router>["registerView"];
      }>;

      "explorer.spa.Router.init": Export<{
        desc: "Starts keeping the URL and the panel in step, and restores the view the URL names.";
        type: InstanceType<Router>["init"];
      }>;

      "explorer.spa.Router.push": Export<{
        desc: "Opens a view as a new step in the history.";
        type: InstanceType<Router>["push"];
      }>;

      "explorer.spa.Router.back": Export<{
        desc: "Returns to the view before.";
        type: InstanceType<Router>["back"];
      }>;

      "explorer.spa.Router.close": Export<{
        desc: "Closes the open view. Going back opens it again.";
        type: InstanceType<Router>["close"];
      }>;

      "explorer.spa.Router.rewrite": Export<{
        desc: "Puts the open view's changed address in the URL.";
        type: InstanceType<Router>["rewrite"];
      }>;

      "explorer.spa.Router.refresh": Export<{
        desc: "Renders the current view again, for example when its data has arrived.";
        type: InstanceType<Router>["refresh"];
      }>;

      "explorer.spa.panelRouter": Export<{
        desc: "Default Router instance shared across the SPA.";
        type: typeof import("packages/tskb/explorer-app/src/router/Router.js").panelRouter;
      }>;

      "explorer.spa.RefsView": Export<{
        desc: "View that lists the docs or flows that mention a node.";
        type: typeof import("packages/tskb/explorer-app/src/router/views/RefsView.js").RefsView;
      }>;

      "explorer.spa.NodeView": Export<{
        desc: "View that shows one node: what it is, its content, and what it is connected to.";
        type: typeof import("packages/tskb/explorer-app/src/router/views/NodeView.js").NodeView;
      }>;

      "explorer.spa.OverviewView": Export<{
        desc: "The resting view of the panel.";
        type: typeof import("packages/tskb/explorer-app/src/router/views/OverviewView.js").OverviewView;
      }>;

      "explorer.spa.renderAccordion": Export<{
        desc: "Builds the docs/flows accordion HTML.";
        type: typeof import("packages/tskb/explorer-app/src/router/components/Accordion.js").renderAccordion;
      }>;

      "explorer.spa.wireRefs": Export<{
        desc: "Makes the node links under an element work: names, hover cards, and clicks.";
        type: typeof import("packages/tskb/explorer-app/src/router/components/RefLinks.js").wireRefs;
      }>;

      "explorer.spa.enhanceRelations": Export<{
        desc: "Turns the relations under an element into visible blocks that name both nodes.";
        type: typeof import("packages/tskb/explorer-app/src/router/components/Relations.js").enhanceRelations;
      }>;

      "explorer.spa.shortNodeLabel": Export<{
        desc: "Short name of a node, as the panel shows it.";
        type: typeof import("packages/tskb/explorer-app/src/router/components/NodeLabel.js").shortNodeLabel;
      }>;

      "explorer.spa.NodeRefHooks": Export<{
        desc: "Callbacks the host gives to panel views for graph lookups and navigation side effects.";
        type: import("packages/tskb/explorer-app/src/types.js").NodeRefHooks;
      }>;
    }
  }
}

// ─── Refs ─────────────────────────────────────────────────────────────────────

const DocPanelModule = ref as tskb.Modules["explorer.spa.doc-panel"];
const RouterModule = ref as tskb.Modules["explorer.spa.router"];
const RouterTypesModule = ref as tskb.Modules["explorer.spa.router-types"];
const NodeViewModule = ref as tskb.Modules["explorer.spa.node-view"];
const DetailsModule = ref as tskb.Modules["explorer.spa.details"];
const AccordionModule = ref as tskb.Modules["explorer.spa.accordion"];
const RefLinksModule = ref as tskb.Modules["explorer.spa.ref-links"];
const NodeLabelModule = ref as tskb.Modules["explorer.spa.node-label"];
const RelationsModule = ref as tskb.Modules["explorer.spa.relations"];
const TermCardModule = ref as tskb.Modules["explorer.spa.term-card"];
const DomTooltipModule = ref as tskb.Modules["explorer.spa.dom-tooltip"];

const DocPanelExport = ref as tskb.Exports["explorer.spa.DocPanel"];
const RouterExport = ref as tskb.Exports["explorer.spa.Router"];
const RegisterViewExport = ref as tskb.Exports["explorer.spa.Router.registerView"];
const InitExport = ref as tskb.Exports["explorer.spa.Router.init"];
const PushExport = ref as tskb.Exports["explorer.spa.Router.push"];
const RewriteExport = ref as tskb.Exports["explorer.spa.Router.rewrite"];
const RefreshExport = ref as tskb.Exports["explorer.spa.Router.refresh"];
const PanelRouterExport = ref as tskb.Exports["explorer.spa.panelRouter"];
const RefsViewExport = ref as tskb.Exports["explorer.spa.RefsView"];
const NodeViewExport = ref as tskb.Exports["explorer.spa.NodeView"];
const OverviewViewExport = ref as tskb.Exports["explorer.spa.OverviewView"];
const RenderAccordionExport = ref as tskb.Exports["explorer.spa.renderAccordion"];
const WireRefsExport = ref as tskb.Exports["explorer.spa.wireRefs"];
const ShortNodeLabelExport = ref as tskb.Exports["explorer.spa.shortNodeLabel"];
const EnhanceRelationsExport = ref as tskb.Exports["explorer.spa.enhanceRelations"];
const ExportDisplayLabelExport = ref as tskb.Exports["explorer.spa.exportDisplayLabel"];
const NodeRefHooksExport = ref as tskb.Exports["explorer.spa.NodeRefHooks"];

const MountExport = ref as tskb.Exports["explorer.spa.ExplorerApp.mount"];
const LoadInitialDataExport = ref as tskb.Exports["explorer.spa.ExplorerApp.loadInitialData"];
const SelectNodeExport = ref as tskb.Exports["explorer.spa.ExplorerApp.selectNode"];

// ─── Documentation ────────────────────────────────────────────────────────────

export default (
  <Doc explains="How does the doc panel host and route addressable views?">
    <H1>Doc panel and router</H1>

    <H2>Panel host</H2>
    <P>
      {DocPanelExport} in {DocPanelModule} is only a frame. It shows whichever view{" "}
      {PanelRouterExport} has open and leaves the content to that view.
    </P>

    <P>
      Two views can be opened. {NodeViewExport} shows one node and is what selecting anything opens.{" "}
      {RefsViewExport} lists the docs or flows that mention a node. With nothing open the panel
      shows {OverviewViewExport}, its resting view. That one has no address and is not registered
      with the router.
    </P>

    <H2>Router and views</H2>
    <P>
      To open something, make a view and push it. {RouterExport} adds it to the browser's own
      history, so the Back button of the panel and the one of the browser do the same thing.
    </P>
    <P>
      Going back, opening a link and reloading all build the view again from its address; no old
      view is kept. {RegisterViewExport} tells the router how. So everything the reader can change
      inside a view has to be part of its address. {RefsViewExport} puts the doc being read in it
      and calls {RewriteExport} when that changes. Without that, going back would show the first doc
      of the list and not the one the reader left.
    </P>
    <P>Boot wiring (run once in mount):</P>
    <Snippet
      code={() => {
        const deps = {
          getNode: () => undefined,
          getRefsFor: () => [],
          onNodeRef: () => {},
          onPointAt: () => false,
          onNodeHighlight: () => {},
          onNodePrefetch: async () => {},
          onRelationHighlight: () => {},
          getRefMeta: () => undefined,
          getLinks: () => [],
          getChildren: () => [],
          onShowOnMap: () => {},
          onPassage: () => {},
          onStep: () => {},
          onAddressChange: () => panelRouter.rewrite(),
          onViewReady: () => {},
        };

        // Shell subscribes — every view change re-renders the panel
        new DocPanel(panelRouter);

        // Bind deps into a factory closure, for building views from their address
        panelRouter.registerView(RefsView, deps);
        panelRouter.registerView(NodeView, deps);

        // Follow the history; opens the view the address names
        panelRouter.init();
      }}
    />
    <P>The contract a view has to meet is in {RouterTypesModule}.</P>

    <H2>Reusable components</H2>
    <P>
      {RenderAccordionExport} in {AccordionModule} shows docs or flows that open in place, and{" "}
      {DetailsModule} builds the sections of {NodeViewModule}. {WireRefsExport} in {RefLinksModule}{" "}
      makes node links work: names, hover cards from {DomTooltipModule}, and clicks. Views call it
      themselves at the end of each render.
    </P>
    <P>
      Views made for reading (a doc, a flow, a list of them) pass <code>keepOpen</code> to{" "}
      {WireRefsExport}. The first click on a piece of code then only points at it in the graph and
      on the map; a second click opens its details. Docs and flows open right away. A term never
      opens: {TermCardModule} explains it next to the word.
    </P>
    <P>
      A view whose node is not loaded yet starts the load while it renders, then calls{" "}
      <code>onViewReady</code> from {NodeRefHooksExport} to be rendered again.
    </P>

    <H2>Relations</H2>
    <P>
      A relation in a doc reaches the browser as an empty marker with the two nodes and the label.{" "}
      {EnhanceRelationsExport} in {RelationsModule} turns it into a visible block, and hovering that
      block highlights the arc on the map. Call it before {WireRefsExport}, which then treats the
      two nodes like any other link.
    </P>

    <H2>Reference labels</H2>
    <P>
      A link shows a short name, never a registry key. {ExportDisplayLabelExport} names exports, and{" "}
      {ShortNodeLabelExport} in {NodeLabelModule} names the rest after the last part of their path.
      The full path is in the hover card. When a name is only known after the node has loaded, the
      link alone is updated, so what the reader has opened stays open.
    </P>

    <Relation from={DocPanelModule} to={RouterModule} label="subscribes to" />

    <Flow
      name="router-setup"
      desc="The page loads: the panel connects to the router, and the view named by the URL is restored"
    >
      <Step node={MountExport} label="sets up the panel" />
      <Step node={DocPanelExport} label="starts following the router" />
      <Step node={RegisterViewExport} label="tells the router how to rebuild each view" />
      <Step node={InitExport} label="opens the view the URL names, if any" />
    </Flow>

    <Flow
      name="router-push"
      desc="The reader opens something: its view becomes a new step in the history, and the panel shows it"
    >
      <Step node={SelectNodeExport} label="makes a view for the picked node" />
      <Step node={PushExport} label="adds it to the history, with its address" />
      <Step node={DocPanelExport} label="clears the panel and asks the view to render" />
      <Step node={NodeViewExport} label="writes its content" />
      <Step node={WireRefsExport} label="makes the links in it work" />
    </Flow>

    <Flow
      name="router-hash-restore"
      desc="The reader goes back, forward, or opens a link: the view is rebuilt from the URL"
    >
      <Step node={RouterModule} label="sees the new address and finds the matching kind of view" />
      <Step
        node={NodeViewExport}
        label="is made again from the URL, or refused if the URL makes no sense"
      />
      <Step node={DocPanelExport} label="shows it, even while its data is still loading" />
    </Flow>

    <Flow
      name="router-refresh-after-load"
      desc="A view opened from a link was shown before its data; it is shown again once the data arrives"
    >
      <Step node={LoadInitialDataExport} label="receives the data" />
      <Step node={RefreshExport} label="asks for the same view again" />
      <Step node={DocPanelExport} label="shows it, now complete" />
    </Flow>
  </Doc>
);
