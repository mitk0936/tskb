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

declare global {
  namespace tskb {
    interface Modules {
      "explorer.server": Module<{
        desc: "HTTP server for the explorer. Serves the SPA and the chunk API.";
        type: typeof import("packages/tskb/src/core/explorer/server.js");
      }>;

      "cli.commands.explore": Module<{
        desc: "The `tskb explore` command.";
        type: typeof import("packages/tskb/src/cli/commands/explore.js");
      }>;
    }

    interface Exports {
      "explorer.serveExplorer": Export<{
        desc: "Starts the explorer HTTP server.";
        type: typeof import("packages/tskb/src/core/explorer/server.js").serveExplorer;
      }>;

      "explorer.explore": Export<{
        desc: "Runs the `tskb explore` command: serves the explorer, or exports it.";
        type: typeof import("packages/tskb/src/cli/commands/explore.js").explore;
      }>;
    }
  }
}

// ─── Refs ─────────────────────────────────────────────────────────────────────

const ServerModule = ref as tskb.Modules["explorer.server"];
const ExploreCommandModule = ref as tskb.Modules["cli.commands.explore"];
const ServeExplorerExport = ref as tskb.Exports["explorer.serveExplorer"];
const ExploreExport = ref as tskb.Exports["explorer.explore"];
const TransformGraphExport = ref as tskb.Exports["explorer.transformGraph"];
const MainModule = ref as tskb.Modules["explorer.spa.main"];
const LaneEngineModule = ref as tskb.Modules["explorer.spa.lane-engine"];
const NodeBaseModule = ref as tskb.Modules["explorer.spa.node-base"];
const ChunkTerm = ref as tskb.Terms["knowledgeChunk"];
const GraphWriterModule = ref as tskb.Modules["graph.writer"];
const BuildCommandModule = ref as tskb.Modules["cli.commands.build"];
const ExportExplorerExport = ref as tskb.Exports["explorer.exportExplorer"];

// ─── Documentation ────────────────────────────────────────────────────────────

export default (
  <Doc explains="How does the explorer HTTP server serve chunks and SPA assets?">
    <H1>Explorer server</H1>
    <P>
      {ExploreExport} in {ExploreCommandModule} loads the graph and either serves it with{" "}
      {ServeExplorerExport} or writes it to a folder with {ExportExplorerExport}. The server in{" "}
      {ServerModule} makes every {ChunkTerm} once, at the start, and answers from memory.
    </P>
    <P>It answers three kinds of requests:</P>
    <List>
      <Li>
        <code>/chunks/*.json</code> — a piece of the graph. An unknown one is a 404.
      </Li>
      <Li>
        <code>/version</code> — a number that changes when the graph does.
      </Li>
      <Li>
        Anything else — a file of the SPA, or its start page. Paths that lead out of the assets
        folder are refused.
      </Li>
    </List>

    <H2>Reload on change</H2>
    <P>
      When the docs are built again, the server notices, loads the new graph, and changes its
      version. {MainModule} asks for the version and offers the reader a reload. It only does so
      when the meta chunk says it is served live, so the same build of the SPA also works as a
      static export.
    </P>
    <P>
      The server checks the time of one file instead of watching the folder, because{" "}
      {BuildCommandModule} deletes that folder on every build and a watch would die with it. It
      relies on {GraphWriterModule} writing that file last.
    </P>
    <Relation from={ServerModule} to={GraphWriterModule} label="relies on the write order of" />

    <Flow
      name="explorer-serve-flow"
      desc="Developer opens the explorer: the CLI serves the graph in pieces, and the browser loads and draws them"
      priority="essential"
    >
      <Step node={ExploreExport} label="loads the graph from disk" />
      <Step node={ServeExplorerExport} label="starts the server" />
      <Step node={TransformGraphExport} label="cuts the graph into pieces" />
      <Step node={MainModule} label="starts in the browser and loads the first piece" />
      <Step node={LaneEngineModule} label="gives every visible node its place" />
      <Step node={NodeBaseModule} label="draws the cards" />
    </Flow>
  </Doc>
);
