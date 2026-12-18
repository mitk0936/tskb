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
      "Run a subject server supervised and prove it came up on its port and that teardown freed it.",
    sideEffects: "Briefly binds a free local TCP port (127.0.0.1) inside a child run.",
  })
  .run(async () => {
    const port = await intent("pick a free port", () => freePort());

    const { verdict } = await intent("run subject:server on it, supervised", () =>
      watch(subjectClient.run(subject("server"), { env: { OMKIT_ARGS: JSON.stringify({ port }) } }))
    );

    const nodes = await intent("read the child's run tree", () =>
      flatten(readResult(verdict.folder).root)
    );

    await intent("prove the server came up", async (p) => {
      const healthy = nodes.find((n) => n.name === "healthcheck");
      const server = nodes.find((n) => n.name.startsWith("node "));
      PortLifecycle.proof("the server answers, then goes away with the run", [
        p.assert(server !== undefined, "the child spawned its server as a node"),
      ]);
      PortLifecycle.proof("the server answers, then goes away with the run", [
        p.assert(healthy?.status === "ok", "the child reached its server on the port"),
      ]);
    });

    await intent("wait for the port to be free", async () => {
      await portFree(port, { timeoutMs: 10_000 }).result;
    });

    await intent("prove teardown freed it", async (p) => {
      const server = nodes.find((n) => n.name.startsWith("node "));
      // portFree only saw nothing answer; binding the port ourselves shows it is really free
      const rebound = await canListen(port);
      PortLifecycle.proof("the server answers, then goes away with the run", [
        p.assert(
          server?.status === "cancelled",
          "the server's command was torn down with the child's run"
        ),
      ]);
      PortLifecycle.proof("the server answers, then goes away with the run", [
        p.assert(rebound, `port ${port} was free again after the child's teardown`),
        await p.snapshot("port-lifecycle", {
          port,
          child: verdict.folder,
          nodes: nodes.map((n) => `${n.path} · ${n.status}`),
        }),
      ]);
    });
  });
