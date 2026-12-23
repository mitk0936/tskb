import { existsSync } from "node:fs";
import path from "node:path";
import { pathToFileURL } from "node:url";
import {
  ConfigError,
  validateProjectConfig,
  type OmkitProjectConfig,
} from "../foundation/projectConfig.ts";

/** The config file names omkit looks for, in order; the first one found wins. */
export const CONFIG_FILES: readonly string[] = [
  "omkit.config.ts",
  "omkit.config.mts",
  "omkit.config.js",
  "omkit.config.mjs",
];

/**
 * Where the config file lives: the project root a frontend named (`OMKIT_ROOT`, the folder of
 * `tsconfig.omkit.json`), or the working directory for a bare run nobody named a root for —
 * the same rule `logs/` follows.
 */
export function configRoot(): string {
  const root = process.env.OMKIT_ROOT;
  return root ? path.resolve(root) : process.cwd();
}

/** The config file in `dir`, if there is one. */
export function findProjectConfig(dir: string): string | undefined {
  return CONFIG_FILES.map((name) => path.join(dir, name)).find((file) => existsSync(file));
}

/**
 * Load and check the project's config. No file means the defaults. A file that fails to import
 * or to validate rejects with a {@link ConfigError} naming it: a run must not start on a config
 * it could not read, since that could leave a secret unmasked.
 *
 * Imported in the om's own process, which already runs under the tsx loader, so a `.ts` file
 * needs nothing extra.
 */
export async function loadProjectConfig(
  dir: string = configRoot()
): Promise<{ file?: string; config: OmkitProjectConfig }> {
  const file = findProjectConfig(dir);
  if (!file) return { config: {} };
  let mod: { default?: unknown };
  try {
    mod = (await import(pathToFileURL(file).href)) as { default?: unknown };
  } catch (e) {
    const message = e instanceof Error ? e.message : String(e);
    throw new ConfigError(`omkit.config: ${file}: failed to load: ${message}`);
  }
  return { file, config: validateProjectConfig(mod.default, file) };
}
