import path from "node:path";
import type { PageMatch } from "./chrome-page.ts";

/**
 * Short chip text for the tags a battery puts on its own run, so two calls of the same battery
 * read apart in the report (two `healthcheck`s, two `chromePage`s) without the author having to
 * tag them. A battery tags from inside its body, so an author's own `.tag(…)` comes first.
 */

/** A URL without its scheme or a lone trailing slash: `http://localhost:3000/` → `localhost:3000`. */
export function urlTag(url: string): string {
  return url.replace(/^[a-z][a-z0-9+.-]*:\/\//i, "").replace(/\/$/, "");
}

/**
 * A path relative to where the om runs, with forward slashes: `D:\repo\.tskb` → `.tskb`. Absolute
 * when it lies outside that folder, where a run of `../../` says less than the path itself.
 */
export function pathTag(target: string): string {
  const abs = path.resolve(target);
  const rel = path.relative(process.cwd(), abs);
  const outside = rel === ".." || rel.startsWith(`..${path.sep}`) || path.isAbsolute(rel);
  const shown = rel === "" ? "." : outside ? abs : rel;
  return shown.split(path.sep).join("/");
}

/** A page match as it was written: the URL text, the regex, or the predicate's expression. */
export function matchTag(match: PageMatch): string {
  return typeof match === "string" ? match : match instanceof RegExp ? String(match) : match.js;
}

/**
 * Which page a page battery means, from what the call asked for: the URL it goes to, else the
 * page it looks for, else the CDP address it attaches to. Undefined when it was handed a live
 * handle and told nothing more.
 */
export function pageTag(where: {
  url?: string;
  match?: PageMatch;
  endpoint?: unknown;
}): string | undefined {
  if (where.url !== undefined) return urlTag(where.url);
  if (where.match !== undefined) return matchTag(where.match);
  return typeof where.endpoint === "string" ? urlTag(where.endpoint) : undefined;
}
