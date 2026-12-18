import { type Folder, type Module, type Export, Doc, H1, P, List, Li, ref } from "tskb";

declare global {
  namespace tskb {
    interface Folders {
      "core.extraction.graph": Folder<{
        desc: "Builds the knowledge graph from extracted registry and docs.";
        path: "packages/tskb/src/core/graph";
      }>;
    }

    interface Modules {
      "graph.builder": Module<{
        desc: "Assembles the graph from extracted data.";
        type: typeof import("packages/tskb/src/core/graph/builder.js");
      }>;

      "graph.types": Module<{
        desc: "Type definitions for the knowledge graph.";
        type: typeof import("packages/tskb/src/core/graph/types.js");
      }>;

      "graph.writer": Module<{
        desc: "Writes the graph to disk as per-type JSON files under `.tskb/graph/`.";
        type: typeof import("packages/tskb/src/core/graph/writer.js");
      }>;
    }

    interface Exports {
      buildGraph: Export<{
        desc: "Builds the knowledge graph from extracted registry and docs.";
        type: typeof import("packages/tskb/src/core/graph/builder.js").buildGraph;
      }>;
      KnowledgeGraph: Export<{
        desc: "The full graph: nodes, edges, and metadata.";
        type: import("packages/tskb/src/core/graph/types.js").KnowledgeGraph;
      }>;
      FlowNode: Export<{
        desc: "Graph node for a Flow.";
        type: import("packages/tskb/src/core/graph/types.js").FlowNode;
      }>;
      FlowStep: Export<{
        desc: "One step inside a Flow.";
        type: import("packages/tskb/src/core/graph/types.js").FlowStep;
      }>;

      writeSplitGraph: Export<{
        desc: "Writes the graph to `.tskb/graph/` as separate JSON files, one per node type.";
        type: typeof import("packages/tskb/src/core/graph/writer.js").writeSplitGraph;
      }>;
    }
  }
}

const GraphFolder = ref as tskb.Folders["core.extraction.graph"];
const BuilderModule = ref as tskb.Modules["graph.builder"];
const TypesModule = ref as tskb.Modules["graph.types"];
const WriterModule = ref as tskb.Modules["graph.writer"];
const BuildGraphExport = ref as tskb.Exports["buildGraph"];
const WriteSplitGraphExport = ref as tskb.Exports["writeSplitGraph"];
const KnowledgeGraphExport = ref as tskb.Exports["KnowledgeGraph"];
const FlowNodeExport = ref as tskb.Exports["FlowNode"];

export default (
  <Doc explains="How does extracted data become the knowledge graph?">
    <H1>Building the graph</H1>
    <P>
      {GraphFolder} is the last part of the build. {BuildGraphExport} in {BuilderModule} takes the
      extracted registry and docs and returns a {KnowledgeGraphExport}; {WriteSplitGraphExport} in{" "}
      {WriterModule} writes it, one file per node type, so a command can load only what it needs.{" "}
      {TypesModule} defines the shape.
    </P>
    <P>Edges come from three places:</P>
    <List>
      <Li>
        <strong>The docs.</strong> What a doc mentions, the steps of its {FlowNodeExport}s, and its
        relations.
      </Li>
      <Li>
        <strong>The paths.</strong> Which folder holds which folder, module, or file. Nobody has to
        write these down.
      </Li>
      <Li>
        <strong>The source.</strong> Which module imports which.
      </Li>
    </List>
    <P>
      Because imports are already edges, a relation in a doc is only worth writing when it says
      something an import does not.
    </P>
  </Doc>
);
