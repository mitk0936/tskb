import {
  type Module,
  type Export,
  type External,
  type Term,
  Doc,
  H1,
  P,
  Relation,
  ref,
} from "tskb";

declare global {
  namespace tskb {
    interface Modules {
      "typescript.program": Module<{
        desc: "Builds the TypeScript Program tskb reads from.";
        type: typeof import("packages/tskb/src/core/typescript/program.js");
      }>;

      "typescript.index": Module<{
        desc: "Public entry for the TypeScript area.";
        type: typeof import("packages/tskb/src/core/typescript/index.js");
      }>;
    }

    interface Externals {
      typescript: External<{
        desc: "TypeScript compiler API (the 'typescript' npm package). Provides the AST, type checker, and symbol resolution used throughout registry extraction and documentation parsing.";
        url: "https://www.typescriptlang.org";
        kind: "npm-package";
      }>;
    }

    interface Exports {
      "ts.createProgram": Export<{
        desc: "Builds a TypeScript Program for static analysis. Does not emit output.";
        type: typeof import("packages/tskb/src/core/typescript/program.js").createProgram;
      }>;
    }

    interface Terms {
      tsProgram: Term<"A TypeScript compiler `Program` built from source files and a tsconfig. tskb uses it to read the AST, types, and symbols of your code — without emitting JavaScript.">;
    }
  }
}

const TypescriptExternal = ref as tskb.Externals["typescript"];
const CoreFolder = ref as tskb.Folders["tskb.core"];
const ProgramModule = ref as tskb.Modules["typescript.program"];
const CreateProgramExport = ref as tskb.Exports["ts.createProgram"];
const TsProgramTerm = ref as tskb.Terms["tsProgram"];
const ExtractionRegistryModule = ref as tskb.Modules["extraction.registry"];
const ExtractionDocModule = ref as tskb.Modules["extraction.documentation"];

export default (
  <Doc explains="How does tskb create a TypeScript Program for static analysis without compiling?">
    <H1>TypeScript Program</H1>
    <P>
      tskb reads code; it never builds it. {CreateProgramExport} in {ProgramModule} gives the rest
      of {CoreFolder} a {TsProgramTerm} with output turned off. From it, {ExtractionRegistryModule}{" "}
      and {ExtractionDocModule} get the source tree, the types, and the symbols they need.
    </P>
    <P>
      It uses the compiler options of the docs' own tsconfig, and stops on type errors. That is what
      makes a wrong import path or a renamed export fail the docs build.
    </P>

    <Relation from={ProgramModule} to={TypescriptExternal} label="wraps the compiler API of" />
  </Doc>
);
