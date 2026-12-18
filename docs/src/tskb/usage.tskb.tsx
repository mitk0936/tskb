import { type DotPath, Doc, P, List, Li, ref, val } from "tskb";

type SampleTsconfig = typeof import("../../tsconfig.json");

const CliTerm = ref as tskb.Terms["cli"];
const SampleTsconfigModule = ref as tskb.Modules["sample.tsconfig.json"];
const CliBuildExport = ref as tskb.Exports["cli.build"];
const InitModule = ref as tskb.Modules["cli.commands.init"];

const JsxOpt = val as DotPath<SampleTsconfig, ["compilerOptions", "jsx"]>;
const JsxImportSourceOpt = val as DotPath<SampleTsconfig, ["compilerOptions", "jsxImportSource"]>;

export default (
  <Doc explains="What's the typical workflow for setting up tskb in a repo?" priority="essential">
    <P>
      {InitModule} does the setup for you. By hand, the steps are: configure, declare, write, build.
    </P>
    <List>
      <Li>
        Create a <code>docs/</code> folder for <code>.tskb.tsx</code> files.
      </Li>
      <Li>
        Add a tsconfig like {SampleTsconfigModule} pointing at the repo root. Set{" "}
        <code>{JsxOpt}</code> to <code>"react-jsx"</code> and <code>{JsxImportSourceOpt}</code> to{" "}
        <code>"tskb"</code>.
      </Li>
      <Li>
        Declare the folders, modules, exports, terms, and files that matter. Declare code by its
        import type, so the compiler checks it.
      </Li>
      <Li>Write one doc per question. TypeScript checks every reference while you type.</Li>
      <Li>
        Run {CliBuildExport} via the {CliTerm}:{" "}
        <code>tskb &quot;**/*.tskb.tsx&quot; --tsconfig tsconfig.json</code>.
      </Li>
    </List>
  </Doc>
);
