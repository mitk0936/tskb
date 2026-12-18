/**
 * omkit/frontends — the processes' entry points that sit over the client: the CLI's argv
 * parser (the bin's first step), its run and mcp commands, the interactive app, and the MCP
 * server. Exported so code can *refer* to them (a view of omkit's runtime), not as a stable
 * API.
 *
 * Kept apart from `omkit/internals` because loading them is not free: the interactive app
 * pulls in Ink and React, the server the MCP SDK. Re-exports only — importing these starts,
 * renders, or listens to nothing.
 *
 * @internal
 */
export { parseCli } from "../cli/index.ts";
export { runCommand } from "../cli/commands/run.ts";
export { mcpCommand } from "../cli/commands/mcp.ts";
export { launchUi } from "../cli/commands/ui.tsx";
export { createMcpServer, startMcpServer } from "../mcp/server.ts";
