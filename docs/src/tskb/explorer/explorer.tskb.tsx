import { type Folder, type External, type Term, Doc, H1, P, Relation, ref } from "tskb";

// ─── Registry ─────────────────────────────────────────────────────────────────

declare global {
  namespace tskb {
    // ── Folders ────────────────────────────────────────────────────────────

    interface Folders {
      "tskb.explorer.core": Folder<{
        desc: "Server side of the explorer: turns the graph into chunks and serves them.";
        path: "packages/tskb/src/core/explorer";
        boundary: "TSKB Explorer server";
      }>;

      "tskb.explorer.app": Folder<{
        desc: "The browser app shown by the explorer.";
        path: "packages/tskb/explorer-app";
        boundary: "TSKB Explorer SPA";
      }>;

      "tskb.explorer.app.components": Folder<{
        desc: "Node and edge components drawn on the canvas.";
        path: "packages/tskb/explorer-app/src/components";
      }>;

      "tskb.explorer.app.graph": Folder<{
        desc: "Data layer for the SPA. Loads and caches chunks.";
        path: "packages/tskb/explorer-app/src/graph";
      }>;

      "tskb.explorer.app.layout": Folder<{
        desc: "Layout engine that positions nodes on the canvas.";
        path: "packages/tskb/explorer-app/src/layout";
      }>;

      "tskb.explorer.app.graph-view": Folder<{
        desc: "The graph view: what is connected to what.";
        path: "packages/tskb/explorer-app/src/graph-view";
      }>;

      "tskb.explorer.app.store": Folder<{
        desc: "Holds the loaded graph data for the SPA.";
        path: "packages/tskb/explorer-app/src/store";
      }>;

      "tskb.explorer.app.ui": Folder<{
        desc: "UI bits around the canvas: spinners, tooltips, popups.";
        path: "packages/tskb/explorer-app/src/ui";
      }>;

      "tskb.explorer.app.router.views": Folder<{
        desc: "Panel view classes — one per addressable panel state. Each implements the View interface.";
        path: "packages/tskb/explorer-app/src/router/views";
      }>;

      "tskb.explorer.app.router.components": Folder<{
        desc: "Reusable UI chunks shared across panel views (accordion, ref-link wiring).";
        path: "packages/tskb/explorer-app/src/router/components";
      }>;

      "tskb.explorer.app.search": Folder<{
        desc: "Search ranking for the explorer.";
        path: "packages/tskb/explorer-app/src/search";
      }>;

      "tskb.explorer.app.workers": Folder<{
        desc: "Web Workers for the explorer SPA.";
        path: "packages/tskb/explorer-app/src/workers";
      }>;
    }

    // ── Externals ──────────────────────────────────────────────────────────

    interface Externals {
      d3: External<{
        desc: "Data-visualisation library used for zoom and SVG drawing.";
        url: "https://d3js.org";
        kind: "npm-package";
      }>;
      vite: External<{
        desc: "Build tool that bundles the explorer SPA.";
        url: "https://vitejs.dev";
        kind: "npm-package";
      }>;
    }

    // ── Terms ──────────────────────────────────────────────────────────────

    interface Terms {
      knowledgeChunk: Term<"A JSON piece of the graph the SPA loads on demand. The meta chunk holds top-level info; one folder chunk per folder holds its contents.">;
      explorerLane: Term<"A horizontal band on the explorer canvas. One lane holds the code structure, one the external dependencies.">;
      nodeComponent: Term<"The interface a node type implements to render itself on the canvas.">;
      lruChunkCache: Term<"A bounded cache inside the SPA. Keeps recently loaded chunks; drops the oldest when full.">;
      explorerStaticExport: Term<"A folder with the explorer and its data that any web server can serve. It needs no tskb server.">;
      ghostNode: Term<"A placeholder node for a folder or file that exists on disk but isn't declared in the graph. Drawn as a faded card.">;
      searchIndexChunk: Term<"All graph nodes with just the fields search needs. The search worker loads it once.">;
    }
  }
}

// ─── Refs ─────────────────────────────────────────────────────────────────────

const D3External = ref as tskb.Externals["d3"];
const ViteExternal = ref as tskb.Externals["vite"];
const ComponentsFolder = ref as tskb.Folders["tskb.explorer.app.components"];
const ExplorerCoreFolder = ref as tskb.Folders["tskb.explorer.core"];
const ExplorerAppFolder = ref as tskb.Folders["tskb.explorer.app"];
const TransformModule = ref as tskb.Modules["explorer.transform"];
const ServerModule = ref as tskb.Modules["explorer.server"];
const ExportModule = ref as tskb.Modules["explorer.export"];
const KnowledgeChunk = ref as tskb.Terms["knowledgeChunk"];
const ExplorerStaticExport = ref as tskb.Terms["explorerStaticExport"];

// ─── Documentation ────────────────────────────────────────────────────────────

export default (
  <Doc
    explains="How does the graph get from the CLI to the explorer in the browser?"
    priority="essential"
  >
    <H1>Explorer</H1>
    <P>
      The explorer shows the knowledge graph as a map you can open, search, and read. It has two
      halves. {ExplorerCoreFolder} runs in the CLI and prepares the data. {ExplorerAppFolder} runs
      in the browser and draws it. They meet only at the {KnowledgeChunk}: change its shape, and you
      change both.
    </P>
    <P>
      {TransformModule} cuts the graph into chunks. Then {ServerModule} serves them live, or{" "}
      {ExportModule} writes them out as an {ExplorerStaticExport}. The browser cannot tell the
      difference, apart from the live reload.
    </P>
    <Relation from={TransformModule} to={KnowledgeChunk} label="produces" />
    <Relation from={ServerModule} to={KnowledgeChunk} label="serves" />
    <Relation from={ExportModule} to={ExplorerStaticExport} label="writes" />
    <Relation from={ComponentsFolder} to={D3External} label="draws with" />
    <Relation from={ExplorerAppFolder} to={ViteExternal} label="bundled by" />
    <P>
      The browser half is built with the package and shipped inside it, so a user never builds it.
      It has to be built before the library, or the package goes out without it.
    </P>
  </Doc>
);
