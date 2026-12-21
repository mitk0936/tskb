/**
 * subject:asks — asks one question and asserts the answer, so a supervised run has a prompt
 * for its frontend to answer.
 */
import { om } from "omkit";
import { prompt } from "omkit/actions";

await om("subject:asks")
  .describe({ summary: "A sample om that asks one question and checks the answer." })
  .run(async (ctx) => {
    const colour = await prompt({ message: "Favourite colour?", timeoutMs: 15_000 }).result;
    ctx.assert(colour === "blue", "the answer came back: blue");
  });
