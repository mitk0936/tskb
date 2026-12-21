/**
 * omkit:runtime — proves omkit's own runtime against its map.
 *
 * Runs omkit the ways it really runs — bare through the CLI, supervised through the client, as
 * an MCP server's tool — on the subject oms in ./subjects. Each proof proves a path of its
 * trajectory (`BareRun.proof("…", [...])`) right where it has the evidence. Open the run's
 * report.html → Map to see every trajectory, path by path.
 *
 *   map.ts                              where omkit runs: the machine and its processes
 *   landmarks.ts                        the parts that run there, each named once
 *   proofs/trajectory/*.trajectory.ts   how each use case moves through those parts
 *   proofs/*.ts                         the runs that prove those paths
 *   subjects/                           the oms the proofs run as children — their own omkit project
 *
 *   npm run omkit -- run omkit:runtime     (from om/)
 */
import { om } from "omkit";
import { proveBareRun } from "./proofs/bare-run.ts";
import { proveSupervisedRun } from "./proofs/supervised-run.ts";
import { provePromptRoundtrip } from "./proofs/prompt-roundtrip.ts";
import { proveMcpRun } from "./proofs/mcp-run.ts";
import { provePortLifecycle } from "./proofs/port-lifecycle.ts";
import { proveFromRecord } from "./proofs/engine-record.ts";
import { BareRun } from "./proofs/trajectory/bare-run.trajectory.ts";
import { SupervisedRun } from "./proofs/trajectory/supervised-run.trajectory.ts";
import { PromptRoundtrip } from "./proofs/trajectory/prompt-roundtrip.trajectory.ts";
import { McpRun } from "./proofs/trajectory/mcp-run.trajectory.ts";
import { PortLifecycle } from "./proofs/trajectory/port-lifecycle.trajectory.ts";
import { EngineRecord } from "./proofs/trajectory/engine-record.trajectory.ts";

om("omkit:runtime")
  .describe({
    summary:
      "Checks that omkit works the ways people use it: typed in a terminal, run from inside another program, and called by an AI assistant. Each check proves a path on omkit's map.",
    needs: "omkit built first (npm run build), so the real omkit command can run.",
    sideEffects:
      "Runs small sample oms; their records go to om/models/omkit-runtime/subjects/logs.",
  })
  .trajectories(BareRun, SupervisedRun, PromptRoundtrip, McpRun, PortLifecycle, EngineRecord)
  .run(async () => {
    await proveBareRun().tag("Run from a terminal").result;
    const childRun = await proveSupervisedRun().tag("Run from inside another program").result;
    await provePromptRoundtrip().tag("Answer a question the run asks").result;
    await proveMcpRun().tag("Run from an AI assistant").result;
    await provePortLifecycle().tag("Start a web server, then shut it down").result;
    // the supervised subject:work run left a full record — read the engine's work off it
    await proveFromRecord(childRun).tag("Read the record a run leaves").result;
  });
