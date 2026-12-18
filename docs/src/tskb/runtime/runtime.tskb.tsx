import { type Module, type Export, Doc, H1, P, List, Li, type DocPriority, ref, val } from "tskb";

declare global {
  namespace tskb {
    interface Modules {
      "runtime.jsx": Module<{
        desc: "All JSX tags users can write inside .tskb.tsx files.";
        type: typeof import("packages/tskb/src/runtime/jsx.js");
      }>;

      "runtime.registry": Module<{
        desc: "Type definitions for the registry primitives (Folder, Module, Export, Term, File, External).";
        type: typeof import("packages/tskb/src/runtime/registry.js");
      }>;
    }

    interface Exports {
      "jsx.Doc": Export<{
        desc: "The root tag of a doc file. Answers one question via its `explains` prop.";
        type: typeof import("packages/tskb/src/runtime/jsx.js").Doc;
      }>;
      "jsx.H1": Export<{
        desc: "Heading level 1.";
        type: typeof import("packages/tskb/src/runtime/jsx.js").H1;
      }>;
      "jsx.H2": Export<{
        desc: "Heading level 2.";
        type: typeof import("packages/tskb/src/runtime/jsx.js").H2;
      }>;
      "jsx.H3": Export<{
        desc: "Heading level 3.";
        type: typeof import("packages/tskb/src/runtime/jsx.js").H3;
      }>;
      "jsx.P": Export<{
        desc: "Paragraph.";
        type: typeof import("packages/tskb/src/runtime/jsx.js").P;
      }>;
      "jsx.List": Export<{
        desc: "List container.";
        type: typeof import("packages/tskb/src/runtime/jsx.js").List;
      }>;
      "jsx.Li": Export<{
        desc: "List item.";
        type: typeof import("packages/tskb/src/runtime/jsx.js").Li;
      }>;
      "jsx.Snippet": Export<{
        desc: "A type-checked code example.";
        type: typeof import("packages/tskb/src/runtime/jsx.js").Snippet;
      }>;
      "jsx.Adr": Export<{
        desc: "An Architecture Decision Record.";
        type: typeof import("packages/tskb/src/runtime/jsx.js").Adr;
      }>;
      "jsx.ref": Export<{
        desc: "Placeholder for declaring a typed reference to a registered node.";
        type: typeof import("packages/tskb/src/runtime/jsx.js").ref;
      }>;
      "jsx.Relation": Export<{
        desc: "A labeled edge between two registered nodes.";
        type: typeof import("packages/tskb/src/runtime/jsx.js").Relation;
      }>;
      DocPriority: Export<{
        desc: "How important a doc is: `essential`, `constraint`, or `supplementary`.";
        type: import("packages/tskb/src/runtime/jsx.js").DocPriority;
      }>;
      "jsx.Flow": Export<{
        desc: "A named, ordered sequence of steps through the system.";
        type: typeof import("packages/tskb/src/runtime/jsx.js").Flow;
      }>;
      "jsx.Step": Export<{
        desc: "One step inside a Flow, pointing at a registered node.";
        type: typeof import("packages/tskb/src/runtime/jsx.js").Step;
      }>;
    }
  }
}

const RuntimeFolder = ref as tskb.Folders["tskb.runtime"];
const JsxModule = ref as tskb.Modules["runtime.jsx"];
const RegistryModule = ref as tskb.Modules["runtime.registry"];
const DocExport = ref as tskb.Exports["jsx.Doc"];
const AdrExport = ref as tskb.Exports["jsx.Adr"];
const RefExport = ref as tskb.Exports["jsx.ref"];
const DocPriorityExport = ref as tskb.Exports["DocPriority"];
const FlowExport = ref as tskb.Exports["jsx.Flow"];
const StepExport = ref as tskb.Exports["jsx.Step"];
const RelationExport = ref as tskb.Exports["jsx.Relation"];

const Essential = val as Extract<DocPriority, "essential">;
const Constraint = val as Extract<DocPriority, "constraint">;
const Supplementary = val as Extract<DocPriority, "supplementary">;

export default (
  <Doc explains="What does the runtime module give doc authors?">
    <H1>Runtime</H1>
    <P>
      {RuntimeFolder} holds the types and tags that doc files import. It does nothing when it runs:
      tskb reads doc files, it does not execute them. Its job is to let the TypeScript compiler
      check a doc.
    </P>
    <List>
      <Li>{RegistryModule} has the types for declaring nodes in the registry.</Li>
      <Li>
        {JsxModule} has the tags for the content. {DocExport} is the root: it needs the question the
        doc answers and takes a {DocPriorityExport} of <code>{Essential}</code>,{" "}
        <code>{Constraint}</code>, or <code>{Supplementary}</code>. {FlowExport} with {StepExport}{" "}
        describes a process, {RelationExport} links two nodes, and {AdrExport} records a decision.
      </Li>
      <Li>{RefExport} points at a declared node, and the compiler checks that the node exists.</Li>
    </List>
  </Doc>
);
