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
