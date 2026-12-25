import type { SearchHit } from "../../core/search/rank.js";

/** How well a result matched, as every search command reports it. */
export interface MatchInfo {
  /** 0 to 1, comparable between queries. */
  score: number;
  /** Query words found in this node. */
  matched: string[];
  /** How many query words were searched for. */
  words: number;
}

export function matchInfo({ score, matched, words }: SearchHit): MatchInfo {
  return { score: Math.round(score * 100) / 100, matched, words };
}

/** `[0.87, 2/2 words]` */
export function formatMatch({ score, matched, words }: MatchInfo): string {
  return `[${score}, ${matched.length}/${words} words]`;
}

/** `10 of 23` when the list was cut, else just `4`. */
export function formatCount(shown: number, total: number): string {
  return shown < total ? `${shown} of ${total}` : `${total}`;
}
