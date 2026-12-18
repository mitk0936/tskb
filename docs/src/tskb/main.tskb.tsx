import {
  type Folder,
  type Module,
  type Export,
  type File,
  type External,
  type Term,
  Doc,
  H1,
  P,
  Flow,
  Step,
  Relation,
  ref,
  val,
} from "tskb";

type Pkg = typeof import("../../../packages/tskb/package.json");

declare global {
  namespace tskb {
    interface Folders {
      "TSKB.Package.Root": Folder<{
        desc: "The root folder of the package, with its package.json and main npm README.md";
        path: "packages/tskb";
        boundary: "TSKB main package";
      }>;

      "tskb.cli": Folder<{ desc: "The command-line interface."; path: "packages/tskb/src/cli" }>;
      "tskb.core": Folder<{
        desc: "Core build logic: registry extraction, doc extraction, graph assembly.";
        path: "packages/tskb/src/core";
      }>;
      "tskb.runtime": Folder<{
        desc: "Registry types and JSX primitives. No runtime code — these are the types and tags users import.";
        path: "packages/tskb/src/runtime";
      }>;
      "tskb.log": Folder<{
        desc: "Diagnostic logging: namespaced loggers with verbosity levels, shared by the CLI and core.";
        path: "packages/tskb/src/log";
      }>;
    }

    interface Modules {
      "package.json": Module<{
        desc: "Library's package.json file";
        type: typeof import("../../../packages/tskb/package.json");
      }>;

      "Main.index.js": Module<{
        desc: "The package's main entry point: the library API.";
        type: typeof import("packages/tskb/src/index.js");
      }>;

      log: Module<{
        desc: "Namespaced, leveled logger for the CLI and core. Routes normal output and an opt-in diagnostic stream.";
        type: typeof import("packages/tskb/src/log/index.js");
      }>;

      "sample.tsconfig.json": Module<{
        desc: "An example tsconfig for building tskb docs.";
        type: typeof import("../../tsconfig.json");
      }>;
    }

    interface Exports {
      "log.createLogger": Export<{
        desc: "Creates a logger for one area of the code.";
        type: typeof import("packages/tskb/src/log/index.js").createLogger;
      }>;

      "log.configure": Export<{
        desc: "Sets up logging once at startup: picks the verbosity level and enables the diagnostic namespaces.";
        type: typeof import("packages/tskb/src/log/index.js").configure;
      }>;
    }

    interface Externals {
      npm: External<{
        desc: "npm package registry where tskb is published. The package includes the CLI binary, library entry point, JSX runtime, and pre-built explorer SPA assets.";
        url: "https://www.npmjs.com/package/tskb";
        kind: "package-registry";
      }>;
    }

    interface Files {
      "npm.README.md": File<{
        desc: "The main npm README.md for the tskb package";
        path: "packages/tskb/README.md";
      }>;
    }

    interface Terms {
      library: Term<"The tskb package itself — its CLI, JSX runtime, and types for writing docs.">;
      cli: Term<"The command-line tool shipped by the package. Run as `tskb` after install. Builds the graph, runs queries, opens the explorer.">;
      jsxRuntime: Term<'A custom JSX runtime that turns .tskb.tsx files into a knowledge graph instead of DOM. Picked up by the docs tsconfig via `jsxImportSource: "tskb"`.'>;
      registry: Term<"The global `namespace tskb` where Folders, Modules, Exports, and Terms are declared. All .tskb.tsx files share one registry — declarations merge across files.">;
      graph: Term<"The output of the build: every node (folder, module, export, file, external, term, doc, flow) and the edges between them.">;
    }

    interface Exports {
      Folder: Export<{
        desc: "Declares a folder in the registry.";
        type: import("packages/tskb/src/runtime/registry.js").Folder<any>;
      }>;
      Module: Export<{
        desc: "Declares a source file in the registry.";
        type: import("packages/tskb/src/runtime/registry.js").Module<any>;
      }>;
      Export: Export<{
        desc: "Declares a named export in the registry.";
        type: import("packages/tskb/src/runtime/registry.js").Export<any>;
      }>;
      Term: Export<{
        desc: "Declares a name from the vocabulary of an area.";
        type: import("packages/tskb/src/runtime/registry.js").Term<any>;
      }>;
      File: Export<{
        desc: "Declares a file that is not TypeScript or JavaScript, such as a README or a config.";
        type: import("packages/tskb/src/runtime/registry.js").File<any>;
      }>;

      External: Export<{
        desc: "Declares something outside the repo, such as a package, an API, or a service.";
        type: import("packages/tskb/src/runtime/registry.js").External<any>;
      }>;
      ref: Export<{
        desc: "Points at any registered node from inside a doc.";
        type: typeof import("packages/tskb/src/index.js").ref;
      }>;

      "cli.build": Export<{
        desc: "Builds the knowledge graph from .tskb.tsx sources.";
        type: typeof import("packages/tskb/src/cli/commands/build.js").build;
      }>;

      "cli.search": Export<{
        desc: "Searches the graph and returns ranked matches.";
        type: typeof import("packages/tskb/src/cli/commands/search.js").search;
      }>;
      "cli.pick": Export<{
        desc: "Returns full details for one node, by ID or path.";
        type: typeof import("packages/tskb/src/cli/commands/pick.js").pick;
      }>;
      "cli.ls": Export<{
        desc: "Lists folders in the graph as a hierarchy.";
        type: typeof import("packages/tskb/src/cli/commands/ls.js").ls;
      }>;
    }
  }
}

const NpmExternal = ref as tskb.Externals["npm"];
const TSKBRootFolder = ref as tskb.Folders["TSKB.Package.Root"];
const NpmReadme = ref as tskb.Files["npm.README.md"];
const PackageJson = ref as tskb.Modules["package.json"];
const CliTerm = ref as tskb.Terms["cli"];
const MainIndexModule = ref as tskb.Modules["Main.index.js"];
const JsxRuntimeTerm = ref as tskb.Terms["jsxRuntime"];
const JsxRuntimeModule = ref as tskb.Modules["runtime.jsx"];
const CliBuildExport = ref as tskb.Exports["cli.build"];
const ExtractRegistryExport = ref as tskb.Exports["extractRegistry"];
const ExtractDocsExport = ref as tskb.Exports["extractDocs"];
const BuildGraphExport = ref as tskb.Exports["buildGraph"];
const WriteSplitGraphExport = ref as tskb.Exports["writeSplitGraph"];
const CreateProgramExport = ref as tskb.Exports["ts.createProgram"];
const SkillGenModule = ref as tskb.Modules["cli.utils.skill-generator"];

const BinName = val as keyof Pkg["bin"];
const BuildLibScript = val as Extract<keyof Pkg["scripts"], "build:lib">;
const BuildExplorerScript = val as Extract<keyof Pkg["scripts"], "build:explorer">;
const TypeScriptDep = val as Extract<keyof Pkg["dependencies"], "typescript">;

export default (
  <Doc explains="What does the tskb package contain?" priority="essential">
    <H1>tskb</H1>
    <P>
      A TypeScript DSL for type-safe architectural documentation. {TSKBRootFolder} contains the
      library, CLI, and pre-built explorer SPA. Its {PackageJson} declares a <code>{BinName}</code>{" "}
      bin that runs the {CliTerm}, and {NpmReadme} is the public-facing readme.
    </P>
    <Relation from={TSKBRootFolder} to={NpmExternal} label="published to" />
    <P>
      Two main entry modules sit alongside the {CliTerm}: {MainIndexModule} (the library API) and{" "}
      {JsxRuntimeModule} (the JSX runtime, {JsxRuntimeTerm}). The package depends on{" "}
      <code>{TypeScriptDep}</code> for static analysis. Library code is built via{" "}
      <code>npm run {BuildLibScript}</code>; the explorer SPA via{" "}
      <code>npm run {BuildExplorerScript}</code>.
    </P>
    <Flow
      name="build-pipeline"
      desc="Developer builds the docs: source files become the knowledge graph on disk"
      priority="essential"
    >
      <Step node={CliBuildExport} label="finds the doc files and runs the steps below" />
      <Step node={CreateProgramExport} label="opens the code for static analysis" />
      <Step node={ExtractRegistryExport} label="reads what the docs declare" />
      <Step node={ExtractDocsExport} label="reads what the docs say and what they point at" />
      <Step node={BuildGraphExport} label="joins both into one graph" />
      <Step node={WriteSplitGraphExport} label="writes the graph to disk" />
      <Step node={SkillGenModule} label="writes the assistant's skill files from the graph" />
    </Flow>
  </Doc>
);
