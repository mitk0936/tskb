/**
 * subject:server — starts an HTTP server on the given port, waits until it answers, then ends
 * the run. Teardown has to kill the server; the proof checks the port is free afterwards.
 */
import path from "node:path";
import { z } from "zod";
import { om } from "omkit";
import { command, healthcheck } from "omkit/actions";

const server = path.join(import.meta.dirname, "http-server.mjs");

await om("subject:server")
  .describe({
    summary: "A sample om that starts a small web server, waits until it answers, then ends.",
  })
  .args(z.object({ port: z.number().int().positive() }))
  .run(async (ctx, { port }) => {
    // a daemon: never awaited, killed by teardown (shell form — tracked by the registry)
    command(`node "${server}" ${port}`).tag("Run the sample web server");
    await healthcheck({ host: "127.0.0.1", port, timeoutMs: 15_000 }).tag("Wait until it answers")
      .result;
    ctx.assert(true, `The server answered on port ${port}`);
    ctx.cancel();
  });
