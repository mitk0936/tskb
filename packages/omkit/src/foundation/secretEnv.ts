/** Env var name endings that mark a secret, compared without regard to case. */
export const DEFAULT_ENV_SUFFIXES: readonly string[] = [
  "_TOKEN",
  "_SECRET",
  "_PASSWORD",
  "_PASSWD",
  "_SECRET_KEY",
  "_ACCESS_KEY",
  "_PRIVATE_KEY",
  "_API_KEY",
  "_APIKEY",
  "_CREDENTIALS",
  "_CONNECTION_STRING",
];

/** Env var names that are secrets whatever their ending says. */
export const DEFAULT_ENV_NAMES: readonly string[] = [
  "GITHUB_TOKEN",
  "NPM_TOKEN",
  "ANTHROPIC_API_KEY",
  "OPENAI_API_KEY",
];

/**
 * The env vars whose values are secrets: names ending in one of the default suffixes, the
 * default exact names, and names matching `match` — minus the names in `allow`. Empty values
 * are left out; there is nothing to mask.
 */
export function secretEnv(
  env: NodeJS.ProcessEnv,
  opts: { match?: readonly RegExp[]; allow?: readonly string[] } = {}
): Array<{ name: string; value: string }> {
  const allow = new Set(opts.allow ?? []);
  const found: Array<{ name: string; value: string }> = [];
  for (const [name, value] of Object.entries(env)) {
    if (!value || allow.has(name)) continue;
    const upper = name.toUpperCase();
    const secret =
      DEFAULT_ENV_NAMES.includes(upper) ||
      DEFAULT_ENV_SUFFIXES.some((suffix) => upper.endsWith(suffix)) ||
      // `search`, not `test`: a `g`-flagged regex keeps its position between `test` calls.
      (opts.match ?? []).some((re) => name.search(re) >= 0);
    if (secret) found.push({ name, value });
  }
  return found;
}
