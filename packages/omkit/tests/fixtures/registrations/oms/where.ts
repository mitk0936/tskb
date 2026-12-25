import { om } from "../../../../src/index.ts";

om("where")
  .describe({ summary: "Returns the folder it was started in" })
  .mcp()
  .run(async () => process.cwd());
