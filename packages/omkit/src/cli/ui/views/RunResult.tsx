import type { ReactElement } from "react";
import { Box, Text } from "ink";
import { tallyParts } from "./RunView.tsx";
import type { RunSummary } from "../../../output/RunModel.ts";

/** One log line on the panel, with the node that said it. */
export interface ResultLine {
  readonly from: string;
  readonly text: string;
}

export type RunOutcome = "ok" | "stopped" | "failed";

/** A finished run, as the result panel tells it. */
export interface FinishedRun {
  readonly name: string;
  readonly outcome: RunOutcome;
  /** How long it took, formatted. */
  readonly took: string;
  /** The wall-clock time it ended, formatted. */
  readonly finishedAt: string;
  readonly summary: RunSummary;
  /** The first error of a failed run: the likely cause, however much output followed it. */
  readonly error?: ResultLine;
  /** The last lines the run logged, oldest first. */
  readonly recent: readonly ResultLine[];
}

const HEADLINE: Record<RunOutcome, { color: string; icon: string; word: string }> = {
  ok: { color: "green", icon: "✓", word: "completed" },
  stopped: { color: "yellow", icon: "⊘", word: "stopped" },
  failed: { color: "red", icon: "✗", word: "failed" },
};

const lineText = (l: ResultLine): string => `${l.from} · ${l.text}`;

/**
 * The end of a run, held on screen in place of the picker: the outcome, when it ended and how
 * long it took, the node tally, a failure's first error, and the last lines the run logged. The
 * paths stay in the verdict's recap just above it, in the scrollback.
 */
export function RunResult({ run }: { run: FinishedRun }): ReactElement {
  const { color, icon, word } = HEADLINE[run.outcome];
  const tally = tallyParts(run.summary);
  return (
    <Box flexDirection="column" borderStyle="round" borderColor={color} paddingX={1}>
      <Text>
        <Text bold color={color}>
          {`${icon} ${run.name} ${word}`}
        </Text>
        <Text dimColor>{` · ${run.took} · finished ${run.finishedAt}`}</Text>
      </Text>
      {tally.length ? <Text dimColor>{tally.join(" · ")}</Text> : null}
      {run.error ? <Text color="red">{`error  ${lineText(run.error)}`}</Text> : null}
      {run.recent.length ? (
        <Box flexDirection="column" marginTop={1}>
          <Text dimColor>Last logs</Text>
          {run.recent.map((l, i) => (
            <Text key={i} dimColor>{`  ${lineText(l)}`}</Text>
          ))}
        </Box>
      ) : null}
    </Box>
  );
}
