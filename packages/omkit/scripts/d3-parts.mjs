// The parts of d3 the report's page uses, bundled at build time: a report carries them in every
// copy, and all of d3 is five times their size.
import { fileURLToPath } from "node:url";
import * as d3 from "d3";
import { build } from "esbuild";

/** The names `source` takes from the global `d3`, each once. */
export function d3Parts(source) {
  const names = new Set([...source.matchAll(/\bd3\s*\.\s*([A-Za-z]\w*)/g)].map((m) => m[1]));
  for (const name of names)
    if (!(name in d3)) throw new Error(`the report's page uses d3.${name}: d3 has no "${name}"`);
  return [...names].sort();
}

/** A script that defines the global `d3` with only `parts` in it, and d3's copyright line. */
export async function bundleD3(parts) {
  const { outputFiles } = await build({
    stdin: {
      contents: `export { ${parts.join(", ")} } from "d3";`,
      resolveDir: fileURLToPath(new URL(".", import.meta.url)),
    },
    bundle: true,
    minify: true,
    format: "iife",
    globalName: "d3",
    legalComments: "none",
    banner: { js: `// https://d3js.org v${d3.version} Copyright 2010-2023 Mike Bostock` },
    write: false,
  });
  return outputFiles[0].text;
}
