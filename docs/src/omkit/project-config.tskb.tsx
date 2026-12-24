import { Doc, H1, H2, P, List, Li, Snippet, Relation, ref } from "tskb";
import { defineConfig } from "packages/omkit/src/index.js";

// ─── Refs ─────────────────────────────────────────────────────────────────────

const LoadProjectConfigExport = ref as tskb.Exports["omkit.loadProjectConfig"];
const ValidateProjectConfigExport = ref as tskb.Exports["omkit.validateProjectConfig"];
const DefineConfigExport = ref as tskb.Exports["omkit.defineConfig"];
const RedactorExport = ref as tskb.Exports["omkit.Redactor"];
const OmModule = ref as tskb.Modules["omkit.core.om"];
const ExecutionTreeModule = ref as tskb.Modules["omkit.core.execution-tree"];

// ─── Documentation ────────────────────────────────────────────────────────────

export default (
  <Doc explains="How does a project configure omkit?">
    <H1>The project config</H1>
    <P>
      A project can put an <code>omkit.config.ts</code> next to its <code>tsconfig.omkit.json</code>
      . Today it sets up redaction: more env names, more key names, the token formats, strict mode,
      and plugins. It is also where later project-wide settings go.
    </P>

    <H2>Finding and loading it</H2>
    <List>
      <Li>
        {LoadProjectConfigExport} looks in the project root that started the run, or in the working
        directory for a bare run with no root, the same place the run's logs go. The first file
        found wins, in this order: <code>.ts</code>, <code>.mts</code>, <code>.js</code>,{" "}
        <code>.mjs</code>. No file means the defaults.
      </Li>
      <Li>
        The om's own process loads it, in {OmModule}, before {ExecutionTreeModule} exists, because
        the tree builds its {RedactorExport} from it. Listing and discovering oms never load it.
      </Li>
      <Li>
        <strong>It fails closed.</strong> {ValidateProjectConfigExport} treats anything it doesn't
        know as an error: an unknown key, a wrong type, a plugin without a name, two plugins with
        one name, an unknown hook. A config that doesn't load or check stops the run before its body
        starts, and leaves no run folder. A typo must never turn redaction off without a word.
      </Li>
    </List>

    <Relation
      from={OmModule}
      to={LoadProjectConfigExport}
      label="reads the project's config with"
    />
    <Relation
      from={LoadProjectConfigExport}
      to={ValidateProjectConfigExport}
      label="checks it with"
    />

    <H2>The plugin shape</H2>
    <P>
      {DefineConfigExport} only gives the file its type. A plugin is a name and optional hooks. The
      only hook so far is <code>redact</code>: it gets each string after the built-in layers, with
      what the string is part of, and returns it with anything it recognizes masked. Plugins run in
      the order listed. A plugin that throws, or returns something that isn't a string, masks the
      whole string and fails the run.
    </P>
    <P>A config that adds a key name and masks one kind of id:</P>
    <Snippet
      code={() =>
        defineConfig({
          redaction: { keys: ["sessionId"] },
          plugins: [
            { name: "acme-ids", redact: (text) => text.replace(/ACME-\d{6}/g, "‹acme-id›") },
          ],
        })
      }
    />
    <P>
      A new hook is a new optional field on the plugin, and a new name in the list of hooks the
      check accepts. Old configs keep working, and a config that names a hook this version doesn't
      have is an error that lists the hooks it does have.
    </P>
  </Doc>
);
