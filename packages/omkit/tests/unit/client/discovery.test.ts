import { afterAll, describe, expect, test, vi } from "vitest";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import ts from "typescript";
import { discover } from "../../../src/client/discovery.ts";

const here = path.dirname(fileURLToPath(import.meta.url));
const tsconfig = path.join(here, "../../fixtures/discovery/tsconfig.omkit.json");
const unchecked = path.join(here, "../../fixtures/unchecked");

/** A path as a comparable key: TypeScript spells paths with forward slashes, Node with either. */
const key = (file: string): string => path.normalize(file).toLowerCase();

const tempDirs: string[] = [];
afterAll(() => {
  for (const dir of tempDirs) fs.rmSync(dir, { recursive: true, force: true });
});

/** Write a tsconfig with `text` into a fresh temp folder and return its path. */
function tempConfig(text: string): string {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "omkit-discover-"));
  tempDirs.push(dir);
  const file = path.join(dir, "tsconfig.omkit.json");
  fs.writeFileSync(file, text);
  return file;
}

describe("discover", () => {
  test("finds runnable oms with names, files, and lines", () => {
    const { oms } = discover(tsconfig);
    const names = oms.map((o) => o.name).sort();
    expect(names).toEqual(["build", "dev"]); // not "compile": an intent inside an om is not an om
    const dev = oms.find((o) => o.name === "dev")!;
    expect(path.basename(dev.file)).toBe("dev.ts");
    expect(dev.line).toBeGreaterThan(0);
  });

  test("reads an om's literal .describe({ summary }) without importing it", () => {
    const { oms } = discover(tsconfig);
    expect(oms.find((o) => o.name === "dev")?.summary).toBe("Start the dev stack");
    expect(oms.find((o) => o.name === "build")).not.toHaveProperty("summary");
  });

  test("finds inspectable actions with capability/events metadata", () => {
    const { actions } = discover(tsconfig);
    const build = actions.find((a) => a.name === "build")!;
    expect(build.exportName).toBe("build");
    expect(build.publishesCapability).toBe(true);
    expect(build.events).toBe(true);

    const lint = actions.find((a) => a.name === "lint")!;
    expect(lint.publishesCapability).toBe(false);
    expect(lint.events).toBe(false);
  });

  test("a type-broken file still yields its action, and no type warning", () => {
    const { actions, warnings } = discover(tsconfig);
    expect(actions.some((a) => a.name === "flaky")).toBe(true);
    expect(warnings).toEqual([]); // type errors are `omkit check`'s to report
  });

  test("throws on a missing tsconfig (a fatal config problem, not a warning)", () => {
    expect(() => discover(path.join(here, "does-not-exist.json"))).toThrow(/could not read/);
  });

  test("throws on a tsconfig that is not valid JSON", () => {
    expect(() => discover(tempConfig('{ "compilerOptions": { "strict": true '))).toThrow(
      /could not read/
    );
  });

  test("throws on a tsconfig with an invalid option", () => {
    const config = tempConfig(JSON.stringify({ compilerOptions: { module: "bogus" } }));
    expect(() => discover(config)).toThrow(/invalid .*tsconfig\.omkit\.json/);
  });

  test("finds an action imported by an om, discovered via a relative tsconfig path (regression)", () => {
    // The trigger: a relative tsconfig path makes `parsed.fileNames` relative while the action,
    // pulled in via the om's relative import, resolves to an absolute path — they must still
    // match. Run from the fixture dir so "tsconfig.omkit.json" is relative.
    const dir = path.join(here, "../../fixtures/crossimport");
    const prev = process.cwd();
    try {
      process.chdir(dir);
      const reg = discover("tsconfig.omkit.json");
      expect(reg.oms.map((o) => o.name)).toContain("main");
      expect(reg.actions.map((a) => a.name)).toContain("thing");
    } finally {
      process.chdir(prev);
    }
  });
});

describe("discover reads syntax only", () => {
  const config = path.join(unchecked, "tsconfig.omkit.json");

  test("lists an om that imports a missing file, and one with a type error, without warnings", () => {
    const { oms, warnings } = discover(config);
    expect(oms.map((o) => o.name).sort()).toEqual(["helped", "mistyped", "orphan"]);
    expect(warnings).toEqual([]);
  });

  test("opens no file outside parsed.fileNames", () => {
    const read = vi.spyOn(ts.sys, "readFile");
    let calls: string[];
    try {
      discover(config);
    } finally {
      calls = read.mock.calls.map(([file]) => file); // mockRestore() forgets the calls
      read.mockRestore();
    }
    const opened = new Set(calls.map(key));
    const own = ["oms/helped.ts", "oms/mistyped.ts", "oms/orphan.ts"]
      .concat(["actions/first.ts", "actions/second.ts"])
      .map((f) => path.join(unchecked, f));
    // the config itself, then each file the include lists — never lib/helper.ts, never a lib file
    expect([...opened].sort()).toEqual([config, ...own].map(key).sort());
  });

  test("a listed file that can't be read is a warning, and the rest are still listed", () => {
    const readFile = ts.sys.readFile.bind(ts.sys);
    const read = vi
      .spyOn(ts.sys, "readFile")
      .mockImplementation((file, encoding) =>
        file.endsWith("mistyped.ts") ? undefined : readFile(file, encoding)
      );
    try {
      const { oms, warnings } = discover(config);
      expect(oms.map((o) => o.name).sort()).toEqual(["helped", "orphan"]);
      expect(warnings).toEqual([expect.stringMatching(/^could not read .*mistyped\.ts$/)]);
    } finally {
      read.mockRestore();
    }
  });

  test("keeps the include order, not the order imports would load files in", () => {
    // first.ts imports second.ts, so TypeScript's program lists second.ts before it
    const { actions } = discover(config);
    expect(actions.map((a) => a.name)).toEqual(["first", "second"]);
  });
});
