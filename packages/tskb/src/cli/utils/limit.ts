/** Reads `--limit`, or gives `fallback` when it was not passed. */
export function parseLimit(raw: string | undefined, fallback: number): number {
  if (raw === undefined) return fallback;
  const limit = Number(raw);
  if (!/^\d+$/.test(raw) || limit === 0) {
    throw new Error(`--limit must be a whole number above 0, got "${raw}"`);
  }
  return limit;
}
