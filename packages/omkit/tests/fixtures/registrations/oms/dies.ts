import { om } from "../../../../src/index.ts";

// Ends its own process mid-body, as a crash or a stray `process.exit` would: the run has a
// folder, and no verdict ever comes. It prints nothing, so there is no output to explain it.
om("dies")
  .describe({ summary: "Dies in its body, before it can report a verdict" })
  .mcp()
  .run(async () => {
    // Long enough for the messages already sent to leave the process.
    await new Promise((resolve) => setTimeout(resolve, 200));
    process.exit(1);
  });
