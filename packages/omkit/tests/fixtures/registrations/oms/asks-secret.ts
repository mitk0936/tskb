import { om } from "../../../../src/index.ts";
import { prompt } from "../../../../src/actions/prompt.ts";

// Asks for a secret mid-run. An assistant is never asked for one: under MCP the prompt takes
// its default without an `elicitation/create` going out.
om("asks-secret")
  .describe({ summary: "Asks for a secret and asserts it got the default" })
  .mcp()
  .run(async ({ assert }) => {
    const answer = await prompt({
      message: "Token?",
      secret: true,
      default: "fallback-default",
      timeoutMs: 20_000,
    }).result;
    assert(answer === "fallback-default", "the default was used");
  });
