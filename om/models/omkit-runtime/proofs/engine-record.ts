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
      "Read a finished child run's folder and prove how actions launch, how command output lands, and what finalize writes.",
  })
  .run(async (_ctx, folder: string) => {
    const record = await intent("read the child's run folder", () => {
      const result = readResult(folder);
      return {
        raw: readRaw(folder),
        result,
        nodes: flatten(result.root),
        files: fs.readdirSync(folder),
      };
    });

    await intent("prove an action launches as a node", async (p) => {
      const greet = record.raw.filter((e) => e.path.startsWith("main/greet"));
      EngineRecord.proof("an action logs a line", [
        p.assert(
          record.nodes.some((n) => n.name === "greet"),
          "the launched action is a node of the run tree"
        ),
      ]);

      EngineRecord.proof("an action logs a line", [
        p.assert(
          greet.some((e) => e.message.includes("hello from an action")),
          "the action's log line is in raw.jsonl, attributed to its node"
        ),
        await p.snapshot(
          "raw-jsonl",
          greet.map((e) => `[${e.sequence}] ${e.level} · ${e.message}`)
        ),
      ]);
    });

    await intent("prove command output lands on its node", async (p) => {
      const cmd = record.nodes.find(
        (n) => n.name.startsWith("node ") && n.name.includes("hello.mjs")
      );
      const log = cmd ? fs.readFileSync(cmd.logFile, "utf8") : "";
      EngineRecord.proof("a command prints a line", [
        p.assert(cmd?.status === "ok", "the shell command ran as its own node"),
        p.assert(log.includes("hello from a command"), "its output landed in its node's own .log"),
        await p.snapshot("command-log", { logFile: cmd?.logFile, log: log.split("\n") }),
      ]);
    });

    await intent("prove finalize", async (p) => {
      // finalize ends both ways an action is recorded
      const finalized = [
        p.assert(record.result.ok, "result.json carries the verdict"),
        ...writtenFiles.map((file) => p.assert(record.files.includes(file), `${file} written`)),
      ];
      EngineRecord.proof("an action logs a line", finalized);
      EngineRecord.proof("a command prints a line", finalized);

      await p.snapshot("run-folder", {
        folder: path.relative(subjects, folder),
        files: record.files,
      });
    });
  });
