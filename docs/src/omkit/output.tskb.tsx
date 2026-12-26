import { type Module, type Export, Doc, H1, H2, P, Flow, Step, Relation, ref } from "tskb";

// ─── Registry ─────────────────────────────────────────────────────────────────

declare global {
  namespace tskb {
    interface Modules {
      "omkit.output.log-store": Module<{
        desc: "The run's single append-only timeline: owns the global sequence, keeps history, fans live entries to subscribers. Holds no formatting.";
        type: typeof import("packages/omkit/src/output/log/LogStore.js");
      }>;

      "omkit.output.raw-stream": Module<{
        desc: "Streams every entry to disk live. The record that survives a crash.";
        type: typeof import("packages/omkit/src/output/log/RawStream.js");
      }>;

      "omkit.output.live-renderer": Module<{
        desc: "Renders curated milestones to the terminal as an in-place status line while the run goes.";
        type: typeof import("packages/omkit/src/output/LiveRenderer.js");
      }>;

      "omkit.output.run-model": Module<{
        desc: "Folds a run's log stream into a live node tree (status, timing, latest line) and milestone lines; shared by the live renderer and the interactive app.";
        type: typeof import("packages/omkit/src/output/RunModel.js");
      }>;

      "omkit.output.writers.node-log": Module<{
        desc: "Writes the readable log of each action when the run ends.";
        type: typeof import("packages/omkit/src/output/writers/NodeLogWriter.js");
      }>;

      "omkit.output.writers.rollup": Module<{
        desc: "Writes one log per kind of entry when the run ends, in run order.";
        type: typeof import("packages/omkit/src/output/writers/RollupWriter.js");
      }>;

      "omkit.output.writers.result": Module<{
        desc: "Writes the run's tree and verdict when the run ends.";
        type: typeof import("packages/omkit/src/output/writers/ResultWriter.js");
      }>;

      "omkit.output.writers.node-record": Module<{
        desc: "Works out, from the run's timeline, what each node did to others and which events it emitted.";
        type: typeof import("packages/omkit/src/output/writers/nodeRecord.js");
      }>;

      "omkit.output.writers.report": Module<{
        desc: "Writes the run as one self-contained web page when the run ends.";
        type: typeof import("packages/omkit/src/output/writers/ReportWriter.js");
      }>;

      "omkit.output.writers.pattern": Module<{
        desc: "Tells which classic pattern a piece of code plays (a queue, a guard, a cache), by its name or by what it holds.";
        type: typeof import("packages/omkit/src/output/writers/pattern.js");
      }>;
    }

    interface Exports {
      "omkit.LogStore": Export<{
        desc: "The append-only timeline every node writes to; the source every output file projects from.";
        type: typeof import("packages/omkit/src/output/log/LogStore.js").LogStore;
      }>;

      "omkit.RawStream": Export<{
        desc: "Writes every log entry to disk the moment it happens.";
        type: typeof import("packages/omkit/src/output/log/RawStream.js").RawStream;
      }>;

      "omkit.LiveRenderer": Export<{
        desc: "Subscribes to the store and renders curated milestones to the terminal.";
        type: typeof import("packages/omkit/src/output/LiveRenderer.js").LiveRenderer;
      }>;

      "omkit.writeNodeLogs": Export<{
        desc: "Writes a readable log per action, plus one for the root.";
        type: typeof import("packages/omkit/src/output/writers/NodeLogWriter.js").writeNodeLogs;
      }>;

      "omkit.writeRollup": Export<{
        desc: "Writes a cross-cutting rollup of one facet of the history, in global sequence order.";
        type: typeof import("packages/omkit/src/output/writers/RollupWriter.js").writeRollup;
      }>;

      "omkit.writeResult": Export<{
        desc: "Writes the run's tree and verdict as data.";
        type: typeof import("packages/omkit/src/output/writers/ResultWriter.js").writeResult;
      }>;

      "omkit.writeReport": Export<{
        desc: "Writes the run as one web page that opens from disk.";
        type: typeof import("packages/omkit/src/output/writers/ReportWriter.js").writeReport;
      }>;
    }
  }
}

// ─── Refs ─────────────────────────────────────────────────────────────────────

const LogStoreExport = ref as tskb.Exports["omkit.LogStore"];
const RawStreamExport = ref as tskb.Exports["omkit.RawStream"];
const LiveRendererExport = ref as tskb.Exports["omkit.LiveRenderer"];
const WriteNodeLogsExport = ref as tskb.Exports["omkit.writeNodeLogs"];
const WriteRollupExport = ref as tskb.Exports["omkit.writeRollup"];
const NodeRecordModule = ref as tskb.Modules["omkit.output.writers.node-record"];
const PatternModule = ref as tskb.Modules["omkit.output.writers.pattern"];
const WriteResultExport = ref as tskb.Exports["omkit.writeResult"];
const WriteReportExport = ref as tskb.Exports["omkit.writeReport"];

const ActionRunExport = ref as tskb.Exports["omkit.ActionRun"];
const ExecutionTreeModule = ref as tskb.Modules["omkit.core.execution-tree"];
const RunFolderTerm = ref as tskb.Terms["run-folder"];
const D3External = ref as tskb.Externals["d3"];

// ─── Documentation ────────────────────────────────────────────────────────────

export default (
  <Doc explains="How does a run become its on-disk record?">
    <H1>Output pipeline</H1>
    <P>
      Everything a run produces — each action's output, events, asserts, snapshots, and lifecycle —
      lands on one append-only timeline, {LogStoreExport}. The store keeps raw truth: it stamps each
      entry with a run-global sequence number and holds no formatting. Every file omkit writes is a{" "}
      <em>projection</em> of that one timeline, read two ways — live, and again at finalize.
    </P>

    <H2>The live timeline</H2>
    <P>
      As the run goes, every node appends to {LogStoreExport}, which fans each entry out to
      subscribers. {RawStreamExport} writes them to <code>raw.jsonl</code> the moment they land —
      the crash-insurance record, complete even if the process is killed mid-run.{" "}
      {LiveRendererExport} renders curated milestones to the terminal as an in-place status line.
      Both read the same store; neither is the source of truth.
    </P>

    <Relation from={ActionRunExport} to={LogStoreExport} label="appends every entry to" />

    <H2>The finalize projections</H2>
    <P>
      When the run tears down, {ExecutionTreeModule} closes the store, drains the live streams, then
      projects the full history into the {RunFolderTerm}. {WriteNodeLogsExport} groups entries by
      node into a human <code>.log</code> per action plus <code>main.log</code> (the root, carrying
      the legend and end-of-run summary). {WriteRollupExport} slices the same history by facet —{" "}
      <code>events.log</code>, <code>asserts.log</code>, <code>snapshots.log</code> — in global
      sequence order. {WriteResultExport} serializes the run tree and verdict to{" "}
      <code>result.json</code>, each node carrying what its definition declared about itself (its
      description, MCP exposure, and args schema) so a reader of the record never has to find the
      source to learn what a step was for. Because every entry carries that global sequence, all of
      these files merge back into one order.
    </P>
    <P>
      The tree also says what each node did besides launching children: the calls it made on another
      action's handle, its waits and cancels, and the events it emitted. The timeline holds such a
      link on the node it was aimed at, so {NodeRecordModule} turns it round, onto the node that
      made it. They sit beside a node's children, not among them, because they are not supervised
      work: they have no log, and cannot change the verdict. The report's flow draws them as steps.
    </P>
    <P>
      Last, {WriteReportExport} turns the same run view and history into <code>report.html</code>, a
      page a human opens instead of reading logs. It opens on the run told in words, for a reader
      who has never seen it, and the same steps can be read beside the code that ran them.
    </P>
    <P>
      The page inlines everything: the data (including each action's source, cut from its file with
      the TypeScript parser so the popover shows the whole definition), each image as its own block
      (decoded only when shown, so the page opens in time proportional to the log, not the
      screenshots), the parts of {D3External} the viewer uses, and the viewer. The data, the code
      and the styles are compressed, because a report is attached and sent around, and the source it
      carries repeats itself. A small plain script paints a loader, unpacks them in the browser and
      starts the viewer. So the page can't be searched as text, by a person or by omkit itself:
      anything that has to look inside it does so before it is packed, or reads the other files,
      which hold the same run. It is a convenience over the record, not part of it: if it cannot be
      written, the run keeps its verdict, its exit code, and its other files.
    </P>

    <P>
      On a run with a map, {PatternModule} says which classic pattern each piece of code on it
      plays, and the page draws the part as that. Names are trusted, because a reader trusts them
      too, and a landmark can name its own pattern when they mislead. How the parts look is kept
      apart from the viewer, in a script and one block of the stylesheet that hold nothing else, so
      the style can change without touching how the map is laid out or walked. Only the path a
      reader picked is animated, on a layer over the map: anything moving inside the drawing would
      have the browser paint all of it again for every frame.
    </P>

    <Flow
      name="omkit-finalize"
      desc="A run ends: its one timeline is written out as the files of the run folder"
    >
      <Step node={ExecutionTreeModule} label="closes the timeline and waits for the live streams" />
      <Step node={WriteNodeLogsExport} label="writes a readable log per action" />
      <Step node={WriteRollupExport} label="writes one log per kind of entry" />
      <Step node={WriteResultExport} label="writes the outcome as data" />
      <Step node={WriteReportExport} label="writes the report page" />
    </Flow>

    <H2>One timeline, many views</H2>
    <P>
      The store carries no presentation — writers apply headers and prefixes at read time. That
      single separation is why the same run can be a live terminal status line, a machine-readable{" "}
      <code>raw.jsonl</code>, per-action human logs, cross-cutting rollups, a structured{" "}
      <code>result.json</code>, and a browsable <code>report.html</code> all at once: each is just a
      different projection of one append-only sequence.
    </P>
  </Doc>
);
