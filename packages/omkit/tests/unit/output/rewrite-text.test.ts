import { afterAll, describe, expect, test } from "vitest";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { rewriteTextFile } from "../../../src/output/scan/rewriteText.ts";

const dir = fs.mkdtempSync(path.join(os.tmpdir(), "omkit-rewrite-"));
afterAll(() => fs.rmSync(dir, { recursive: true, force: true, maxRetries: 3 }));

let n = 0;
function file(text: string): string {
  const f = path.join(dir, `f${++n}.txt`);
  fs.writeFileSync(f, text);
  return f;
}
const mask = (line: string): string => line.replaceAll("secret", "‹s›");

describe("rewriteTextFile", () => {
  test("leaves a file it would not change untouched", async () => {
    const f = file("a\nb\n");
    const before = fs.statSync(f).mtimeMs;
    await new Promise((r) => setTimeout(r, 20));
    expect(await rewriteTextFile(f, mask)).toEqual({ outcome: "unchanged" });
    expect(fs.statSync(f).mtimeMs).toBe(before);
    expect(fs.readdirSync(dir).filter((x) => x.includes("omkit-tmp"))).toEqual([]);
  });

  test("rewrites a changed file line by line, keeping line endings", async () => {
    const f = file("x secret y\r\nplain\nlast secret");
    expect(await rewriteTextFile(f, mask)).toEqual({ outcome: "rewritten" });
    expect(fs.readFileSync(f, "utf8")).toBe("x ‹s› y\r\nplain\nlast ‹s›");
    expect(fs.readdirSync(dir).filter((x) => x.includes("omkit-tmp"))).toEqual([]);
  });

  test("keeps multi-byte characters split across read chunks", async () => {
    const line = `${"é".repeat(40_000)} secret`;
    const f = file(`${line}\n${line}\n`);
    await rewriteTextFile(f, mask);
    const masked = `${"é".repeat(40_000)} ‹s›`;
    expect(fs.readFileSync(f, "utf8")).toBe(`${masked}\n${masked}\n`);
  });

  test("a rename that fails leaves the original and reports why", async () => {
    const f = file("a secret\n");
    const busy = async (): Promise<void> => {
      throw Object.assign(new Error("busy"), { code: "EBUSY" });
    };
    expect(await rewriteTextFile(f, mask, { rename: busy })).toEqual({
      outcome: "skipped",
      reason: "EBUSY",
    });
    expect(fs.readFileSync(f, "utf8")).toBe("a secret\n");
    expect(fs.readdirSync(dir).filter((x) => x.includes("omkit-tmp"))).toEqual([]);
  });
});
