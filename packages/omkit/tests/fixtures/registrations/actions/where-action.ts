import { action } from "../../../../src/index.ts";

export const whereAction = action("whereAction")
  .describe({ summary: "Returns the folder it was started in" })
  .mcp()
  .run(async () => process.cwd());
