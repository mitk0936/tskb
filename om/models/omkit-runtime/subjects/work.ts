/**
 * subject:work — an ordinary om for the proofs to run in every mode (bare, supervised, over
 * MCP): an action that logs and asserts, a shell command with output, and a snapshot.
 */
import path from "node:path";
import { om, action } from "omkit";
import { command } from "omkit/actions";

const hello = path.join(import.meta.dirname, "hello.mjs");

const greet = action("greet")
  .describe({ summary: "Says hello in the log and checks that it ran." })
  .run(async (ctx) => {
    console.log("hello from an action");
    ctx.assert(true, "the action ran");
    return 1;
  });

await om("subject:work")
  .describe({
    summary:
      "A small sample om that omkit:runtime runs every way: from a terminal, from another program and from an AI assistant.",
  })
  .mcp()
  .run(async (ctx) => {
    await greet().result;
    // the shell form, so it goes through ctx.proc and the process registry
    await command(`node "${hello}"`).tag("Print a line from a script").result;
    await ctx.snapshot("work", { done: true });
  });
