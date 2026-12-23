import { useRef, useState, type ReactElement } from "react";
import { Box, Text, useInput } from "ink";
import { SearchableList } from "./SearchableList.tsx";
import { DockHint, DockTitle, InputBox } from "./InputBox.tsx";
import type { PromptRequest } from "../../../client/types.ts";

/** Rows a choice prompt keeps for its options, however many there are or match. */
export const PROMPT_ROWS = 8;

/** A choice prompt in the dock: the question, a filter field, the matching options under it. */
function ChoicePrompt({
  request,
  onAnswer,
  hint,
}: {
  request: PromptRequest;
  onAnswer: (value: string) => void;
  hint: string;
}): ReactElement {
  const { spec } = request;
  const choices = spec.choices ?? [];
  const defaultIndex = Math.max(
    0,
    choices.findIndex((c) => c.value === spec.default)
  );

  return (
    <SearchableList
      items={choices}
      getKey={(c) => c.value}
      getSearchText={(c) => c.label}
      initialIndex={defaultIndex}
      rows={Math.min(PROMPT_ROWS, Math.max(1, choices.length))}
      onSelect={(c) => onAnswer(c.value)}
      title={<Question message={spec.message} />}
      placeholder="type to filter"
      hint={hint}
      renderRow={(c, selected) => (
        <Text wrap="truncate-end" color={selected ? "cyan" : undefined}>
          {selected ? "❯ " : "  "}
          {c.label}
          {c.value === spec.default ? <Text dimColor> (default)</Text> : null}
        </Text>
      )}
    />
  );
}

/** A free-text prompt in the dock: the question, the field, and the default if there is one. */
function InputPrompt({
  request,
  onAnswer,
  hint,
}: {
  request: PromptRequest;
  onAnswer: (value: string) => void;
  hint: string;
}): ReactElement {
  const { spec } = request;
  // Ref holds the authoritative text: Ink can deliver several key events before React re-renders,
  // so the Enter handler must read a ref, not a possibly-stale render closure.
  const textRef = useRef("");
  const [text, setText] = useState("");

  useInput((input, key) => {
    if (key.return) {
      onAnswer(textRef.current === "" ? spec.default : textRef.current);
    } else if (key.backspace || key.delete) {
      textRef.current = textRef.current.slice(0, -1);
      setText(textRef.current);
    } else if (key.escape) {
      textRef.current = "";
      setText("");
    } else if (input && !key.ctrl && !key.meta) {
      textRef.current += input;
      setText(textRef.current);
    }
  });

  return (
    <Box flexDirection="column">
      <DockTitle>
        <Question message={spec.message} />
      </DockTitle>
      <InputBox
        value={spec.secret ? "•".repeat([...text].length) : text}
        placeholder={
          spec.default
            ? spec.secret
              ? "enter for the default"
              : `default: ${spec.default}`
            : undefined
        }
      />
      <DockHint>{hint}</DockHint>
    </Box>
  );
}

function Question({ message }: { message: string }): ReactElement {
  return (
    <Text>
      <Text color="cyan" bold>
        {"? "}
      </Text>
      <Text bold>{message}</Text>
    </Text>
  );
}

/**
 * Answer one pending prompt in the dock — free-text input, or searchable choices. The question
 * sits where the picker's search does between runs, so a run asking something reads like the
 * shell asking it.
 */
export function PromptView({
  request,
  onAnswer,
  hint = "enter answer",
}: {
  request: PromptRequest;
  onAnswer: (value: string) => void;
  hint?: string;
}): ReactElement {
  return request.spec.kind === "choice" ? (
    <ChoicePrompt request={request} onAnswer={onAnswer} hint={hint} />
  ) : (
    <InputPrompt request={request} onAnswer={onAnswer} hint={hint} />
  );
}
