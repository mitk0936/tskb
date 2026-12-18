// @ts-check
import { fileURLToPath } from "url";
import path from "path";
import { baseConfig } from "../../eslint.base.config.js";

const __dirname = path.dirname(fileURLToPath(import.meta.url));

/**
 * Downward-only layer imports (foundation → system → output → core → actions).
 * Each layer forbids importing from the layers above it; the load-bearing rule is
 * `output ✗ core`, which keeps the log/output model decoupled from the execution
 * tree (attribution is injected). See the design spec.
 */
const boundary = (dir, forbid, message) => ({
  files: [`src/${dir}/**/*.ts`],
  rules: { "no-restricted-imports": ["error", { patterns: [{ group: forbid, message }] }] },
});

export default [
  // _prev is the pre-swap implementation, kept as a fallback — not linted.
  { ignores: ["dist/**", "node_modules/**", "**/*.d.ts", "src/_prev/**"] },
  ...baseConfig({ tsconfigRootDir: __dirname }),

  boundary(
    "foundation",
    ["**/system/**", "**/output/**", "**/core/**", "**/actions/**"],
    "foundation is the base layer — it may not import any higher layer"
  ),
  boundary(
    "system",
    ["**/output/**", "**/core/**", "**/actions/**"],
    "system may only import foundation"
  ),
  boundary(
    "output",
    ["**/core/**", "**/actions/**"],
    "output must not import core (inject attribution) or actions"
  ),
  boundary("core", ["**/actions/**"], "core must not import actions"),
  boundary(
    "actions",
    ["**/output/**"],
    "actions build on core/system/foundation — not output directly"
  ),

  // Maps describe structure only — no run, no engine. Keeping them on foundation alone means
  // `omkit/maps` loads nothing of the runtime and can be imported anywhere.
  boundary(
    "maps",
    [
      "**/system/**",
      "**/output/**",
      "**/core/**",
      "**/actions/**",
      "**/client/**",
      "**/cli/**",
      "**/mcp/**",
      "**/skill/**",
    ],
    "maps is standalone structure — it may import foundation only"
  ),

  // The `omkit/internals` and `omkit/frontends` barrels only re-export their layers. Keeping each
  // to its own layers keeps the cheap one cheap: internals must not pull in the client, the CLI
  // (Ink), or the MCP SDK.
  boundary(
    "internals",
    ["**/client/**", "**/cli/**", "**/mcp/**", "**/actions/**", "**/skill/**", "**/maps/**"],
    "omkit/internals re-exports core, output and system only"
  ),
  boundary(
    "frontends",
    ["**/actions/**", "**/skill/**", "**/maps/**"],
    "omkit/frontends re-exports the CLI and MCP entry points only"
  ),

  // The client is the headless, UI-free engine layer. It sits above core (the om runtime's
  // interaction protocol) but below every frontend: it may import core and foundation, and it
  // must not reach up into the CLI (commands, Ink app, bin) nor sideways into the output writers
  // or the action batteries. Keeps it reusable by the future MCP server unchanged.
  boundary(
    "client",
    ["**/cli/**", "**/output/**", "**/actions/**", "@modelcontextprotocol/*"],
    "the client is the UI-free engine — it may import core and foundation, not the CLI, output, actions, or the MCP SDK"
  ),

  // The MCP server is a frontend: it may reach down into the client, core and foundation,
  // but not sideways into the CLI, the output writers, or the action batteries.
  boundary(
    "mcp",
    ["**/cli/**", "**/output/**", "**/actions/**"],
    "the mcp server is a frontend over the client — not the CLI, output, or actions"
  ),

  // The skill generator reads registrations and writes markdown. It sits beside the mcp server
  // rather than under it — nothing about generating a file should depend on the server being
  // built, which is what keeps the generator shippable on its own.
  boundary(
    "skill",
    ["**/cli/**", "**/output/**", "**/actions/**", "**/mcp/**", "@modelcontextprotocol/*"],
    "the skill generator reads the client and core — not the CLI, output, actions, or the MCP server"
  ),

  // These own the real console (terminal writer / capture / live render); actions
  // emit via `console.*` by design, and the CLI/bin writes results to the terminal.
  // So `no-console` is expected.
  {
    files: [
      "src/core/ExecutionTree.ts",
      "src/core/action.ts",
      "src/output/console/ConsoleCapture.ts",
      "src/output/LiveRenderer.ts",
      "src/actions/**/*.ts",
      "src/cli/**/*.{ts,tsx}",
    ],
    rules: { "no-console": "off" },
  },

  // Must stay LAST: flat config resolves a rule by the final matching entry, and the
  // `src/cli/**` exemption above would otherwise re-enable console in the mcp command.
  // stdout is the JSON-RPC stream — a stray console.log corrupts it, and the failure
  // reaches the client as an unexplained parse error with nothing to work from.
  {
    files: ["src/mcp/**/*.ts", "src/cli/commands/mcp.ts"],
    rules: { "no-console": "error" },
  },
];
