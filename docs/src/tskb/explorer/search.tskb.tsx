import { type Module, type Export, Doc, H1, P, Flow, Step, Relation, ref } from "tskb";

// ─── Registry ─────────────────────────────────────────────────────────────────

declare global {
  namespace tskb {
    interface Modules {
      "explorer.spa.search-worker": Module<{
        desc: "Runs searches off the main thread.";
        type: typeof import("packages/tskb/explorer-app/src/workers/search.worker.js");
      }>;

      "explorer.spa.search-rank": Module<{
        desc: "Ranks graph nodes against a search query.";
        type: typeof import("packages/tskb/explorer-app/src/search/rank.js");
      }>;

      "explorer.spa.search-url": Module<{
        desc: "Keeps the search query in the page URL, so a reload or a shared link lands on the same results.";
        type: typeof import("packages/tskb/explorer-app/src/ui/search-url.js");
      }>;
    }

    interface Exports {
      "explorer.spa.SearchIndex": Export<{
        desc: "Holds the searchable text of every node and returns ranked matches for a query.";
        type: typeof import("packages/tskb/explorer-app/src/search/rank.js").SearchIndex;
      }>;
    }
  }
}

// ─── Refs ─────────────────────────────────────────────────────────────────────

const RenderExport = ref as tskb.Exports["explorer.spa.ExplorerApp.render"];
const SearchIndexChunk = ref as tskb.Terms["searchIndexChunk"];
const SearchIndexExport = ref as tskb.Exports["explorer.spa.SearchIndex"];
const SearchRankModule = ref as tskb.Modules["explorer.spa.search-rank"];
const SearchUrlModule = ref as tskb.Modules["explorer.spa.search-url"];
const SearchWorkerModule = ref as tskb.Modules["explorer.spa.search-worker"];
const SetupSearchExport = ref as tskb.Exports["explorer.spa.ExplorerApp.setupSearch"];
const SidebarModule = ref as tskb.Modules["explorer.spa.sidebar"];
// ─── Documentation ────────────────────────────────────────────────────────────

export default (
  <Doc explains="How does explorer search decide what to show?">
    <H1>Search</H1>
    <P>
      {SearchIndexExport} in {SearchRankModule} ranks the matches. A word that appears in the graph
      matches only where it appears. The fuzzy match is there for typing mistakes, and is tried only
      for a word with no exact match. So a query that means nothing finds nothing.
    </P>
    <P>
      {SidebarModule} lists the matches, best first. The list is the result: it also holds docs,
      flows and terms, which the map cannot show. Searching dims the rest of the map but never opens
      or closes folders; the reader asks for that with "Show on map".
    </P>
    <P>
      {SearchUrlModule} keeps the query in the page URL without adding to the browser history. Back
      and forward stay about what the reader opened, not what they typed.
    </P>

    <Flow
      name="explorer-search"
      desc="The reader types a query: a worker ranks the matches and the outline lists them"
    >
      <Step node={SetupSearchExport} label="passes the query on once the typing pauses" />
      <Step
        node={SearchWorkerModule}
        label="answers off the main thread, waiting for its index if needed"
      />
      <Step node={SearchIndexExport} label="ranks the matching nodes" />
      <Step node={SidebarModule} label="lists them in place of the outline" />
      <Step node={RenderExport} label="dims what did not match" />
    </Flow>
    <Relation from={SearchWorkerModule} to={SearchIndexChunk} label="searches" />
  </Doc>
);
