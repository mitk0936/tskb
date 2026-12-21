import { action, intent } from "omkit";
import { portFree } from "omkit/actions";
import {
  canListen,
  flatten,
  freePort,
  readResult,
  subject,
  subjectClient,
  watch,
} from "./support.ts";
import { PortLifecycle } from "./trajectory/port-lifecycle.trajectory.ts";

/** A server is spawned, reached on its port, torn down — and the port is free again. */
export const provePortLifecycle = action("omkit-runtime:port-lifecycle")
  .describe({
    summary:
      "Runs a sample om that starts a small web server, checks it answers, and checks its port is free once the run ends.",
    sideEffects: "Briefly uses a free network port on this computer (127.0.0.1).",
  })
  .run(async () => {
    const port = await intent("Pick a free network port", () => freePort());

    const { verdict } = await intent("Run the sample web server on that port", () =>
      watch(subjectClient.run(subject("server"), { env: { OMKIT_ARGS: JSON.stringify({ port }) } }))
    );

    const nodes = await intent("Read what the sample run did", () =>
      flatten(readResult(verdict.folder).root)
    );

    await intent("Check the server started and answered", async (p) => {
      const healthy = nodes.find((n) => n.name === "healthcheck");
      const server = nodes.find((n) => n.name.startsWith("node "));
      PortLifecycle.proof("the server answers, then goes away with the run", [
        p.assert(server !== undefined, "The sample run started its server as one of its steps"),
      ]);
      PortLifecycle.proof("the server answers, then goes away with the run", [
        p.assert(healthy?.status === "ok", "The sample run reached its server on the port"),
      ]);
    });

    await intent("Wait until the port is free again", async () => {
      await portFree(port, { timeoutMs: 10_000 }).result;
    });

    await intent("Check the shutdown freed the port", async (p) => {
      const server = nodes.find((n) => n.name.startsWith("node "));
      // portFree only saw nothing answer; binding the port ourselves shows it is really free
      const rebound = await canListen(port);
      PortLifecycle.proof("the server answers, then goes away with the run", [
        p.assert(
          server?.status === "cancelled",
          "The server was stopped when the sample run ended"
        ),
      ]);
      PortLifecycle.proof("the server answers, then goes away with the run", [
        p.assert(rebound, `Port ${port} was free again after the sample run ended`),
        await p.snapshot("the port and the server", {
          port,
          child: verdict.folder,
          nodes: nodes.map((n) => `${n.path} · ${n.status}`),
        }),
      ]);
    });
  });
