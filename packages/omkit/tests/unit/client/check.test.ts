import { afterAll, beforeAll, describe, expect, test } from "vitest";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { runCheck } from "../../../src/client/check.ts";

const here = path.dirname(fileURLToPath(import.meta.url));
const config = path.join(here, "../../fixtures/unchecked/tsconfig.omkit.json");

// Keep the type-check cache out of the package's node_modules.
let cache: string;
const saved = process.env.OMKIT_CACHE_DIR;
beforeAll(() => {
  cache = fs.mkdtempSync(path.join(os.tmpdir(), "omkit-check-"));
  process.env.OMKIT_CACHE_DIR = cache;
});
afterAll(() => {
  fs.rmSync(cache, { recursive: true, force: true });
  if (saved === undefined) delete process.env.OMKIT_CACHE_DIR;
  else process.env.OMKIT_CACHE_DIR = saved;
});

describe("omkit check", () => {
  test("reports the errors discovery no longer warns about: a missing import and a type error", () => {
    const found = runCheck(config).map((d) => `${path.basename(d.file)}: ${d.message}`);
    expect(found).toHaveLength(2);
    expect(found).toEqual(
      expect.arrayContaining([
        expect.stringMatching(/^orphan\.ts: Cannot find module '\.\.\/lib\/missing\.ts'/),
        expect.stringMatching(/^mistyped\.ts: Type 'string' is not assignable to type 'number'/),
      ])
    );
  });

  test("a tsconfig that is not valid JSON comes back as a diagnostic, not a crash", () => {
    const bad = path.join(cache, "broken", "tsconfig.omkit.json");
    fs.mkdirSync(path.dirname(bad), { recursive: true });
    fs.writeFileSync(bad, '{ "compilerOptions": { "strict": true ');
    expect(runCheck(bad)).toEqual([{ file: bad, line: 0, message: "'}' expected." }]);
  });
});
