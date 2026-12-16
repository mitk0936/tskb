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
      "Run a subject om supervised through the client and prove how its log and verdict come back.",
  })
  .run(async () => {
    const { logs, verdict } = await intent("run subject:work supervised, as a frontend", () =>
      watch(subjectClient.run(subject("work")))
    );

    const fromAction = await intent("pick out the child action's session events", () =>
      logs.filter((e) => e.path.startsWith("main/greet"))
    );

    await intent("prove supervised-run", async (p) => {
      SupervisedRun.proof("the tool follows the run to its result", [
        p.assert(logs.length > 0, "the forked child talked back"),
      ]);

      SupervisedRun.proof("the tool follows the run to its result", [
        p.assert(
          fromAction.some((e) => e.message.includes("hello from an action")),
          "an action's log line, written in the child, arrived as a session event"
        ),
        await p.snapshot("supervised-session", {
          events: logs.length,
          fromAction: fromAction.map((e) => `[${e.sequence}] ${e.level} · ${e.message}`),
          verdict: { ok: verdict.ok, folder: verdict.folder },
        }),
      ]);

      SupervisedRun.proof("the tool follows the run to its result", [
        p.assert(verdict.ok, "the verdict arrived after the log"),
      ]);
    });

    // the child's full record, for the engine proofs
    return verdict.folder;
  });
