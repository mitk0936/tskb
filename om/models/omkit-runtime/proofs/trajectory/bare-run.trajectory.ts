import { machine, om, omkit } from "../../landmarks.ts";
import { OmkitMap } from "../../map.ts";

export const BareRun = OmkitMap.trajectory("Run an om from the terminal", {
  desc: "You type `omkit run`. The om runs in its own process, shows its progress in your terminal, and leaves a run folder behind.",
}).path("the om runs and leaves its record", (p) =>
  p
    .from(machine.developer)
    .to(omkit.runCommand, "types `omkit run <om>`")
    .to(omkit.startInTerminal, "passes the om's file")
    .to(om.engine, "forks a new process")
    .to(om.statusLine, "streams the log")
    .to(machine.terminal, "draws the progress")
    .from(om.engine)
    .to(machine.runFolder, "writes the record")
);
