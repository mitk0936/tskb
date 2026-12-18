import { action, intent } from "omkit";
import { command } from "omkit/actions";
import { flatten, newestRun, omkitBin, readResult, subject, subjectTsconfig } from "./support.ts";
import { BareRun } from "./trajectory/bare-run.trajectory.ts";

/** `omkit run` from a terminal: discover, fork bare, the child draws its own status line. */
export const proveBareRun = action("omkit-runtime:bare-run")
  .describe({
    summary: "Run a subject om through the real omkit CLI and prove how a bare run starts.",
  })
  .run(async (ctx) => {
    const since = Date.now();
    // everything the CLI prints lands on this run's timeline — collect it as it arrives
    const printed: string[] = [];
    void (async () => {
      for await (const e of ctx.logs.subscribe()) printed.push(e.message);
    })();

    await intent("run subject:work with the omkit CLI", async () => {
      await command(process.execPath, {
        args: [omkitBin(), "run", subject("work"), "--tsconfig", subjectTsconfig],
      }).tag("omkit run").result;
    });

    const child = await intent("find the bare child's run folder", async (p) => {
      const folder = newestRun("subject:work", since);
      BareRun.proof("the om runs and leaves its record", [
        p.assert(folder !== undefined, "omkit run forked subject:work into its own run folder"),
      ]);
      return { folder, result: folder ? readResult(folder) : undefined };
    });

    await intent("prove what the bare child did on its own", async (p) => {
      BareRun.proof("the om runs and leaves its record", [
        p.assert(
          printed.some((m) => m.includes("run started") && m.includes("subject-work")),
          "the bare child drew its own live status line on the terminal"
        ),
      ]);

      BareRun.proof("the om runs and leaves its record", [
        p.assert(child.result?.ok === true, "the bare child's own run passed"),
        await p.snapshot("bare-run", {
          folder: child.folder,
          ok: child.result?.ok,
          nodes: child.result
            ? flatten(child.result.root).map((n) => `${n.path} · ${n.status}`)
            : [],
        }),
      ]);
    });
  });
