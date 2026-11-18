import type { ReactElement, ReactNode } from "react";
import { Box, Text } from "ink";

/**
 * The input line at the foot of the screen: a bordered field with what has been typed and a
 * block cursor, or a dim placeholder while it is empty. `right` is set at its far end — a match
 * count, say. `idle` dims the whole box, for when there is nothing to type (a run that isn't
 * asking anything). One row of text, always: the box never changes height as you type.
 */
export function InputBox({
  value,
  placeholder,
  right,
  idle,
}: {
  value: string;
  placeholder?: string;
  right?: string;
  idle?: boolean;
}): ReactElement {
  return (
    <Box borderStyle="round" borderColor={idle ? "gray" : "cyan"} paddingX={1} width="100%">
      <Box flexGrow={1} flexShrink={1} overflow="hidden">
        <Text wrap="truncate-start">
          <Text color={idle ? "gray" : "cyan"}>{"› "}</Text>
          {value}
          {idle ? null : <Text inverse> </Text>}
          {value || !placeholder ? null : <Text dimColor>{placeholder}</Text>}
        </Text>
      </Box>
      {right ? (
        <Box flexShrink={0} marginLeft={1}>
          <Text dimColor>{right}</Text>
        </Box>
      ) : null}
    </Box>
  );
}

/** The line above the input: what the field is for — the picker's job, or a prompt's question. */
export function DockTitle({ children }: { children: ReactNode }): ReactElement {
  return <Text wrap="truncate-end">{children}</Text>;
}

/** The key line under the dock. */
export function DockHint({ children }: { children: string }): ReactElement {
  return (
    <Text dimColor wrap="truncate-end">
      {children}
    </Text>
  );
}
