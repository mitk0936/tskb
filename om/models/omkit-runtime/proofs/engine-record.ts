import fs from "node:fs";
import path from "node:path";
import { action, intent } from "omkit";
import { flatten, readRaw, readResult, subjects } from "./support.ts";
import { EngineRecord } from "./trajectory/engine-record.trajectory.ts";

/** The files the run engine writes into the run folder at the end. */
const writtenFiles = ["main.log", "events.log", "asserts.log", "result.json", "report.html"];

/** Inside the engine: launch, command output and finalize, read off a child's run folder. */
export const proveFromRecord = action("omkit-runtime:engine-record")
  .describe({
    summary:
      "Reads the record the sample run left: its steps, each command's output, and the files written at the end.",
  })
  .run(async (_ctx, folder: string) => {
    const record = await intent("Read the sample run's record folder", () => {
      const result = readResult(folder);
      return {
        raw: readRaw(folder),
        result,
        nodes: flatten(result.root),
        files: fs.readdirSync(folder),
      };
    });

    await intent("Check a step shows up in the record", async (p) => {
      const greet = record.raw.filter((e) => e.path.startsWith("main/greet"));
      EngineRecord.proof("an action logs a line", [
        p.assert(
          record.nodes.some((n) => n.name === "greet"),
          "The step that ran is in the run's record"
        ),
      ]);

      EngineRecord.proof("an action logs a line", [
        p.assert(
          greet.some((e) => e.message.includes("hello from an action")),
          "The step's log line is in the full log (raw.jsonl), filed under that step"
        ),
        await p.snapshot(
          "the step's lines in the full log",
          greet.map((e) => `[${e.sequence}] ${e.level} · ${e.message}`)
        ),
      ]);
    });

    await intent("Check a command's output is filed under it", async (p) => {
      const cmd = record.nodes.find(
        (n) => n.name.startsWith("node ") && n.name.includes("hello.mjs")
      );
      const log = cmd ? fs.readFileSync(cmd.logFile, "utf8") : "";
      EngineRecord.proof("a command prints a line", [
        p.assert(cmd?.status === "ok", "The command ran as a step of its own"),
        p.assert(
          log.includes("hello from a command"),
          "Its output landed in that step's own log file"
        ),
        await p.snapshot("the command's log", { logFile: cmd?.logFile, log: log.split("\n") }),
      ]);
    });

    await intent("Check the final files were written", async (p) => {
      // finalize ends both ways an action is recorded
      const finalized = [
        p.assert(record.result.ok, "The result file (result.json) says whether the run passed"),
        ...writtenFiles.map((file) => p.assert(record.files.includes(file), `${file} was written`)),
      ];
      EngineRecord.proof("an action logs a line", finalized);
      EngineRecord.proof("a command prints a line", finalized);

      await p.snapshot("the record folder", {
        folder: path.relative(subjects, folder),
        files: record.files,
      });
    });
  });
