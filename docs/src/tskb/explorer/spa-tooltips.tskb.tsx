import { type Module, type Export, Doc, H1, H2, P, ref } from "tskb";

// ─── Registry ─────────────────────────────────────────────────────────────────

declare global {
  namespace tskb {
    interface Modules {
      "explorer.spa.spinner": Module<{
        desc: "Global and per-node loading spinners.";
        type: typeof import("packages/tskb/explorer-app/src/ui/Spinner.js");
      }>;

      "explorer.spa.node-tooltip": Module<{
        desc: "Hover tooltip for canvas nodes.";
        type: typeof import("packages/tskb/explorer-app/src/ui/NodeTooltip.js");
      }>;

      "explorer.spa.code-tooltip": Module<{
        desc: "Code preview popup shown for module nodes.";
        type: typeof import("packages/tskb/explorer-app/src/ui/CodeTooltip.js");
      }>;

      "explorer.spa.tip": Module<{
        desc: "Shared base of the hover tooltips: one element, one markup, kept inside the window.";
        type: typeof import("packages/tskb/explorer-app/src/ui/tip.js");
      }>;

      "explorer.spa.dom-tooltip": Module<{
        desc: "Tooltip for links in the doc panel and nodes in the graph.";
        type: typeof import("packages/tskb/explorer-app/src/ui/DomTooltip.js");
      }>;

      "explorer.spa.term-card": Module<{
        desc: "Explains a term next to the word, with the places that use it.";
        type: typeof import("packages/tskb/explorer-app/src/ui/TermCard.js");
      }>;
    }

    interface Exports {
      "explorer.spa.showNodeSpinner": Export<{
        desc: "Shows a small spinner next to a node.";
        type: typeof import("packages/tskb/explorer-app/src/ui/Spinner.js").showNodeSpinner;
      }>;

      "explorer.spa.removeNodeSpinner": Export<{
        desc: "Removes a spinner shown by `showNodeSpinner`.";
        type: typeof import("packages/tskb/explorer-app/src/ui/Spinner.js").removeNodeSpinner;
      }>;
    }
  }
}

// ─── Refs ─────────────────────────────────────────────────────────────────────

const SpinnerModule = ref as tskb.Modules["explorer.spa.spinner"];
const NodeTooltipModule = ref as tskb.Modules["explorer.spa.node-tooltip"];
const CodeTooltipModule = ref as tskb.Modules["explorer.spa.code-tooltip"];
const DomTooltipModule = ref as tskb.Modules["explorer.spa.dom-tooltip"];
const TermCardModule = ref as tskb.Modules["explorer.spa.term-card"];
const TipModule = ref as tskb.Modules["explorer.spa.tip"];
const MainModule = ref as tskb.Modules["explorer.spa.main"];

const ShowNodeSpinnerExport = ref as tskb.Exports["explorer.spa.showNodeSpinner"];
const RemoveNodeSpinnerExport = ref as tskb.Exports["explorer.spa.removeNodeSpinner"];

// ─── Documentation ────────────────────────────────────────────────────────────

export default (
  <Doc explains="How do the hover cards and previews stay attached to their node?">
    <H1>Tooltips and spinners</H1>

    <H2>Spinners</H2>
    <P>
      {SpinnerModule} covers the page while the first data loads. After that,{" "}
      {ShowNodeSpinnerExport} marks just the node that is loading, and {RemoveNodeSpinnerExport}{" "}
      clears it, also when the load fails.
    </P>

    <H2>Hover and code tooltips</H2>
    <P>
      {NodeTooltipModule} appears after a short hover, next to the node. {CodeTooltipModule} is a
      code preview that the code button on a card opens and closes. Both are told by {MainModule}{" "}
      about every zoom and pan, so they stay attached to their node.
    </P>

    <H2>DOM tooltip</H2>
    <P>
      {DomTooltipModule} is anchored to a place on the page rather than a map node. The panel shows
      it on <code>a.tskb-ref</code> hover with the node's name, path and description. {TipModule}{" "}
      gives both hover tooltips the same look and keeps them inside the window.
    </P>

    <H2>Term card</H2>
    <P>
      A term is something to look up while reading. So wherever one is picked (in a doc, the
      outline, the search results or the graph), {TermCardModule} explains it right there and the
      open doc stays. It closes on a click elsewhere, on Escape, and when the text under it scrolls.
    </P>
  </Doc>
);
