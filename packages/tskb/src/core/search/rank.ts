import Fuse from "fuse.js";

/** One searchable node. `content` is doc text or a module's code outline. */
export interface SearchEntry {
  id: string;
  type: string;
  label: string;
  desc: string;
  path?: string;
  content: string;
  /** True for a file that exists on disk but is not in the map. */
  undocumented?: boolean;
}

/** Results scoring below this share of the best one are noise. */
const RELATIVE_CUTOFF = 0.3;
/** Fuzzy hits are for typos, so they always rank under a literal hit in the same field. */
const FUZZY_WEIGHT = 0.6;

/** What a word is worth when it is a node's whole name. */
const BEST_WORD_SCORE = 1.6;

/** Words that match nearly every doc and say nothing about what is being looked for. */
const STOP_WORDS = new Set(
  "a an and are as at be by do does for from how in is it of on or that the this to what when where which why with".split(
    " "
  )
);

/** Lower-cased words with one space between them, so "build pipeline" finds `build-pipeline`. */
const normalize = (s: string): string =>
  s
    .replace(/([a-z0-9])([A-Z])/g, "$1 $2")
    .toLowerCase()
    .replace(/[^\p{L}\p{N}]+/gu, " ")
    .trim();

export interface SearchHit<E extends SearchEntry = SearchEntry> {
  entry: E;
  /** 0 to 1, comparable between queries. 1 = the query is this node's exact name. */
  score: number;
  /** Query words found literally in this node. */
  matched: string[];
  /** How many query words were searched for, after dropping filler. */
  words: number;
}

interface IndexedEntry<E> {
  entry: E;
  /** Raw lower-cased fields, and their normalized forms, best field first. */
  fields: Array<{ raw: string; norm: string; weight: number }>;
}

interface ParsedQuery {
  /** The query without its punctuation, in the case it was typed. */
  text: string;
  /** Lower-cased words to look for, each once, without filler unless there is nothing else. */
  words: string[];
  /** The whole query normalized, or "" when it is a single word with no parts. */
  phrase: string;
}

/** Drops what surrounds a word in a question, a quote or a pattern, and reads `.\src\a.ts` as `src/a.ts`. */
function parseQuery(query: string): ParsedQuery {
  const typed = query
    .replace(/\\/g, "/")
    .split(/\s+/)
    .map((w) => w.replace(/^["'(!|]+|[?!.,;:"'()|]+$/g, "").replace(/^\.\//, ""))
    .filter((w) => /[\p{L}\p{N}]/u.test(w));
  const text = typed.join(" ");
  const all = [...new Set(typed.map((w) => w.toLowerCase()))];
  const meaningful = all.filter((w) => !STOP_WORDS.has(w));
  const phrase = normalize(text);
  return {
    text,
    words: meaningful.length > 0 ? meaningful : all,
    phrase: phrase.includes(" ") ? phrase : "",
  };
}

/** 2 when the query is the node's name, id or path; 1 when only the case differs; else 0. */
function exactness(entry: SearchEntry, text: string): 0 | 1 | 2 {
  if (entry.undocumented) return 0;
  const names = [entry.label, entry.id, entry.path ?? ""];
  if (names.includes(text)) return 2;
  const lower = text.toLowerCase();
  return names.some((n) => n.toLowerCase() === lower) ? 1 : 0;
}

/** Ranks nodes against a query: exact names, then literal matches; typos only as a fallback. */
export class SearchIndex<E extends SearchEntry = SearchEntry> {
  private readonly items: IndexedEntry<E>[];
  private readonly fuse: Fuse<E>;

  constructor(entries: E[]) {
    this.items = entries.map((entry) => ({
      entry,
      fields: [
        { text: entry.label, weight: 1 },
        { text: entry.id, weight: 0.9 },
        { text: entry.desc, weight: 0.7 },
        { text: entry.path ?? "", weight: 0.6 },
        { text: entry.content, weight: 0.3 },
      ].map(({ text, weight }) => ({ raw: text.toLowerCase(), norm: normalize(text), weight })),
    }));
    this.fuse = new Fuse(entries, {
      keys: ["label", "id"],
      threshold: 0.35,
      includeScore: true,
      ignoreLocation: true,
      minMatchCharLength: 3,
    });
  }

  /** Every match worth showing, best first. The caller decides how many to keep. */
  search(query: string): SearchHit<E>[] {
    const { text, words, phrase } = parseQuery(query);
    if (words.length === 0) return [];

    const found = new Map<E, { points: number; matched: string[] }>();
    const add = (entry: E, points: number, word?: string): void => {
      const hit = found.get(entry) ?? { points: 0, matched: [] };
      hit.points += points;
      if (word) hit.matched.push(word);
      found.set(entry, hit);
    };

    for (const word of words) this.addWord(word, add);
    if (phrase) {
      for (const { entry, fields } of this.items) {
        const hit = fields.find((f) => f.norm.includes(phrase));
        if (hit) add(entry, words.length * hit.weight);
      }
    }

    const max = words.length * BEST_WORD_SCORE + (phrase ? words.length : 0);
    const ranked = [...found]
      .map(([entry, { points, matched }]) => ({
        entry,
        matched,
        points: entry.undocumented ? points * 0.6 : points,
        exact: exactness(entry, text),
      }))
      .sort((a, b) => b.exact - a.exact || b.points - a.points);
    const cutoff = ranked.reduce((top, r) => Math.max(top, r.points), 0) * RELATIVE_CUTOFF;
    return ranked
      .filter((r) => r.exact > 0 || r.points >= cutoff)
      .map(({ entry, matched, points, exact }) => ({
        entry,
        score: exact === 2 ? 1 : Math.min(1, points / max),
        matched,
        words: words.length,
      }));
  }

  private addWord(word: string, add: (entry: E, points: number, word?: string) => void): void {
    let literal = false;
    for (const { entry, fields } of this.items) {
      const points = literalScore(fields, word);
      if (points === 0) continue;
      literal = true;
      add(entry, points, word);
    }
    // Fuzzy matching only helps a word that is spelled wrong.
    if (literal) return;
    for (const r of this.fuse.search(word)) add(r.item, (1 - (r.score ?? 1)) * FUZZY_WEIGHT);
  }
}

/** Best field containing the token, with a bonus when it is the whole name or starts a word. */
function literalScore(fields: IndexedEntry<SearchEntry>["fields"], token: string): number {
  let best = 0;
  for (const { raw, norm, weight } of fields) {
    if (!raw.includes(token)) continue;
    const bonus = raw === token ? BEST_WORD_SCORE - 1 : ` ${norm}`.includes(` ${token}`) ? 0.25 : 0;
    best = Math.max(best, weight * (1 + bonus));
  }
  return best;
}
