// tsc emits only what it compiles; the report viewer's plain .css/.js files ride along here,
// minified: they are pasted into every report.html, so each byte is paid once per report.
import { chmodSync, cpSync, readFileSync, writeFileSync } from "node:fs";
import { transform } from "esbuild";

const from = "src/output/writers/report";
const to = "dist/output/writers/report";
cpSync(from, to, { recursive: true });
for (const [name, loader] of [
  ["report.js", "js"],
  ["story.js", "js"],
  ["shapes.js", "js"],
  ["report.css", "css"],
]) {
  const { code } = await transform(readFileSync(`${from}/${name}`, "utf8"), {
    loader,
    minify: true,
    legalComments: "none",
  });
  writeFileSync(`${to}/${name}`, code);
}

// tsc writes the CLI entry without the execute bit, so the `omkit` bin link would be refused
chmodSync("dist/cli/index.js", 0o755);
