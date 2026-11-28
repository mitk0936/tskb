import { useEffect, useRef, useState, type ReactElement, type ReactNode } from "react";
import { Box, Text, useInput } from "ink";
import { fuzzyFilter } from "../fuzzy.ts";
import { DockHint, DockTitle, InputBox } from "./InputBox.tsx";

/** Default rows the list keeps. */
const DEFAULT_ROWS = 10;

export interface SearchableListProps<T> {
  items: T[];
  /** Stable React key per item. */
  getKey: (item: T) => string;
  /** Text the type-to-filter search matches against, fuzzily (see {@link fuzzyFilter}). */
  getSearchText: (item: T) => string;
  /** Draw one row; `selected` is the highlighted item. */
  renderRow: (item: T, selected: boolean) => ReactNode;
  onSelect: (item: T) => void;
  /** Where the highlight starts (e.g. a prompt's default). Default 0. */
  initialIndex?: number;
  /**
   * Rows the list takes, always — padded when fewer items match, so filtering never changes
   * the height of the dock. Default {@link DEFAULT_ROWS}.
   */
  rows?: number;
  /** The line above the search field: what the list is for. */
  title?: ReactNode;
  /** Dim text in the empty search field. */
  placeholder?: string;
  /** The key line under the list. */
  hint?: string;
  /** Told the highlighted item (`undefined` when nothing matches) whenever it changes. */
  onHighlight?: (item: T | undefined) => void;
  /** Told of every key the list acts on — a caller can drop something it was holding on screen. */
  onActivity?: () => void;
}

/**
 * The dock's searchable list: a title, a search field, and a fixed-height window of matches
 * under it that scrolls with the highlight. Typing filters fuzzily and puts the best match first;
 * ↑↓ move, Enter picks, Esc clears the search. The field's right end says where you are
 * (`3/12`), so the list needs no `+N more` rows that come and go — its height is fixed.
 */
export function SearchableList<T>({
  items,
  getKey,
  getSearchText,
  renderRow,
  onSelect,
  initialIndex = 0,
  rows = DEFAULT_ROWS,
  title,
  placeholder,
  hint,
  onHighlight,
  onActivity,
}: SearchableListProps<T>): ReactElement {
  // Refs hold the authoritative query/index: Ink can deliver several key events before React
  // re-renders, so the Enter handler must read refs, not a possibly-stale render closure. State
  // mirrors the refs only to drive the display.
  const queryRef = useRef("");
  const indexRef = useRef(initialIndex);
  const [query, setQuery] = useState("");
  const [index, setIndex] = useState(initialIndex);

  const match = (q: string): T[] => fuzzyFilter(items, q, getSearchText);
  const clampIndex = (i: number, len: number): number => Math.min(i, Math.max(0, len - 1));

  const setSearch = (q: string): void => {
    queryRef.current = q;
    indexRef.current = 0;
    setQuery(q);
    setIndex(0);
  };

  useInput((input, key) => {
    if (key.upArrow) {
      indexRef.current = Math.max(0, indexRef.current - 1);
      setIndex(indexRef.current);
    } else if (key.downArrow) {
      const len = match(queryRef.current).length;
      indexRef.current = Math.min(len - 1, clampIndex(indexRef.current, len) + 1);
      setIndex(indexRef.current);
    } else if (key.return) {
      const list = match(queryRef.current);
      const picked = list[clampIndex(indexRef.current, list.length)];
      if (picked) onSelect(picked);
      return;
    } else if (key.escape) {
      setSearch("");
    } else if (key.backspace || key.delete) {
      setSearch(queryRef.current.slice(0, -1));
    } else if (input && !key.ctrl && !key.meta) {
      setSearch(queryRef.current + input);
    } else {
      return;
    }
    onActivity?.();
  });

  const filtered = match(query);
  const selected = clampIndex(index, filtered.length);
  const highlighted = filtered[selected];
  const highlightedKey = highlighted === undefined ? undefined : getKey(highlighted);

  useEffect(() => {
    onHighlight?.(highlighted);
    // the key identifies the item; the callback is the caller's and changes every render
  }, [highlightedKey]);

  const height = Math.max(1, rows);
  // Slide the viewport so the selected row stays visible, without overscrolling the end.
  let start = selected >= height ? selected - height + 1 : 0;
  start = Math.min(start, Math.max(0, filtered.length - height));
  const visible = filtered.slice(start, start + height);
  const where = filtered.length === 0 ? `0/${items.length}` : `${selected + 1}/${filtered.length}`;

  return (
    <Box flexDirection="column">
      {title ? <DockTitle>{title}</DockTitle> : null}
      <InputBox value={query} placeholder={placeholder} right={where} />
      <Box flexDirection="column" height={height} overflow="hidden">
        {filtered.length === 0 ? <Text dimColor>{"  no matches"}</Text> : null}
        {visible.map((it, vi) => (
          <Box key={getKey(it)}>{renderRow(it, start + vi === selected)}</Box>
        ))}
      </Box>
      {hint ? <DockHint>{hint}</DockHint> : null}
    </Box>
  );
}
