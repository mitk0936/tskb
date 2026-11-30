// tsc emits only what it compiles; the report viewer's plain .css/.js files ride along here.
import { chmodSync, cpSync } from "node:fs";

cpSync("src/output/writers/report", "dist/output/writers/report", { recursive: true });

// tsc writes the CLI entry without the execute bit, so the `omkit` bin link would be refused
chmodSync("dist/cli/index.js", 0o755);
