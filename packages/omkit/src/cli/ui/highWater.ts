import { useRef, type RefObject } from "react";
import { useBoxMetrics, type DOMElement } from "ink";

/**
 * The tallest the box behind `ref` has been, for its `minHeight` — so a panel whose content comes
 * and goes (running nodes, the highlighted om's details) grows when it must but never shrinks,
 * and what is laid out above it doesn't jump with every change.
 */
export function useHighWater(ref: RefObject<DOMElement | null>): number {
  const { height } = useBoxMetrics(ref);
  const max = useRef(0);
  max.current = Math.max(max.current, height);
  return max.current;
}
