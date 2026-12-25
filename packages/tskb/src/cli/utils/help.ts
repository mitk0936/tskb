/**
 * Get CLI help text
 */
export function getHelpText(): string {
  return `Usage:
  tskb init [--yes|-y]
  tskb build <glob> [--tsconfig <path>] [--watch [--watch-path <path>]...] [--verbose]
  tskb ls [--depth <n>] [--optimized] [--plain] [--verbose]
  tskb pick <identifier> [--optimized] [--plain] [--verbose]
  tskb search <query> [--type <kind>] [--limit <n>] [--optimized] [--plain] [--verbose]
  tskb context <identifier> [--depth <n>] [--optimized] [--plain] [--verbose]
  tskb docs [<query>] [--limit <n>] [--optimized] [--plain] [--verbose]
  tskb flows [<query>] [--limit <n>] [--optimized] [--plain] [--verbose]
  tskb registry [<query>] [--type <kind>] [--limit <n>] [--optimized] [--plain] [--verbose]
  tskb explore [--port <n>] [--no-open] [--export [path]]
  tskb --help | -h

Examples:
  # Init — scaffold tskb in a new or existing repo (interactive)
  tskb init
  tskb init --yes                                         # Accept all defaults (non-interactive)

  # Build command - typically run on pre-commit hooks, post-install scripts, or CI pipelines
  # Validates that .tskb.tsx docs match the actual codebase (folders, modules, exports)
  # Produces a queryable knowledge graph artifact for code assistants
  tskb build "src/**/*.tsx" --tsconfig ./tsconfig.json
  tskb build "src/**/*.tsx" --watch                       # Rebuild on doc changes (Ctrl+C to stop)
  tskb build "src/**/*.tsx" --watch --watch-path ./src    # Also rebuild on changes under ./src

  # Query commands - primarily used by code assistants to explore architecture
  tskb ls --depth 4                                       # List folders up to depth 4
  tskb ls --depth -1                                      # List all folders (unlimited depth)
  tskb pick "authentication.services"                     # Pick a folder by ID
  tskb pick "src/client"                                  # Pick a folder by path
  tskb pick "auth.AuthService"                            # Pick a module by ID
  tskb pick "jsxRuntime"                                  # Pick a term by ID
  tskb search "how does a login work?"                    # Search by question, keywords or name
  tskb search "auth" --type doc --limit 5                 # One kind of node, first 5 results
  tskb search -- --watch                                  # A query that starts with a dash goes after --
  tskb context "tskb.cli"                                 # Get full context for an area (depth 1)
  tskb context "tskb.cli" --depth 2                       # Deeper traversal with docs
  tskb docs                                               # List all docs sorted by priority
  tskb docs "auth"                                        # Search docs by query
  tskb flows                                               # List all flows sorted by priority
  tskb flows "login"                                      # Search flows by query
  tskb registry                                           # Overview of registered nodes (counts + samples)
  tskb registry --type=term                               # List all Terms
  tskb registry "session"                                 # Search folders/modules/exports/files/externals/terms
  tskb registry "session" --type=term                     # Search one kind

  # Explore — open an interactive visual graph explorer in the browser
  tskb explore                                            # Serve at http://localhost:4442
  tskb explore --port 8080                                # Use a custom port
  tskb explore --no-open                                  # Don't auto-open browser
  tskb explore --export                                   # Export to .tskb/explorer/
  tskb explore --export ./docs/explorer                   # Export to custom path`;
}

/** Prints the help as an error, for a call without a command. */
export function printHelpAndExit(): never {
  console.error(getHelpText());
  process.exit(1);
}
