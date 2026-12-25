import { type Folder, type Module, type Export, Doc, H1, P, List, Li, Relation, ref } from "tskb";

declare global {
  namespace tskb {
    interface Folders {
      "core.search": Folder<{
        desc: "Search over the graph, shared by the CLI and the explorer.";
        path: "packages/tskb/src/core/search";
      }>;
    }

    interface Modules {
      "core.search.rank": Module<{
        desc: "Ranks graph nodes against a search query.";
        type: typeof import("packages/tskb/src/core/search/rank.js");
      }>;

      "core.search.search-graph": Module<{
        desc: "Decides which text of a node is searched, and searches a whole graph.";
        type: typeof import("packages/tskb/src/core/search/search-graph.js");
      }>;

      "core.search.strip-html": Module<{
        desc: "Turns the HTML of a doc into plain text.";
        type: typeof import("packages/tskb/src/core/search/strip-html.js");
      }>;
    }

    interface Exports {
      "core.search.SearchIndex": Export<{
        desc: "Holds the searchable text of every node and returns ranked matches for a query.";
        type: typeof import("packages/tskb/src/core/search/rank.js").SearchIndex;
      }>;

      "core.search.searchGraph": Export<{
        desc: "Ranks the nodes of a graph against a question, keywords or a name.";
        type: typeof import("packages/tskb/src/core/search/search-graph.js").searchGraph;
      }>;
    }
  }
}

const RankModule = ref as tskb.Modules["core.search.rank"];
const SearchFolder = ref as tskb.Folders["core.search"];
const SearchGraphExport = ref as tskb.Exports["core.search.searchGraph"];
const SearchGraphModule = ref as tskb.Modules["core.search.search-graph"];
const SearchIndexExport = ref as tskb.Exports["core.search.SearchIndex"];
const SearchResultTerm = ref as tskb.Terms["searchResult"];
const StripHtmlModule = ref as tskb.Modules["core.search.strip-html"];

export default (
  <Doc explains="How does search decide which nodes come first?">
    <H1>Ranking</H1>
    <P>
      {SearchFolder} holds the only ranker, {SearchIndexExport}. The CLI reaches it through{" "}
      {SearchGraphExport}, which also makes the text of docs searchable.
    </P>
    <List>
      <Li>
        <strong>Exact names come first</strong>, then the other matches by score.
      </Li>
      <Li>
        <strong>A real word beats a guess.</strong> A word that appears in the graph matches only
        where it appears. Spelling is forgiven only for a word that appears nowhere, so a query that
        means nothing finds nothing.
      </Li>
      <Li>
        <strong>Links do not count.</strong> A node with many links, or next to a good match, gets
        nothing extra. Such bonuses push busy modules above the doc that has the answer, because a
        doc has few links of its own.
      </Li>
    </List>
    <P>
      The score of a {SearchResultTerm} says how good the match is, not how it compares with the
      other results. A weak best result keeps a low score, so the reader can tell it is weak.
    </P>
    <Relation from={SearchGraphModule} to={RankModule} label="gives the text of every node to" />
    <Relation from={StripHtmlModule} to={SearchGraphModule} label="cleans doc text for" />
  </Doc>
);
