import { memo, useRef, type ReactElement } from "react";
import { Box, Text, useBoxMetrics, useStdout, type DOMElement } from "ink";

/** One line of scrollback, with an optional accent. */
export interface ScrollLine {
  readonly text: string;
  readonly color?: string;
  readonly dim?: boolean;
  readonly bold?: boolean;
  /**
   * Draw the line as a rule across the terminal, `text` set into it and `right` (if any) at its
   * end — `── tskb:build ──────── 14:21:17`. What opens each run, so runs read as sections.
   */
  readonly rule?: { readonly right?: string };
  /**
   * The log entry the line came from, by `sequence`, and the run (counted per session, as
   * sequences restart with each run) — so a rewrite after a late `ctx.secret` can replace it.
   */
  readonly sequence?: number;
  readonly run?: number;
}

/** Lines the session keeps; older ones drop off the top. Every run's full log is on disk. */
export const SCROLLBACK_MAX = 5000;

/** Append `more` to `lines`, dropping the oldest past {@link SCROLLBACK_MAX}. */
export function appendLines(
  lines: readonly ScrollLine[],
  more: readonly ScrollLine[]
): readonly ScrollLine[] {
  const next = [...lines, ...more];
  return next.length > SCROLLBACK_MAX ? next.slice(next.length - SCROLLBACK_MAX) : next;
}

/** Widest a rule runs, so it stays a separator on a very wide terminal rather than a horizon. */
const RULE_MAX = 100;

function Rule({ line, columns }: { line: ScrollLine; columns: number }): ReactElement {
  const right = line.rule?.right ? ` ${line.rule.right}` : "";
  const width = Math.min(columns, RULE_MAX);
  const fill = Math.max(3, width - 3 - line.text.length - 1 - right.length);
  return (
    <Text wrap="truncate-end">
      <Text dimColor>{"── "}</Text>
      <Text bold={line.bold} color={line.color}>
        {line.text}
      </Text>
      <Text dimColor>{` ${"─".repeat(fill)}${right}`}</Text>
    </Text>
  );
}

/**
 * Everything the session has said — run headers, outcomes, verdicts and their recap — in the
 * space the screen has left above the live panel and the dock. It is bottom-anchored: the newest
 * line sits just above the panel, older ones scroll off the top. `offset` lines back from the
 * end is where the view stops (PgUp/PgDn), 0 being the tail.
 *
 * Each line is one row (long ones are cut, not wrapped), so the window is a plain slice of the
 * lines and costs the same to draw however long the session has run.
 */
export const Scrollback = memo(function Scrollback({
  lines,
  offset = 0,
}: {
  lines: readonly ScrollLine[];
  offset?: number;
}): ReactElement {
  const { stdout } = useStdout();
  const columns = stdout?.columns || 80;
  const ref = useRef<DOMElement>(null);
  const { height } = useBoxMetrics(ref);
  const end = Math.max(0, lines.length - offset);
  const visible = lines.slice(Math.max(0, end - height), end);
  return (
    <Box
      ref={ref}
      flexDirection="column"
      justifyContent="flex-end"
      flexGrow={1}
      flexShrink={1}
      flexBasis={0}
      overflow="hidden"
    >
      {visible.map((l, i) =>
        l.rule ? (
          <Rule key={end - visible.length + i} line={l} columns={columns} />
        ) : (
          <Text
            key={end - visible.length + i}
            wrap="truncate-end"
            color={l.color}
            dimColor={l.dim}
            bold={l.bold}
          >
            {l.text}
          </Text>
        )
      )}
    </Box>
  );
});
