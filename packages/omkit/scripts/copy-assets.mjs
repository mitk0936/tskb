// tsc emits only what it compiles; the report viewer's plain .css/.js files ride along here,
// minified: they are packed into every report.html, so each byte is paid once per report. With
// them goes d3.js, the parts of d3 they use, so an installed omkit doesn't need d3 itself.
import { chmodSync, cpSync, readdirSync, readFileSync, writeFileSync } from "node:fs";
import { transform } from "esbuild";
import { bundleD3, d3Parts } from "./d3-parts.mjs";

const from = "src/output/writers/report";
const to = "dist/output/writers/report";
cpSync(from, to, { recursive: true });
const scripts = readdirSync(from).filter((name) => name.endsWith(".js"));
const source = scripts.map((name) => readFileSync(`${from}/${name}`, "utf8")).join("\n");
writeFileSync(`${to}/d3.js`, await bundleD3(d3Parts(source)));
for (const name of readdirSync(from)) {
  const loader = name.endsWith(".css") ? "css" : "js";
  const { code } = await transform(readFileSync(`${from}/${name}`, "utf8"), {
    loader,
    minify: true,
    legalComments: "none",
  });
  writeFileSync(`${to}/${name}`, code);
}

// tsc writes the CLI entry without the execute bit, so the `omkit` bin link would be refused
chmodSync("dist/cli/index.js", 0o755);
