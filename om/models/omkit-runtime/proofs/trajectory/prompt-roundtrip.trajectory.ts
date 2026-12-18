import { om, omkit } from "../../landmarks.ts";
import { OmkitMap } from "../../map.ts";

export const PromptRoundtrip = OmkitMap.trajectory("Ask the user a question", {
  desc: "An om started by a tool needs an answer. The question goes out to the tool, and the om waits until the answer comes back.",
}).path("the answer reaches the om", (p) =>
  p
    .from(om.question)
    .to(om.callerLink, "asks, and waits")
    .to(omkit.session, "sends the question over IPC")
    .to(omkit.caller, "shows the question")
    .to(omkit.session, "gives the answer")
    .to(om.callerLink, "sends the answer over IPC")
    .to(om.question, "the om carries on")
);
