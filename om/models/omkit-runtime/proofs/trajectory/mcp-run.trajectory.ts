import { assistantApp, machine, om, omkit } from "../../landmarks.ts";
import { OmkitMap } from "../../map.ts";

export const McpRun = OmkitMap.trajectory("Run an om from an AI assistant", {
  desc: "An assistant asks omkit which oms exist, runs one, and gets its result and files back.",
}).path("the assistant finds an om, runs it and reads the result", (p) =>
  p
    .from(assistantApp.assistant)
    .to(omkit.mcpServer, "starts `omkit mcp`, calls its tools")
    .to(omkit.findOms, "list_oms")
    .from(omkit.mcpServer)
    .to(omkit.startSupervised, "run_om")
    .to(om.engine, "forks a new process")
    .to(machine.runFolder, "writes the record")
    .from(omkit.mcpServer)
    .to(machine.runFolder, "reads the result")
    .from(omkit.mcpServer)
    .to(assistantApp.assistant, "returns the result and file links")
);
