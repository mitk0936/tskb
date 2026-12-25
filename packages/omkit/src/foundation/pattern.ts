/**
 * The classic patterns a landmark can be drawn as, each with a shape of its own on the report's
 * map (`shapes.js`), and `plain`: no pattern, for a name that would suggest a wrong one.
 */
export const PATTERNS = [
  "store",
  "database",
  "cache",
  "queue",
  "publisher",
  "subscriber",
  "router",
  "guard",
  "filter",
  "mutex",
  "barrier",
  "timer",
  "retry",
  "facade",
  "factory",
  "adapter",
  "proxy",
  "middleware",
  "plain",
] as const;

/** One of {@link PATTERNS}. */
export type Pattern = (typeof PATTERNS)[number];
