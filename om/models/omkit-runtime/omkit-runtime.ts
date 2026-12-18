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
      "Run omkit bare, supervised and over MCP, and prove the paths it takes through its map.",
    needs: "A built omkit (npm run build), so the real CLI and the subjects can run.",
    sideEffects: "Child runs of the subject oms, written to om/models/omkit-runtime/subjects/logs.",
  })
  .trajectories(BareRun, SupervisedRun, PromptRoundtrip, McpRun, PortLifecycle, EngineRecord)
  .run(async () => {
    await proveBareRun().tag("bare-run").result;
    const childRun = await proveSupervisedRun().tag("supervised-run").result;
    await provePromptRoundtrip().tag("prompt-roundtrip").result;
    await proveMcpRun().tag("mcp-run").result;
    await provePortLifecycle().tag("port-lifecycle").result;
    // the supervised subject:work run left a full record — read the engine's work off it
    await proveFromRecord(childRun).tag("engine").result;
  });
