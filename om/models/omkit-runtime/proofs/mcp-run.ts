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
      "Spawn `omkit mcp` over stdio as an assistant's host would, and prove how it starts and what each tool call reaches.",
    sideEffects: "Starts an `omkit mcp` server process for the length of the action.",
  })
  .run(async () => {
    const mcp = await intent(
      "spawn `omkit mcp` with stdio piped, as an MCP host does",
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
      const tools = await intent("list the server's tools", async () =>
        (await mcp.client.listTools()).tools.map((t) => t.name)
      );

      await intent("prove the server came up on stdio", async (p) => {
        const server = mcp.client.getServerVersion();
        McpRun.proof("the assistant finds an om, runs it and reads the result", [
          p.assert(mcp.pid !== null, "the host spawned `omkit mcp` as its own process"),
          p.assert(server?.name === "omkit", "the server answered the handshake on stdout"),
          p.assert(tools.includes("run_om"), "it serves omkit's tools"),
          await p.snapshot("mcp-launch", { pid: mcp.pid, server, tools }),
        ]);
      });

      const listed = await intent("list_oms", async (p) => {
        const res = await mcp.client.callTool({ name: "list_oms", arguments: {} });
        const entries = (res.structuredContent as { entries: Array<{ name: string }> }).entries;
        McpRun.proof("the assistant finds an om, runs it and reads the result", [
          p.assert(
            entries.some((o) => o.name === "subject:work"),
            "list_oms found the om through discovery"
          ),
        ]);
        return entries;
      });

      const ran = await intent("run_om subject:work", async (p) => {
        const res = await mcp.client.callTool({
          name: "run_om",
          arguments: { name: "subject:work" },
        });
        const ran = res.structuredContent as { ok: boolean; folder: string };
        McpRun.proof("the assistant finds an om, runs it and reads the result", [
          p.assert(ran.ok, "run_om ran it supervised and returned its verdict"),
        ]);
        return ran;
      });

      await intent("get_run for its folder", async (p) => {
        const res = await mcp.client.callTool({ name: "get_run", arguments: { run: ran.folder } });
        const links = ((res.content ?? []) as Array<{ type: string; uri?: string }>).filter(
          (c) => c.type === "resource_link"
        );
        McpRun.proof("the assistant finds an om, runs it and reads the result", [
          p.assert(links.length > 0, "get_run served the run folder back as resources"),
          await p.snapshot("mcp-run", {
            listed: listed.map((o) => o.name),
            ran,
            resources: links.map((l) => l.uri),
          }),
        ]);
      });
    } finally {
      await intent("hang up: the server process exits", () => mcp.client.close());
    }
  });
