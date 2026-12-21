import { action, intent } from "omkit";
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { StdioClientTransport } from "@modelcontextprotocol/sdk/client/stdio.js";
import { omkitBin, subjectTsconfig, subjects } from "./support.ts";
import { McpRun } from "./trajectory/mcp-run.trajectory.ts";

/**
 * An assistant over MCP, the way a host really starts one: spawn `omkit mcp` with stdio piped,
 * shake hands, then list via discovery, run supervised, and read the run folder back.
 */
export const proveMcpRun = action("omkit-runtime:mcp-run")
  .describe({
    summary:
      "Starts omkit's server for AI assistants (MCP), then finds the sample om, runs it and reads its result through it.",
    sideEffects: "Starts omkit's assistant server (omkit mcp) for as long as this step runs.",
  })
  .run(async () => {
    const mcp = await intent(
      "Start omkit's assistant server, as an assistant's app would",
      async () => {
        const transport = new StdioClientTransport({
          command: process.execPath,
          args: [omkitBin(), "mcp", "--tsconfig", subjectTsconfig],
          cwd: subjects,
          stderr: "pipe",
        });
        const client = new Client({ name: "omkit-runtime-prover", version: "0" });
        await client.connect(transport); // the MCP handshake, over the child's stdin/stdout
        return { client, pid: transport.pid };
      }
    );

    try {
      const tools = await intent("Ask the server what it can do", async () =>
        (await mcp.client.listTools()).tools.map((t) => t.name)
      );

      await intent("Check the server started and answered", async (p) => {
        const server = mcp.client.getServerVersion();
        McpRun.proof("the assistant finds an om, runs it and reads the result", [
          p.assert(mcp.pid !== null, "The assistant server started as a program of its own"),
          p.assert(server?.name === "omkit", "The server answered when the assistant connected"),
          p.assert(tools.includes("run_om"), "It offers omkit's tools to the assistant"),
          await p.snapshot("the server that started", { pid: mcp.pid, server, tools }),
        ]);
      });

      const listed = await intent("Ask the server to list the oms (list_oms)", async (p) => {
        const res = await mcp.client.callTool({ name: "list_oms", arguments: {} });
        const entries = (res.structuredContent as { entries: Array<{ name: string }> }).entries;
        McpRun.proof("the assistant finds an om, runs it and reads the result", [
          p.assert(
            entries.some((o) => o.name === "subject:work"),
            "Listing the oms found the sample om"
          ),
        ]);
        return entries;
      });

      const ran = await intent("Ask the server to run the sample om (run_om)", async (p) => {
        const res = await mcp.client.callTool({
          name: "run_om",
          arguments: { name: "subject:work" },
        });
        const ran = res.structuredContent as { ok: boolean; folder: string };
        McpRun.proof("the assistant finds an om, runs it and reads the result", [
          p.assert(ran.ok, "Running it through the server gave back its result"),
        ]);
        return ran;
      });

      await intent("Ask the server for the run's record (get_run)", async (p) => {
        const res = await mcp.client.callTool({ name: "get_run", arguments: { run: ran.folder } });
        const links = ((res.content ?? []) as Array<{ type: string; uri?: string }>).filter(
          (c) => c.type === "resource_link"
        );
        McpRun.proof("the assistant finds an om, runs it and reads the result", [
          p.assert(links.length > 0, "The server handed back the run's record files"),
          await p.snapshot("what the assistant saw", {
            listed: listed.map((o) => o.name),
            ran,
            resources: links.map((l) => l.uri),
          }),
        ]);
      });
    } finally {
      await intent("Hang up, so the server stops", () => mcp.client.close());
    }
  });
