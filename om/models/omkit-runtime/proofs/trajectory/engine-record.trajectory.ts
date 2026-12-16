import { machine, om } from "../../landmarks.ts";
import { OmkitMap } from "../../map.ts";

/** Two paths, because a line gets into the log two ways; from there on they are the same. */
export const EngineRecord = OmkitMap.trajectory("Record a run", {
  desc: "How a line your code prints ends up in the run folder, under the name of the action it came from.",
})
  .path("an action logs a line", (p) =>
    p
      .from(om.engine)
      .to(om.startAction, "the om calls an action")
      .to(om.log, "the action logs a line")
      .to(om.logFile, "passes it on at once")
      .to(machine.runFolder, "raw.jsonl")
      .from(om.engine)
      .to(machine.runFolder, "at the end: result and report")
  )
  .path("a command prints a line", (p) =>
    p
      .from(om.engine)
      .to(om.programs, "the om calls command()")
      .to(machine.program, "starts it")
      .to(om.programs, "prints a line")
      .to(om.log, "logs it under the command's name")
      .to(om.logFile, "passes it on at once")
      .to(machine.runFolder, "raw.jsonl")
      .from(om.engine)
      .to(machine.runFolder, "at the end: result and report")
  );
