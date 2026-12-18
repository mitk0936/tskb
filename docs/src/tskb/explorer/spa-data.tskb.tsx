import { type Module, type Export, Doc, H1, P, ref } from "tskb";

// ─── Registry ─────────────────────────────────────────────────────────────────

declare global {
  namespace tskb {
    interface Modules {
      "explorer.spa.chunk-types": Module<{
        desc: "Type definitions for the chunks the SPA loads.";
        type: typeof import("packages/tskb/explorer-app/src/graph/chunk-types.js");
      }>;

      "explorer.spa.loader": Module<{
        desc: "Loads chunks. Caches recent ones; de-duplicates parallel requests.";
        type: typeof import("packages/tskb/explorer-app/src/graph/loader.js");
      }>;

      "explorer.spa.store": Module<{
        desc: "Holds the loaded graph data for the SPA.";
        type: typeof import("packages/tskb/explorer-app/src/store/graph-store.js");
      }>;
    }

    interface Exports {
      "explorer.spa.ChunkLoader": Export<{
        desc: "Loads chunks for the SPA.";
        type: typeof import("packages/tskb/explorer-app/src/graph/loader.js").ChunkLoader;
      }>;

      "explorer.spa.GraphStore": Export<{
        desc: "Holds loaded graph data and notifies subscribers when it changes.";
        type: typeof import("packages/tskb/explorer-app/src/store/graph-store.js").GraphStore;
      }>;
    }
  }
}

// ─── Refs ─────────────────────────────────────────────────────────────────────

const ChunkTypesModule = ref as tskb.Modules["explorer.spa.chunk-types"];
const LoaderModule = ref as tskb.Modules["explorer.spa.loader"];
const StoreModule = ref as tskb.Modules["explorer.spa.store"];
const MainModule = ref as tskb.Modules["explorer.spa.main"];
const ChunkLoaderExport = ref as tskb.Exports["explorer.spa.ChunkLoader"];
const GraphStoreExport = ref as tskb.Exports["explorer.spa.GraphStore"];
const LruCacheTerm = ref as tskb.Terms["lruChunkCache"];

// ─── Documentation ────────────────────────────────────────────────────────────

export default (
  <Doc explains="How does the SPA load and cache graph chunks?">
    <H1>Data layer</H1>
    <P>
      The browser never loads the whole graph. {ChunkLoaderExport} in {LoaderModule} fetches one
      piece at a time, and {ChunkTypesModule} lists the kinds of pieces there are. To add a kind,
      extend that list; the loader needs no change.
    </P>
    <P>
      Two requests for the same piece share one fetch, and recent pieces stay in a {LruCacheTerm},
      so closing and opening a folder does not load it again.
    </P>
    <P>
      {GraphStoreExport} in {StoreModule} holds graph data only, and tells its listeners when more
      arrives. What is open, selected, or searched for is not graph data: it lives in {MainModule}.
    </P>
  </Doc>
);
