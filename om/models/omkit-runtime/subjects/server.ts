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
  .args(z.object({ port: z.number().int().positive() }))
  .run(async (ctx, { port }) => {
    // a daemon: never awaited, killed by teardown (shell form — tracked by the registry)
    command(`node "${server}" ${port}`).tag("server");
    await healthcheck({ host: "127.0.0.1", port, timeoutMs: 15_000 }).result;
    ctx.assert(true, `the server answered on ${port}`);
    ctx.cancel();
  });
