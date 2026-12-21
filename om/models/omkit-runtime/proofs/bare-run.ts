import { action, intent } from "omkit";
import { command } from "omkit/actions";
import { flatten, newestRun, omkitBin, readResult, subject, subjectTsconfig } from "./support.ts";
import { BareRun } from "./trajectory/bare-run.trajectory.ts";

/** `omkit run` from a terminal: discover, fork bare, the child draws its own status line. */
export const proveBareRun = action("omkit-runtime:bare-run")
  .describe({
    summary:
      "Runs a sample om with the omkit command, as a person would in a terminal, and checks it runs and leaves a record.",
  })
  .run(async (ctx) => {
    const since = Date.now();
    // everything the CLI prints lands on this run's timeline — collect it as it arrives
    const printed: string[] = [];
    void (async () => {
      for await (const e of ctx.logs.subscribe()) printed.push(e.message);
    })();

    await intent("Run the sample om with the omkit command", async () => {
      await command(process.execPath, {
        args: [omkitBin(), "run", subject("work"), "--tsconfig", subjectTsconfig],
      }).tag("Type omkit run").result;
    });

    const child = await intent("Find the record the sample run left", async (p) => {
      const folder = newestRun("subject:work", since);
      BareRun.proof("the om runs and leaves its record", [
        p.assert(folder !== undefined, "The sample ran as a run of its own, with its own record"),
      ]);
      return { folder, result: folder ? readResult(folder) : undefined };
    });

    await intent("Check what the sample run did on its own", async (p) => {
      BareRun.proof("the om runs and leaves its record", [
        p.assert(
          printed.some((m) => m.includes("run started") && m.includes("subject-work")),
          "The sample run showed its own live progress in the terminal"
        ),
      ]);

      BareRun.proof("the om runs and leaves its record", [
        p.assert(child.result?.ok === true, "The sample run passed"),
        await p.snapshot("what the sample run did", {
          folder: child.folder,
          ok: child.result?.ok,
          nodes: child.result
            ? flatten(child.result.root).map((n) => `${n.path} · ${n.status}`)
            : [],
        }),
      ]);
    });
  });
