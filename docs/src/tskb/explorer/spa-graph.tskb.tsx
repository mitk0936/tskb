import {
  type Module,
  type Export,
  Doc,
  H1,
  H2,
  P,
  List,
  Li,
  Flow,
  Step,
  Relation,
  ref,
} from "tskb";

// ─── Registry ─────────────────────────────────────────────────────────────────

type GraphView = typeof import("packages/tskb/explorer-app/src/graph-view/GraphView.js").GraphView;

declare global {
  namespace tskb {
    interface Modules {
      "explorer.spa.graph-view": Module<{
        desc: "Draws the graph and handles its pointer and its movement.";
        type: typeof import("packages/tskb/explorer-app/src/graph-view/GraphView.js");
      }>;

      "explorer.spa.graph-model": Module<{
        desc: "The nodes and links the graph view can show.";
        type: typeof import("packages/tskb/explorer-app/src/graph-view/model.js");
      }>;

      "explorer.spa.graph-scene": Module<{
        desc: "Places one node and its connections, or the steps of one flow.";
        type: typeof import("packages/tskb/explorer-app/src/graph-view/scene.js");
      }>;

      "explorer.spa.graph-constellation": Module<{
        desc: "Places the whole graph at once, with connected nodes close together.";
        type: typeof import("packages/tskb/explorer-app/src/graph-view/constellation.js");
      }>;

      "explorer.spa.step-bar": Module<{
        desc: "Buttons that walk through the open flow.";
        type: typeof import("packages/tskb/explorer-app/src/ui/StepBar.js");
      }>;
    }

    interface Exports {
      "explorer.spa.buildGraph": Export<{
        desc: "Builds the graph view's nodes and links from the first chunk.";
        type: typeof import("packages/tskb/explorer-app/src/graph-view/model.js").buildGraph;
      }>;

      "explorer.spa.nodeScene": Export<{
        desc: "Places one node in the middle of everything it is connected to.";
        type: typeof import("packages/tskb/explorer-app/src/graph-view/scene.js").nodeScene;
      }>;

      "explorer.spa.flowScene": Export<{
        desc: "Places the steps of a flow along a path.";
        type: typeof import("packages/tskb/explorer-app/src/graph-view/scene.js").flowScene;
      }>;

      "explorer.spa.GraphView": Export<{
        desc: "The graph view.";
        type: GraphView;
      }>;

      "explorer.spa.GraphView.show": Export<{
        desc: "Moves from what is drawn now to another scene.";
        type: InstanceType<GraphView>["show"];
      }>;

      "explorer.spa.GraphView.setStep": Export<{
        desc: "Looks at one step of the open flow, or at all of them.";
        type: InstanceType<GraphView>["setStep"];
      }>;
    }
  }
}

// ─── Refs ─────────────────────────────────────────────────────────────────────

const GraphViewModule = ref as tskb.Modules["explorer.spa.graph-view"];
const ModelModule = ref as tskb.Modules["explorer.spa.graph-model"];
const SceneModule = ref as tskb.Modules["explorer.spa.graph-scene"];
const ConstellationModule = ref as tskb.Modules["explorer.spa.graph-constellation"];
const StepBarModule = ref as tskb.Modules["explorer.spa.step-bar"];
const LaneEngineModule = ref as tskb.Modules["explorer.spa.lane-engine"];
const NodeSceneExport = ref as tskb.Exports["explorer.spa.nodeScene"];
const FlowSceneExport = ref as tskb.Exports["explorer.spa.flowScene"];
const ShowExport = ref as tskb.Exports["explorer.spa.GraphView.show"];
const SetStepExport = ref as tskb.Exports["explorer.spa.GraphView.setStep"];
const OnRouteChangeExport = ref as tskb.Exports["explorer.spa.ExplorerApp.onRouteChange"];
const FollowInGraphExport = ref as tskb.Exports["explorer.spa.ExplorerApp.followInGraph"];
const GoToStepExport = ref as tskb.Exports["explorer.spa.ExplorerApp.goToStep"];
const D3 = ref as tskb.Externals["d3"];
const ChunkTerm = ref as tskb.Terms["knowledgeChunk"];

// ─── Documentation ────────────────────────────────────────────────────────────

export default (
  <Doc explains="How does the graph view show what the reader has open?">
    <H1>Graph view</H1>
    <P>
      The map of {LaneEngineModule} answers where something is. The graph answers what it is
      connected to, and it can draw what the map cannot: docs, flows and terms. Both always show the
      same selection, so the reader can change between them at any time.
    </P>

    <H2>Three pictures</H2>
    <List>
      <Li>With nothing open, {ConstellationModule} places every node of the repo.</Li>
      <Li>
        With a node open, {NodeSceneExport} puts it in the middle. What leads to it is on the left
        and what it leads to on the right, unless all of it is on one side.
      </Li>
      <Li>With a flow open, {FlowSceneExport} draws its steps as a path with numbered stops.</Li>
    </List>
    <P>
      Where there is little width, the last two have a compact form that only uses one side.{" "}
      {ModelModule} and {SceneModule} need no browser. Keep layout rules there, where they can be
      tested.
    </P>

    <H2>One movement</H2>
    <P>
      {GraphViewModule} never cuts from one picture to the next. A node that is in both glides to
      its new place, which shows the reader how the two belong together. The same repo always gets
      the same constellation, so people learn where things are. People who asked their system for
      less motion get no movement at all.
    </P>
    <P>
      It only needs the first {ChunkTerm}. Do not make it wait for folder chunks: it has to be ready
      when the page opens.
    </P>

    <Relation from={GraphViewModule} to={D3} label="zooms and lays out with" />
    <Relation from={ModelModule} to={ChunkTerm} label="is built from the first" />

    <Flow
      name="explorer-graph-follow"
      desc="The reader opens a node or a flow: the graph moves to it and shows what it is connected to"
    >
      <Step node={OnRouteChangeExport} label="notices that the panel shows something else" />
      <Step node={FollowInGraphExport} label="works out what the graph has to be about" />
      <Step node={NodeSceneExport} label="places the node and its connections" />
      <Step node={ShowExport} label="moves everything to its new place" />
    </Flow>

    <Flow
      name="explorer-flow-steps"
      desc="The reader walks through a flow step by step, on the graph or on the map"
    >
      <Step node={StepBarModule} label="receives the click on the next step" />
      <Step node={GoToStepExport} label="marks the step in the panel and the outline" />
      <Step node={SetStepExport} label="moves the graph to that stop and dims the others" />
    </Flow>
  </Doc>
);
