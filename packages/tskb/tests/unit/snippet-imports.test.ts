/**
 * Unit tests for the imports a `<Snippet>` is shown with: the doc file's own imports, narrowed
 * to what the snippet uses, with a path into another workspace package shown as its name.
 */
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import ts from "typescript";
import { afterAll, describe, expect, it } from "vitest";
import { extractFromTsxFile } from "../../src/core/extraction/documentation/index.js";

const root = fs.mkdtempSync(path.join(os.tmpdir(), "tskb-snippet-"));

function write(rel: string, text: string): string {
  const file = path.join(root, rel);
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file, text);
  return file;
}

// a workspace: the docs at its root, a library in a package of its own
write("package.json", JSON.stringify({ name: "workspace" }));
write("packages/lib/package.json", JSON.stringify({ name: "@acme/lib" }));
write(
  "packages/lib/src/index.ts",
  "export const action = (n: string) => n;\nexport const om = (n: string) => n;\nexport const unused = 1;\nexport type Cfg = { a: number };\n"
);
write("docs/helpers.ts", "export const helper = () => 1;\n");

/** Extracts `doc` (a .tskb.tsx body) and returns its first snippet's text. */
function snippetOf(doc: string): string {
  const file = write(`docs/d${Math.random().toString(36).slice(2)}.tskb.tsx`, doc);
  const program = ts.createProgram([file], {
    jsx: ts.JsxEmit.Preserve,
    module: ts.ModuleKind.ESNext,
    moduleResolution: ts.ModuleResolutionKind.Bundler,
    baseUrl: root,
    paths: { "lib-alias": ["packages/lib/src/index.ts"] },
    noEmit: true,
  });
  const extracted = extractFromTsxFile(
    program.getSourceFile(file)!,
    undefined,
    program.getTypeChecker()
  );
  const m = /<pre class="tskb-snippet"><code>([\s\S]*?)<\/code><\/pre>/.exec(extracted!.content);
  return m![1]!
    .replace(/&quot;/g, '"')
    .replace(/&gt;/g, ">")
    .replace(/&lt;/g, "<");
}

const Snippet = (body: string): string =>
  `const Snippet = (p: { code: () => void }) => null;\nexport default <Snippet code={() => {\n${body}\n}} />;\n`;

afterAll(() => fs.rmSync(root, { recursive: true, force: true }));

describe("snippet imports", () => {
  it("heads the snippet with the imports it uses, the package named as a reader writes it", () => {
    const text = snippetOf(
      `import { action, om, unused } from "lib-alias";\n` +
        Snippet(`  const lint = action("lint");\n  om("check");`)
    );
    expect(text).toBe(
      `import { action, om } from "@acme/lib";\n\nconst lint = action("lint");\nom("check");`
    );
  });

  it("leaves out imports the snippet does not use, and names it shadows", () => {
    const text = snippetOf(
      `import { action, om } from "lib-alias";\n` +
        Snippet(`  const om = 1;\n  const x = { action: om };\n  x.action;`)
    );
    expect(text).not.toContain("import");
  });

  it("keeps a specifier within the doc's own package as written, and type-only imports", () => {
    const text = snippetOf(
      `import { helper } from "./helpers";\nimport type { Cfg } from "lib-alias";\n` +
        Snippet(`  const c: Cfg = { a: helper() };`)
    );
    expect(text).toBe(
      `import { helper } from "./helpers";\nimport type { Cfg } from "@acme/lib";\n\nconst c: Cfg = { a: helper() };`
    );
  });
});
