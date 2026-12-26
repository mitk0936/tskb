import { type File, Doc, H1, H2, P, List, Li, Relation, ref } from "tskb";

// ─── Registry ─────────────────────────────────────────────────────────────────

declare global {
  namespace tskb {
    interface Files {
      "omkit.tests.redaction-canary": File<{
        desc: "The test that leaks secrets through every path into the record, then checks no file in the run folder holds one.";
        path: "packages/omkit/tests/unit/core/redaction/canary.test.ts";
      }>;
    }
  }
}

// ─── Refs ─────────────────────────────────────────────────────────────────────

const RedactorExport = ref as tskb.Exports["omkit.Redactor"];
const ExecutionTreeModule = ref as tskb.Modules["omkit.core.execution-tree"];
const LogStoreExport = ref as tskb.Exports["omkit.LogStore"];
const RawStreamExport = ref as tskb.Exports["omkit.RawStream"];
const ActionRunExport = ref as tskb.Exports["omkit.ActionRun"];
const WriteReportExport = ref as tskb.Exports["omkit.writeReport"];
const WriteResultExport = ref as tskb.Exports["omkit.writeResult"];
const ScanRunFolderModule = ref as tskb.Modules["omkit.output.scan.scan-run-folder"];
const SupervisorExport = ref as tskb.Exports["omkit.core.Supervisor"];
const RunModelModule = ref as tskb.Modules["omkit.output.run-model"];
const McpRunsModule = ref as tskb.Modules["omkit.mcp.runs"];
const LoadProjectConfigExport = ref as tskb.Exports["omkit.loadProjectConfig"];
const SecretExport = ref as tskb.Exports["omkit.secret"];
const CanaryTest = ref as tskb.Files["omkit.tests.redaction-canary"];

const RunFolderTerm = ref as tskb.Terms["run-folder"];

// ─── Documentation ────────────────────────────────────────────────────────────

export default (
  <Doc
    explains="What must every string entering the run record pass through?"
    priority="constraint"
  >
    <H1>Redaction</H1>
    <P>
      Every run builds one {RedactorExport} from the project's config, and {ExecutionTreeModule}{" "}
      owns it. Every string that reaches the {RunFolderTerm} passes through it on its way in: log
      lines, args, return values, snapshots, failures, the source code the report shows, and the
      files the om leaves in the folder. The record is written already masked. Apart from the check
      at the end of the run, omkit goes back over what it wrote only when a secret is registered
      late.
    </P>
    <P>
      The redactor only changes strings. It doesn't decide what passes through it; its callers do.
      So the rule is about the callers: a string that reaches the record without going through it is
      a leak.
    </P>

    <Relation from={LoadProjectConfigExport} to={RedactorExport} label="configures" />
    <Relation from={ExecutionTreeModule} to={RedactorExport} label="owns one per run" />

    <H2>Where strings go through it</H2>
    <List>
      <Li>
        <strong>The log.</strong> {LogStoreExport} masks each entry's message and source as it is
        appended. Every node, the console capture, commands and events all write there, and{" "}
        {RawStreamExport}, the node logs, the rollups, the terminal app and the MCP server all read
        from it. Masking once, at the store, covers all of them.
      </Li>
      <Li>
        <strong>The run's data.</strong> {ExecutionTreeModule} masks each node's name, tags, args
        and return value, and the failures and proofs, when it builds them for {WriteResultExport}.
        It builds each one once and caches it.
      </Li>
      <Li>
        <strong>Snapshots.</strong> {ActionRunExport} masks a snapshot's value before it is written.
      </Li>
      <Li>
        <strong>The report.</strong> {WriteReportExport} is given a masking function for what it
        reads from disk itself: the om's source and the text of artifacts.
      </Li>
      <Li>
        <strong>Files the om writes.</strong> {ScanRunFolderModule} masks text files in the run
        folder in place, and searches binary files for every registered value. It runs at the end of
        the run, once the run's processes have stopped: replacing a file a process still writes to
        would lose what it writes next.
      </Li>
    </List>

    <Relation from={LogStoreExport} to={RedactorExport} label="masks every entry on append with" />
    <Relation from={ActionRunExport} to={RedactorExport} label="masks snapshots with" />
    <Relation from={ScanRunFolderModule} to={RedactorExport} label="masks the om's files with" />

    <H2>Adding a writer</H2>
    <P>
      A new file in the record, a new field in the result, or a new message to a supervisor reads
      from the store or from the tree's masked data. It never reads a node's raw args, raw value or
      raw output. If it has to read something else, it passes it through the tree's redactor, and
      says what the string is part of, so plugins can tell a log line from a file. Then add the new
      path to {CanaryTest}, which leaks a secret through every path and fails if any file still
      holds it.
    </P>
    <P>
      A secret can be registered at any time, through {SecretExport} args, secret prompts, or{" "}
      <code>ctx.secret</code>. When one comes late, the tree clears its cache, masks the history
      again, rewrites the raw log and the snapshots on disk, and tells the supervisor through{" "}
      {SupervisorExport}. So anything that keeps its own copy of log entries must handle that
      rewrite and swap the old lines for the new ones, as {RunModelModule} and {McpRunsModule} do.
    </P>

    <Relation from={SupervisorExport} to={RunModelModule} label="sends rewritten entries to" />

    <H2>What catches a mistake</H2>
    <P>
      At the end of every run, omkit searches its own files for every registered value and its
      encoded forms. A hit means a writer skipped the redactor: the run fails with a failure that
      names the file and the secret's label, never the value, and the value is taken out of the
      file. A missed path fails the run where people can see it, instead of leaking without a word.
    </P>
    <P>
      The report is compressed, so a search of the file on disk would find nothing in it. Its text
      is searched before {WriteReportExport} packs it. Another run's report that an om left in the
      folder can't be searched, so {ScanRunFolderModule} lists it as not scanned.
    </P>
  </Doc>
);
