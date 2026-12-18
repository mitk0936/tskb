import { Doc, P, List, Li, ref } from "tskb";

const JsxRuntimeModule = ref as tskb.Modules["runtime.jsx"];
const FolderExport = ref as tskb.Exports["Folder"];
const ModuleExport = ref as tskb.Exports["Module"];
const ExportExport = ref as tskb.Exports["Export"];
const TermExport = ref as tskb.Exports["Term"];
const FileExport = ref as tskb.Exports["File"];
const RefExport = ref as tskb.Exports["ref"];
const ExternalExport = ref as tskb.Exports["External"];

export default (
  <Doc explains="What primitives does tskb provide for writing documentation?" priority="essential">
    <P>Declare what exists with the registry primitives:</P>
    <List>
      <Li>{FolderExport} — an area of the codebase.</Li>
      <Li>{ModuleExport} — a source file.</Li>
      <Li>{ExportExport} — a named export of a source file.</Li>
      <Li>{FileExport} — any other file, such as a README or a config.</Li>
      <Li>{ExternalExport} — something outside the repo: a package, an API, a service.</Li>
      <Li>{TermExport} — a name from the vocabulary of an area.</Li>
    </List>
    <P>
      Modules and exports are declared by their import type, so the compiler checks that they exist.
      Then point at any of them with {RefExport}, and write the text with the tags from{" "}
      {JsxRuntimeModule}.
    </P>
  </Doc>
);
