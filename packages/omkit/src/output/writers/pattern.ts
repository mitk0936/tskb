import type { NodeCode } from "../../foundation/evidence.ts";
import type { Pattern } from "../../foundation/pattern.ts";

/** What {@link patternOf} reads: a declaration's name and kind, and whether it holds a collection. */
export type NamedCode = Pick<NodeCode, "symbol" | "symbolKind"> & { readonly collection?: boolean };

/** The word that names each pattern, and the ones that mean the same. */
const WORDS = new Map<string, Pattern>([
  ["store", "store"],
  ["database", "database"],
  ["repository", "database"],
  ["cache", "cache"],
  ["queue", "queue"],
  ["publisher", "publisher"],
  ["emitter", "publisher"],
  ["broadcaster", "publisher"],
  ["subscriber", "subscriber"],
  ["listener", "subscriber"],
  ["observer", "subscriber"],
  ["handler", "subscriber"],
  ["router", "router"],
  ["dispatcher", "router"],
  ["guard", "guard"],
  ["filter", "filter"],
  ["mutex", "mutex"],
  ["semaphore", "mutex"],
  ["lock", "mutex"],
  ["barrier", "barrier"],
  ["latch", "barrier"],
  ["timer", "timer"],
  ["scheduler", "timer"],
  ["debounce", "timer"],
  ["throttle", "timer"],
  ["retry", "retry"],
  ["backoff", "retry"],
  ["reconnect", "retry"],
  ["facade", "facade"],
  ["factory", "factory"],
  ["adapter", "adapter"],
  ["proxy", "proxy"],
  ["middleware", "middleware"],
  ["interceptor", "middleware"],
  ["interception", "middleware"],
]);

/** What a function that answers yes or no, reacts, or announces starts with. */
const VERBS: ReadonlyArray<readonly [RegExp, Pattern]> = [
  [/^(is|has|can|should|contains)[A-Z_]/, "guard"],
  [/^(handle|on)[A-Z_]/, "subscriber"],
  [/^(publish|emit|raise|notify|broadcast)([A-Z_]|$)/, "publisher"],
];

const CALLED = new Set(["function", "method", "getter"]);
const DECLARED = new Set(["class", "interface", "type"]);

/** The words of an identifier, without a version at its end: `OrderFacadeV2` → `order`, `facade`. */
function wordsOf(name: string): string[] {
  const words = name.replace(/_?[vV]?\d+$/, "").match(/[A-Z]+(?![a-z])|[A-Z]?[a-z]+|\d+/g) ?? [];
  return words.map((w) => w.toLowerCase());
}

/** The pattern a class's name says it is: its last word that names one, so not what it is made of. */
export function classPattern(name: string): Pattern | undefined {
  const word = wordsOf(name)
    .reverse()
    .find((w) => WORDS.has(w));
  return word === undefined ? undefined : WORDS.get(word);
}

/**
 * The pattern a declaration says it plays, or `undefined` when it says none. Names are trusted:
 * how a function's begins (`isValid`, `handleSave`, `publishEvent`), then what any ends on
 * (`orderQueue`, `readCache`); then a value that holds a collection is a store.
 */
export function patternOf(code: NamedCode): Pattern | undefined {
  if (DECLARED.has(code.symbolKind)) return classPattern(code.symbol);
  if (CALLED.has(code.symbolKind))
    for (const [starts, pattern] of VERBS) if (starts.test(code.symbol)) return pattern;
  const last = wordsOf(code.symbol).pop();
  return (
    (last === undefined ? undefined : WORDS.get(last)) ?? (code.collection ? "store" : undefined)
  );
}
