import { z } from "zod";
import { om, secret } from "omkit";

// secret() marks an arg: its value is masked as ‹secret:deployKey› in the logs and result.json,
// it is asked for with a hidden prompt when missing, and an assistant is told not to pass it.
//
//   OMKIT_ARGS='{"deployKey":"some-long-value"}' npx omkit run secret-args
om("secret-args")
  .describe({ summary: "Takes a secret arg and uses it; the record masks it" })
  .args(
    z.object({
      deployKey: secret(z.string().describe("The deploy key")),
      target: z.string().default("staging"),
    })
  )
  .run(async (_ctx, args) => {
    console.log(`deploying to ${args.target} with ${args.deployKey}`);
    return { target: args.target, used: args.deployKey };
  });
