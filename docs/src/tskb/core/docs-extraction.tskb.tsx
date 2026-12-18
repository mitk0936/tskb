import { type Module, type Export, type Term, Doc, H1, H2, P, Flow, Step, ref } from "tskb";

// ─── Registry ────────────────────────────────────────────────────────────────

declare global {
  namespace tskb {
    interface Modules {
      "extraction.documentation": Module<{
        desc: "Reads `.tskb.tsx` files and extracts their content, references, relations, and flows.";
        type: typeof import("packages/tskb/src/core/extraction/documentation/index.js");
      }>;
    }

    interface Exports {
      extractDocs: Export<{
        desc: "Extracts every `.tskb.tsx` file matched by the glob.";
        type: typeof import("packages/tskb/src/core/extraction/documentation/index.js").extractDocs;
      }>;

      ExtractedDoc: Export<{
        desc: "The data extracted from one doc file.";
        type: import("packages/tskb/src/core/extraction/documentation/index.js").ExtractedDoc;
      }>;

      extractFromTsxFile: Export<{
        desc: "Extracts one `.tskb.tsx` file.";
        type: typeof import("packages/tskb/src/core/extraction/documentation/index.js").extractFromTsxFile;
      }>;

      buildRefMap: Export<{
        desc: "Maps each `const` in a doc file to the registry node it points to.";
        type: typeof import("packages/tskb/src/core/extraction/documentation/index.js").buildRefMap;
      }>;

      JsxExtractor: Export<{
        desc: "Walks the JSX tree of a doc file and collects content, refs, relations, and flows.";
        type: typeof import("packages/tskb/src/core/extraction/documentation/index.js").JsxExtractor;
      }>;

      buildRefLink: Export<{
        desc: "Builds the HTML anchor for one inline reference.";
        type: typeof import("packages/tskb/src/core/extraction/documentation/index.js").buildRefLink;
      }>;

      resolveNodeMeta: Export<{
        desc: "Looks up a node id in the registry and returns its type and display name.";
        type: typeof import("packages/tskb/src/core/extraction/documentation/index.js").resolveNodeMeta;
      }>;
    }

    interface Terms {
      jsxElement: Term<"A JSX node in the source tree, like `<Doc>` or `<P>`.">;
      jsxExpression: Term<"A `{ ... }` expression embedded inside JSX.">;
      typeAssertion: Term<"TypeScript's `as` syntax. tskb uses it to point a `ref` at a registry entry: `ref as tskb.Modules['X']`.">;
      depthFirstTraversal: Term<"Tree traversal that follows each branch to its end before moving to the next. Used to walk JSX in order.">;
      constantReferencesMap: Term<"A lookup from each `const` in a doc file to the registry node it points to.">;
      refCategoryMap: Term<"A lookup from a JSX tag name to the registry category it belongs to.">;
    }
  }
}

// ─── Refs ─────────────────────────────────────────────────────────────────────

const DocModuleRef = ref as tskb.Modules["extraction.documentation"];
const ExtractDocsExport = ref as tskb.Exports["extractDocs"];
const ExtractedDocExport = ref as tskb.Exports["ExtractedDoc"];
const ExtractFromTsxFileExport = ref as tskb.Exports["extractFromTsxFile"];
const BuildRefMapExport = ref as tskb.Exports["buildRefMap"];
const JsxExtractorExport = ref as tskb.Exports["JsxExtractor"];
const BuildRefLinkExport = ref as tskb.Exports["buildRefLink"];
const ResolveNodeMetaExport = ref as tskb.Exports["resolveNodeMeta"];

const RegistryModule = ref as tskb.Modules["extraction.registry"];
const GraphBuilderModule = ref as tskb.Modules["graph.builder"];

const FlowComponent = ref as tskb.Exports["jsx.Flow"];
const StepComponent = ref as tskb.Exports["jsx.Step"];

const TypeAssertionTerm = ref as tskb.Terms["typeAssertion"];
const ConstantReferencesMapTerm = ref as tskb.Terms["constantReferencesMap"];

// ─── Documentation ────────────────────────────────────────────────────────────

export default (
  <Doc explains="How does tskb turn .tskb.tsx files into HTML, references, and graph edges?">
    <H1>Reading the docs</H1>
    <P>
      {DocModuleRef} runs after {RegistryModule}, because a reference can only be resolved once
      everything is declared. Doc files are never executed: {ExtractDocsExport} reads their source
      tree and returns one {ExtractedDocExport} per file, with the HTML, the nodes it mentions, its
      relations, and its flows.
    </P>

    <H2>How a name becomes a node</H2>
    <P>
      A doc declares <code>const Auth = ref as ...</code> and writes <code>{"{Auth}"}</code> in its
      text. So each file is read twice. First {BuildRefMapExport} builds the{" "}
      {ConstantReferencesMapTerm} from every {TypeAssertionTerm}. Then {JsxExtractorExport} walks
      the JSX and looks each name up there.
    </P>
    <P>
      Every link carries the kind and the display name of its node, worked out here by{" "}
      {ResolveNodeMetaExport}. The explorer needs that to show a link before it has loaded the node.
    </P>

    <H2>What stops the build</H2>
    <P>
      A {FlowComponent} may hold only {StepComponent} children. Anything else, text included, is an
      error, so a flow can never silently lose a step.
    </P>

    <Flow
      name="docs-extraction-pipeline"
      desc="One doc file goes in; its HTML, references, relations and flows come out"
    >
      <Step node={ExtractDocsExport} label="picks the doc files out of the program" />
      <Step node={ExtractFromTsxFileExport} label="reads one file" />
      <Step node={BuildRefMapExport} label="maps each constant in the file to a registry node" />
      <Step
        node={JsxExtractorExport}
        label="walks the JSX and collects text, relations and flows"
      />
      <Step node={BuildRefLinkExport} label="turns each mention into a link and a reference" />
      <Step
        node={GraphBuilderModule}
        label="receives the result and makes nodes and edges from it"
      />
    </Flow>
  </Doc>
);
