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

const MAX_RESULTS = 50;
/** Results scoring below this share of the best one are noise. */
const RELATIVE_CUTOFF = 0.3;
/** Fuzzy hits are for typos, so they always rank under a literal hit in the same field. */
const FUZZY_WEIGHT = 0.6;

/** Words that match nearly every doc and say nothing about what is being looked for. */
const STOP_WORDS = new Set(
  "a an and are as at be by do does for from how in is it of on or that the this to what when where which why with".split(
    " "
  )
);

/** Lower-cases and opens up ids and paths, so "build pipeline" finds `build-pipeline`. */
const normalize = (s: string): string =>
  s
    .replace(/([a-z0-9])([A-Z])/g, "$1 $2")
    .toLowerCase()
    .replace(/[\s\-_./]+/g, " ")
    .trim();

interface IndexedEntry {
  entry: SearchEntry;
  /** Raw lower-cased fields, and their normalized forms, best field first. */
  fields: Array<{ raw: string; norm: string; weight: number }>;
}

/** Ranks nodes against a query: literal matches first, typos only as a fallback. */
export class SearchIndex {
  private readonly items: IndexedEntry[];
  private readonly fuse: Fuse<SearchEntry>;

  constructor(entries: SearchEntry[]) {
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

  search(query: string): SearchEntry[] {
    const words = query.toLowerCase().split(/\s+/).filter(Boolean);
    const meaningful = words.filter((w) => !STOP_WORDS.has(w));
    const tokens = meaningful.length > 0 ? meaningful : words;
    if (tokens.length === 0) return [];

    const scores = new Map<SearchEntry, number>();
    const add = (entry: SearchEntry, score: number): void => {
      scores.set(entry, (scores.get(entry) ?? 0) + score);
    };

    for (const token of tokens) {
      const literal = new Map<SearchEntry, number>();
      for (const { entry, fields } of this.items) {
        const score = literalScore(fields, token);
        if (score > 0) literal.set(entry, score);
      }
      for (const [entry, score] of literal) add(entry, score);
      // Fuzzy matching only helps a word that is spelled wrong.
      if (literal.size === 0) {
        for (const r of this.fuse.search(token)) add(r.item, (1 - (r.score ?? 1)) * FUZZY_WEIGHT);
      }
    }

    const phrase = normalize(query);
    if (phrase.includes(" ")) {
      for (const { entry, fields } of this.items) {
        const hit = fields.find((f) => f.norm.includes(phrase));
        if (hit) add(entry, tokens.length * hit.weight);
      }
    }

    const ranked = [...scores]
      .map(([entry, score]) => ({ entry, score: entry.undocumented ? score * 0.6 : score }))
      .sort((a, b) => b.score - a.score);
    const best = ranked[0]?.score ?? 0;
    return ranked
      .filter(({ score }) => score >= best * RELATIVE_CUTOFF)
      .slice(0, MAX_RESULTS)
      .map(({ entry }) => entry);
  }
}

/** Best field containing the token, with a bonus when it is the whole name or starts a word. */
function literalScore(fields: IndexedEntry["fields"], token: string): number {
  let best = 0;
  for (const { raw, norm, weight } of fields) {
    if (!raw.includes(token)) continue;
    const bonus = raw === token ? 0.6 : ` ${norm}`.includes(` ${token}`) ? 0.25 : 0;
    best = Math.max(best, weight * (1 + bonus));
  }
  return best;
}
