import { type Module, type Export, Doc, H1, P, Flow, Step, ref } from "tskb";

// ─── Registry ─────────────────────────────────────────────────────────────────

declare global {
  namespace tskb {
    interface Modules {
      "explorer.export": Module<{
        desc: "Writes the explorer as a self-contained static folder.";
        type: typeof import("packages/tskb/src/core/explorer/export.js");
      }>;
    }

    interface Exports {
      "explorer.exportExplorer": Export<{
        desc: "Writes the explorer and its data as static files.";
        type: typeof import("packages/tskb/src/core/explorer/export.js").exportExplorer;
      }>;
    }
  }
}

// ─── Refs ─────────────────────────────────────────────────────────────────────

const ExportModule = ref as tskb.Modules["explorer.export"];
const ExportExplorerExport = ref as tskb.Exports["explorer.exportExplorer"];
const ExploreExport = ref as tskb.Exports["explorer.explore"];
const TransformGraphExport = ref as tskb.Exports["explorer.transformGraph"];
const StaticExportTerm = ref as tskb.Terms["explorerStaticExport"];
const ChunkTerm = ref as tskb.Terms["knowledgeChunk"];

// ─── Documentation ────────────────────────────────────────────────────────────

export default (
  <Doc explains="What does the static export of the explorer contain?">
    <H1>Static export</H1>
    <P>
      {ExportExplorerExport} in {ExportModule} writes an {StaticExportTerm}: the built SPA next to
      every {ChunkTerm} as a file. Nothing is made on request, so it suits a docs site or a CI
      artifact.
    </P>
    <P>
      It has two limits today. It must be at the root of the site, because the SPA asks for its
      assets from there. And it does not open from <code>file://</code>, because browsers block
      scripts and data loaded that way.
    </P>

    <Flow
      name="explorer-export-flow"
      desc="Developer exports the explorer: the graph is cut into pieces and written next to the built SPA"
    >
      <Step node={ExploreExport} label="loads the graph from disk" />
      <Step node={ExportExplorerExport} label="copies the built SPA to the output folder" />
      <Step
        node={TransformGraphExport}
        label="cuts the graph into pieces, which are written beside it"
      />
    </Flow>
  </Doc>
);
