import type { DocPriority } from "../../runtime/jsx.js";

const PRIORITY_ORDER: Record<string, number> = { constraint: 0, essential: 1, supplementary: 2 };

/** Sorts docs and flows: constraints first, then essential, then supplementary. */
export function byPriority(a: { priority: DocPriority }, b: { priority: DocPriority }): number {
  return (PRIORITY_ORDER[a.priority] ?? 3) - (PRIORITY_ORDER[b.priority] ?? 3);
}
