import { om } from "../../../src/index.ts";

// Registers a secret late, then dies before finalize: what is on disk must already be clean.
om("killed").run(async (ctx) => {
  const v = process.env.KILL_TEST_VALUE ?? "";
  console.log(`got ${v}`);
  await new Promise((r) => setTimeout(r, 50));
  await ctx.secret(v, "late");
  process.kill(process.pid, "SIGKILL");
});
