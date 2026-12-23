import { randomUUID } from "node:crypto";
import { action, om } from "omkit";

// A login step often prints its response before anyone knows a token is in it. ctx.secret
// registers the value then, and takes it back out of everything already recorded: the log
// lines above it, raw.jsonl on disk, earlier snapshots and files in the run folder.
const login = action("login")
  .describe({ summary: "Pretends to log in and prints the response" })
  .run(async (ctx) => {
    const session = `session-${randomUUID()}`;
    console.log(`login response: {"ok":true,"session":"${session}"}`); // printed before it is known
    await ctx.secret(session, "session"); // from here on, and backwards, it is ‹secret:session›
    return session;
  });

//   npx omkit run late-secret
om("late-secret")
  .describe({ summary: "Registers a secret after it was already logged" })
  .run(async () => {
    const session = await login().result;
    console.log(`using ${session}`);
    return { session };
  });
