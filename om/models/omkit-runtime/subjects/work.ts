/**
 * subject:work — an ordinary om for the proofs to run in every mode (bare, supervised, over
 * MCP): an action that logs and asserts, a shell command with output, and a snapshot.
 */
import path from "node:path";
import { om, action } from "omkit";
import { command } from "omkit/actions";

const hello = path.join(import.meta.dirname, "hello.mjs");

const greet = action("greet").run(async (ctx) => {
  console.log("hello from an action");
  ctx.assert(true, "the action ran");
  return 1;
});

await om("subject:work")
  .describe({ summary: "A small om the omkit-runtime prover runs bare, supervised and over MCP." })
  .mcp()
  .run(async (ctx) => {
    await greet().result;
    // the shell form, so it goes through ctx.proc and the process registry
    await command(`node "${hello}"`).result;
    await ctx.snapshot("work", { done: true });
  });
