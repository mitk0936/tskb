import { action, intent } from "omkit";
import { subject, subjectClient, watch } from "./support.ts";
import { SupervisedRun } from "./trajectory/supervised-run.trajectory.ts";

/**
 * What every supervising frontend shares (the interactive app and the MCP server both do this):
 * `client.run` forks the om supervised, and its log and verdict come back over IPC. The prover
 * is the frontend here.
 */
export const proveSupervisedRun = action("omkit-runtime:supervised-run")
  .describe({
    summary:
      "Runs a sample om from inside another program, as the omkit app does, and checks its log and result come back.",
  })
  .run(async () => {
    const { logs, verdict } = await intent(
      "Run the sample om and follow it, as the omkit app would",
      () => watch(subjectClient.run(subject("work")))
    );

    const fromAction = await intent("Pick out the lines one of its steps wrote", () =>
      logs.filter((e) => e.path.startsWith("main/greet"))
    );

    await intent("Check the log and the result came back", async (p) => {
      SupervisedRun.proof("the tool follows the run to its result", [
        p.assert(logs.length > 0, "The sample run sent its log back while it ran"),
      ]);

      SupervisedRun.proof("the tool follows the run to its result", [
        p.assert(
          fromAction.some((e) => e.message.includes("hello from an action")),
          "A line written by one of the sample's steps arrived back here"
        ),
        await p.snapshot("what came back", {
          events: logs.length,
          fromAction: fromAction.map((e) => `[${e.sequence}] ${e.level} · ${e.message}`),
          verdict: { ok: verdict.ok, folder: verdict.folder },
        }),
      ]);

      SupervisedRun.proof("the tool follows the run to its result", [
        p.assert(verdict.ok, "The final result arrived after the log"),
      ]);
    });

    // the child's full record, for the engine proofs
    return verdict.folder;
  });
