import { om, omkit } from "../../landmarks.ts";
import { OmkitMap } from "../../map.ts";

export const SupervisedRun = OmkitMap.trajectory("Run an om from a tool", {
  desc: "A tool starts an om through omkit's client and follows it live: every log line, then the result.",
}).path("the tool follows the run to its result", (p) =>
  p
    .from(omkit.caller)
    .to(omkit.startSupervised, "calls client.run()")
    .to(om.engine, "forks a new process")
    .to(om.callerLink, "log lines, then the result")
    .to(omkit.session, "sends them over IPC")
    .to(omkit.caller, "log events, then the result")
);
