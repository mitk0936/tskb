/** Points per matched character, and the extras for how it sits in the text. */
const MATCH = 1;
const CONSECUTIVE = 4;
const WORD_START = 3;
/** A small cost per character before the match, so that ties go to the earlier one. */
const LATE = 0.01;

/** Whether a character at `i` opens a word: after a separator, or a camelCase hump. */
function isWordStart(text: string, i: number): boolean {
  const prev = text[i - 1];
  if (prev === undefined || !/[\p{L}\p{N}]/u.test(prev)) return true;
  return /[a-z]/.test(prev) && /[A-Z]/.test(text[i] ?? "");
}

/**
 * Where `token` falls in `hay` from `start`, or `undefined` if it doesn't fit. Reads forward for
 * the first place it ends, then back from there, which tightens the span to its shortest.
 */
function align(token: string, hay: string, start: number): number[] | undefined {
  let at = start - 1;
  for (const c of token) {
    at = hay.indexOf(c, at + 1);
    if (at === -1) return undefined;
  }
  const positions = new Array<number>(token.length);
  for (let k = token.length - 1; k >= 0; k--) {
    at = hay.lastIndexOf(token[k]!, at);
    positions[k] = at--;
  }
  return positions;
}

function scoreOf(positions: readonly number[], text: string): number {
  const first = positions[0]!;
  const gaps = positions[positions.length - 1]! - first + 1 - positions.length;
  let score = -gaps - first * LATE;
  positions.forEach((p, k) => {
    score += MATCH;
    if (k > 0 && p === positions[k - 1]! + 1) score += CONSECUTIVE;
    if (isWordStart(text, p)) score += WORD_START;
  });
  return score;
}

/**
 * The best score of one lowercased token in `text`, or `undefined` for no match.
 *
 * The characters must come in order and stay close: a match may span at most about twice the
 * token. Without that limit a short token matches nearly any long text — `de` would find the `d`
 * of one word and the `e` of another, and every om with a summary would stay on the list.
 */
function tokenScore(token: string, text: string): number | undefined {
  const hay = text.toLowerCase();
  const maxSpan = token.length * 2 + 2;
  let best: number | undefined;
  const head = token[0]!;
  for (let start = hay.indexOf(head); start !== -1; start = hay.indexOf(head, start + 1)) {
    const positions = align(token, hay, start);
    if (!positions) break; // the rest of the text is shorter still
    if (positions[positions.length - 1]! - positions[0]! + 1 > maxSpan) continue;
    const score = scoreOf(positions, text);
    if (best === undefined || score > best) best = score;
  }
  return best;
}

const tokensOf = (query: string): string[] => query.toLowerCase().split(/\s+/).filter(Boolean);

/**
 * How well `query` matches `text`, higher is better, or `undefined` for no match. Case-insensitive.
 * Each whitespace-separated word of the query must match, anywhere and in any order.
 */
export function fuzzyScore(query: string, text: string): number | undefined {
  let total = 0;
  for (const token of tokensOf(query)) {
    const score = tokenScore(token, text);
    if (score === undefined) return undefined;
    total += score;
  }
  return total;
}

/** The items matching `query`, best first; equal scores keep their order. An empty query keeps all. */
export function fuzzyFilter<T>(items: T[], query: string, textOf: (item: T) => string): T[] {
  if (tokensOf(query).length === 0) return items;
  return items
    .map((item) => ({ item, score: fuzzyScore(query, textOf(item)) }))
    .filter((m): m is { item: T; score: number } => m.score !== undefined)
    .sort((a, b) => b.score - a.score)
    .map((m) => m.item);
}
