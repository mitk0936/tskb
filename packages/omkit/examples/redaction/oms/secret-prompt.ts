import { om } from "omkit";
import { prompt } from "omkit/actions";

// A secret prompt hides what is typed, never logs the answer, and is never sent to an assistant
// (over MCP it takes its default). With nobody at the terminal it takes its default too.
//
//   npx omkit run secret-prompt
om("secret-prompt")
  .describe({ summary: "Asks for a password with a secret prompt" })
  .run(async () => {
    const password = await prompt({
      message: "Database password?",
      secret: true,
      default: "local-dev-password",
      timeoutMs: 15_000,
    }).result;
    console.log(`connecting with ${password}`);
    return { connectedWith: password };
  });
