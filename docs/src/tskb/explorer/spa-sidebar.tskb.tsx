import { type Module, type Export, Doc, H1, P, ref } from "tskb";

// ─── Registry ─────────────────────────────────────────────────────────────────

declare global {
  namespace tskb {
    interface Modules {
      "explorer.spa.sidebar": Module<{
        desc: "Left column of the explorer: the outline, or the search results while a search is active.";
        type: typeof import("packages/tskb/explorer-app/src/ui/Sidebar.js");
      }>;

      "explorer.spa.splitter": Module<{
        desc: "Drag handle that resizes a side column and remembers its width.";
        type: typeof import("packages/tskb/explorer-app/src/ui/Splitter.js");
      }>;

      "explorer.spa.theme": Module<{
        desc: "Dark and light theme switch.";
        type: typeof import("packages/tskb/explorer-app/src/ui/theme.js");
      }>;
    }

    interface Exports {
      "explorer.spa.Sidebar": Export<{
        desc: "Draws the outline and the search results, and handles their keyboard use.";
        type: typeof import("packages/tskb/explorer-app/src/ui/Sidebar.js").Sidebar;
      }>;
    }
  }
}

// ─── Refs ─────────────────────────────────────────────────────────────────────

const SidebarExport = ref as tskb.Exports["explorer.spa.Sidebar"];
const SidebarModule = ref as tskb.Modules["explorer.spa.sidebar"];
const SplitterModule = ref as tskb.Modules["explorer.spa.splitter"];
const ThemeModule = ref as tskb.Modules["explorer.spa.theme"];
const HtmlFile = ref as tskb.Files["explorer.spa.html"];
const MainModule = ref as tskb.Modules["explorer.spa.main"];

// ─── Documentation ────────────────────────────────────────────────────────────

export default (
  <Doc explains="What does the explorer's left column do that the map cannot?">
    <H1>Outline and search results</H1>
    <P>
      {SidebarExport} in {SidebarModule} lists what the map has no room for. Docs, flows and terms
      have no place in the folder tree, so they get their own tabs here. While a search is active,
      the ranked results replace the tabs.
    </P>
    <P>
      It is also the way to use the explorer with a keyboard: the map's cards cannot take focus, the
      outline's rows can. Keep every action on a node reachable from here or from the panel, not
      only from the map.
    </P>
    <P>
      The column holds no state about nodes. {MainModule} tells it what is open and what is
      selected, and it reports clicks back.
    </P>
    <P>
      {SplitterModule} and {ThemeModule} remember the reader's column widths and theme in the
      browser. {HtmlFile} applies the saved theme before the first paint, so the page does not
      flash.
    </P>
  </Doc>
);
