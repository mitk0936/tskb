import { afterAll, beforeAll, describe, expect, it } from "vitest";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { definitionCode } from "../../../src/output/writers/ReportWriter.ts";
import type { NodeView } from "../../../src/output/writers/views.ts";

let dir: string;
let big: string;
/** Where things sit in the generated file. */
const IFACE = 4801; // `export interface Messages {`
const PROP = 4806; // `"orders.save": …` (its doc comment starts at 4803)

beforeAll(() => {
  dir = fs.realpathSync.native(fs.mkdtempSync(path.join(os.tmpdir(), "omkit-defcode-")));
  big = path.join(dir, "client.d.ts");
  const lines = ["export declare namespace Client {"];
  while (lines.length < IFACE - 1) lines.push(`  export type T${lines.length} = string;`);
  lines.push(
    "  export interface Messages {", // IFACE
    "    first: number;",
    "    /**",
    "     * The save message.",
    "     */",
    '    "orders.save": { id: string };', // PROP
    "    last: number;",
    "  }"
  );
  while (lines.length < 5000) lines.push(`  export type U${lines.length} = string;`);
  lines.push("}");
  fs.writeFileSync(big, lines.join("\n"));
});
afterAll(() => fs.rmSync(dir, { recursive: true, force: true }));

const root = { children: [] } as unknown as NodeView;

describe("definitionCode", () => {
  it("embeds the part of a long file around a site, not its first lines", async () => {
    const site = `${big}:${PROP}`;
    const { code, modules } = await definitionCode(root, [site]);
    const c = code[site]!;
    const mod = modules[c.module]!;
    const start = mod.start ?? 1;
    const at = (line: number) => mod.text.split("\n")[line - start];
    expect(at(PROP)).toContain('"orders.save"');
    expect(at(c.from)).toBeDefined();
    expect(at(c.to)).toBeDefined();
  });

  it("highlights the member itself, with its doc, not the namespace around it", async () => {
    const site = `${big}:${PROP}`;
    const { code } = await definitionCode(root, [site]);
    expect(code[site]).toMatchObject({ from: PROP - 3, to: PROP });
    const iface = `${big}:${IFACE}`;
    const { code: c2 } = await definitionCode(root, [iface]);
    expect(c2[iface]).toMatchObject({ from: IFACE, to: IFACE + 7 });
  });
});

describe("definitionCode: the name an action is bound to", () => {
  let file: string;
  /** The 1-based line holding `needle` in the file. */
  let lineOf: (needle: string) => number;
  beforeAll(() => {
    file = path.join(dir, "actions.ts");
    const text = [
      'import { action } from "omkit";',
      "",
      'export const proveBareRun = action("group:bare-run")',
      '  .describe({ summary: "s" })',
      "  .run(async () => {", // a .run( on its own line, as definedAt names it
      "    return 1;",
      "  });",
      "",
      "export function command(cmd: string) {",
      "  const args = [cmd];",
      "  return wrap(() => action(cmd).run(async () => args));",
      "}",
      "",
      "export const chromePage = (url: string) =>",
      "  action(url).run(async () => url);",
      "",
      "async function main() {",
      '  await action("inline").run(async () => 1);',
      '  const r = await action("awaited").run(async () => 2);',
      "  return r;",
      "}",
      "",
      "function wrap<T>(f: () => T): T {",
      "  return f();",
      "}",
      "void main;",
    ].join("\n");
    fs.writeFileSync(file, text);
    const lines = text.split("\n");
    lineOf = (needle) => lines.findIndex((l) => l.includes(needle)) + 1;
  });
  const bindingAt = async (line: number) => {
    const site = `${file}:${line}`;
    const { code } = await definitionCode(root, [site]);
    return code[site]?.binding;
  };

  it("is the variable an action chain is assigned to", async () => {
    expect(await bindingAt(lineOf(".run(async () => {"))).toBe("proveBareRun");
  });
  it("is the function that returns the action (a battery)", async () => {
    expect(await bindingAt(lineOf("action(cmd).run"))).toBe("command");
    expect(await bindingAt(lineOf("action(url).run"))).toBe("chromePage");
  });
  it("is none for an action run where it is made", async () => {
    expect(await bindingAt(lineOf('action("inline")'))).toBeUndefined();
    expect(await bindingAt(lineOf('action("awaited")'))).toBeUndefined();
  });
});

describe("definitionCode: the code a site runs inside", () => {
  it("gives an assert in an intent the whole intent call as its scope", async () => {
    const file = path.join(dir, "proof.ts");
    fs.writeFileSync(
      file,
      [
        'import { om, intent } from "omkit";', // 1
        'export default om("x").run(async (ctx) => {', // 2
        '  await intent("place the order", async () => {', // 3
        "    const id = 1;", // 4
        '    ctx.assert(id === 1, "placed");', // 5
        "  });", // 6
        "});", // 7
      ].join("\n")
    );
    const site = `${file}:5`;
    const { code } = await definitionCode(root, [site]);
    expect(code[site]).toMatchObject({ from: 5, to: 5, scope: [3, 6] });
  });

  it("collects the sites of a proof's evidence from the tree", async () => {
    const file = path.join(dir, "evidence.ts");
    fs.writeFileSync(file, "const a = 1;\nconst b = 2;\n");
    const tree = {
      children: [
        {
          children: [],
          proof: {
            ok: true,
            trajectory: "T",
            path: "p",
            evidence: [
              { assert: "ok", passed: true, node: "main", sequence: 1, site: `${file}:2` },
            ],
          },
        },
      ],
    } as unknown as NodeView;
    const { code } = await definitionCode(tree);
    expect(code[`${file}:2`]).toMatchObject({ from: 2, to: 2 });
  });
});
