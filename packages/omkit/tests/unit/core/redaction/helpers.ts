import fs from "node:fs";
import path from "node:path";
import { readable } from "../../../support/read-report.ts";

/** Every file under `dir`, recursively, as `[relative path, text]`; a report's text unpacked. */
export function filesUnder(dir: string): Array<[string, string]> {
  const out: Array<[string, string]> = [];
  const walk = (at: string): void => {
    for (const entry of fs.readdirSync(at, { withFileTypes: true })) {
      const abs = path.join(at, entry.name);
      if (entry.isDirectory()) walk(abs);
      else out.push([path.relative(dir, abs), readable(abs).toString("latin1")]);
    }
  };
  walk(dir);
  return out;
}

/** The files under `dir` whose bytes or names contain `needle` (as UTF-8). */
export function filesContaining(dir: string, needle: string): string[] {
  const bytes = Buffer.from(needle, "utf8").toString("latin1");
  return filesUnder(dir)
    .filter(([rel, text]) => text.includes(bytes) || rel.includes(needle))
    .map(([rel]) => rel);
}

/** Set env vars for one test; returns the function that puts them back. */
export function withEnv(vars: Record<string, string | undefined>): () => void {
  const saved = Object.fromEntries(Object.keys(vars).map((k) => [k, process.env[k]]));
  for (const [k, v] of Object.entries(vars)) {
    if (v === undefined) delete process.env[k];
    else process.env[k] = v;
  }
  return () => {
    for (const [k, v] of Object.entries(saved)) {
      if (v === undefined) delete process.env[k];
      else process.env[k] = v;
    }
  };
}

/** A GitHub-shaped token, assembled at runtime (push protection is on for this repo). */
export const githubToken = (): string => ["gh", "p_", "a1".repeat(18)].join("");
