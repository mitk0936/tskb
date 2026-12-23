import { afterAll, afterEach, describe, expect, test } from "vitest";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import {
  CONFIG_FILES,
  configRoot,
  findProjectConfig,
  loadProjectConfig,
} from "../../../src/core/loadProjectConfig.ts";
import { ConfigError } from "../../../src/foundation/projectConfig.ts";

const made: string[] = [];
/** A fresh folder per case: a config module, once imported, stays cached under its path. */
function folderWith(files: Record<string, string>): string {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "omkit-config-"));
  made.push(dir);
  for (const [name, text] of Object.entries(files)) fs.writeFileSync(path.join(dir, name), text);
  return dir;
}

const savedRoot = process.env.OMKIT_ROOT;
afterEach(() => {
  if (savedRoot === undefined) delete process.env.OMKIT_ROOT;
  else process.env.OMKIT_ROOT = savedRoot;
});
afterAll(() => {
  for (const dir of made) fs.rmSync(dir, { recursive: true, force: true, maxRetries: 3 });
});

describe("loadProjectConfig", () => {
  test("looks for the four file names in order", () => {
    expect(CONFIG_FILES).toEqual([
      "omkit.config.ts",
      "omkit.config.mts",
      "omkit.config.js",
      "omkit.config.mjs",
    ]);
  });

  test.each(["omkit.config.ts", "omkit.config.mts", "omkit.config.js", "omkit.config.mjs"])(
    "finds and loads %s",
    async (name) => {
      const dir = folderWith({ [name]: "export default { redaction: { strict: true } };\n" });
      const loaded = await loadProjectConfig(dir);
      expect(loaded.file).toBe(path.join(dir, name));
      expect(loaded.config).toEqual({ redaction: { strict: true } });
    }
  );

  test(".ts wins over .js when both exist", () => {
    const dir = folderWith({
      "omkit.config.js": "export default {};\n",
      "omkit.config.ts": "export default {};\n",
    });
    expect(findProjectConfig(dir)).toBe(path.join(dir, "omkit.config.ts"));
  });

  test("no file means the defaults", async () => {
    const dir = folderWith({});
    expect(await loadProjectConfig(dir)).toEqual({ config: {} });
  });

  test("a file that does not load fails with its name", async () => {
    const dir = folderWith({ "omkit.config.mjs": "export default {\n" });
    const error = await loadProjectConfig(dir).catch((e: unknown) => e);
    expect(error).toBeInstanceOf(ConfigError);
    expect((error as Error).message).toContain(
      `omkit.config: ${path.join(dir, "omkit.config.mjs")}: failed to load`
    );
  });

  test("a file that does not validate fails with its name", async () => {
    const dir = folderWith({ "omkit.config.mjs": "export default { nope: 1 };\n" });
    await expect(loadProjectConfig(dir)).rejects.toThrow(/unknown key "nope"/);
  });

  test("configRoot is OMKIT_ROOT, else the working directory", () => {
    process.env.OMKIT_ROOT = "/some/root";
    expect(configRoot()).toBe(path.resolve("/some/root"));
    delete process.env.OMKIT_ROOT;
    expect(configRoot()).toBe(process.cwd());
  });
});
