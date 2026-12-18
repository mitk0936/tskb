import { type Module, type Export, Doc, H1, H2, P, List, Li, ref } from "tskb";

// ─── Registry ─────────────────────────────────────────────────────────────────

declare global {
  namespace tskb {
    interface Modules {
      "explorer.transform": Module<{
        desc: "Turns the graph into chunks the SPA can load.";
        type: typeof import("packages/tskb/src/core/explorer/transform.js");
      }>;
    }

    interface Exports {
      "explorer.transformGraph": Export<{
        desc: "Builds the explorer chunks from the graph.";
        type: typeof import("packages/tskb/src/core/explorer/transform.js").transformGraph;
      }>;

      "explorer.sanitizeFolderId": Export<{
        desc: "Turns a folder id into a safe chunk file name.";
        type: typeof import("packages/tskb/src/core/explorer/transform.js").sanitizeFolderId;
      }>;
    }
  }
}

// ─── Refs ─────────────────────────────────────────────────────────────────────

const TransformModule = ref as tskb.Modules["explorer.transform"];
const TransformGraphExport = ref as tskb.Exports["explorer.transformGraph"];
const GhostNodeTerm = ref as tskb.Terms["ghostNode"];
const ChunkTerm = ref as tskb.Terms["knowledgeChunk"];
const SearchIndexTerm = ref as tskb.Terms["searchIndexChunk"];

// ─── Documentation ────────────────────────────────────────────────────────────

export default (
  <Doc explains="How does the KnowledgeGraph become the chunks the explorer SPA loads?">
    <H1>From graph to chunks</H1>
    <P>
      The whole graph is too big to load at once, so {TransformGraphExport} in {TransformModule}{" "}
      cuts it into {ChunkTerm}s. It is the only place that knows both shapes, the graph and the
      chunks.
    </P>

    <H2>What goes where</H2>
    <List>
      <Li>
        <strong>The meta chunk</strong> has everything the explorer needs at the start: the top
        folders, all docs, flows, terms and externals, and every link between nodes.
      </Li>
      <Li>
        <strong>A folder chunk</strong> has what is directly inside one folder, and loads when the
        reader opens it.
      </Li>
      <Li>
        <strong>The {SearchIndexTerm}</strong> covers all nodes, so search finds what is not loaded
        yet.
      </Li>
    </List>
    <P>
      A link can point at a node whose folder chunk is not loaded. So the meta chunk also has the
      kind and the display name of every linked node, and the panel never has to show a raw registry
      key.
    </P>

    <H2>Ghost nodes</H2>
    <P>
      Docs do not declare every folder and file, and a map with silent gaps would be misleading. The
      transform adds a {GhostNodeTerm} in two cases:
    </P>
    <List>
      <Li>
        A declared node sits deeper than its declared folder. The folders between them become
        ghosts, so the tree matches the disk.
      </Li>
      <Li>A declared folder has files or folders on disk that no doc declares.</Li>
    </List>
    <P>
      Child counts are written last, so the number on a card includes its ghosts. Any new step that
      adds nodes has to run before that.
    </P>
  </Doc>
);
