import { useEffect, useRef, useState, type ReactElement } from "react";
import { Box, Text, useStdout, type DOMElement } from "ink";
import { Spinner } from "../Spinner.tsx";
import { useHighWater } from "../highWater.ts";
import type { RunNode, RunSummary } from "../../../output/RunModel.ts";

/** Where a run is: its body still going, its body returned with daemons left up, or tearing down. */
export type RunPhase = "running" | "up" | "stopping";

/** Rows of the live tree before the rest collapse into `+N running` — so the box never jumps. */
export const MAX_TREE_ROWS = 6;

/** `850ms`, `8.3s`, `3m12s`, `1h04m`. */
export function formatDuration(ms: number): string {
  if (!Number.isFinite(ms) || ms < 0) return "";
  if (ms < 1000) return `${Math.round(ms)}ms`;
  if (ms < 60_000) return `${(ms / 1000).toFixed(1)}s`;
  const s = Math.floor(ms / 1000);
  if (s < 3600) return `${Math.floor(s / 60)}m${String(s % 60).padStart(2, "0")}s`;
  return `${Math.floor(s / 3600)}h${String(Math.floor(s / 60) % 60).padStart(2, "0")}m`;
}

/** Longest node name the tree shows before cutting out its middle. */
const NAME_MAX = 40;

/**
 * A node's name in the tree, with its tags — `vite [ready]`. The log stream carries only the
 * node's path segment, the action name made file-safe plus the node's id (`tailLog_bbe803dc`),
 * so the id is dropped and an over-long name (a `command`'s whole command line) keeps its two
 * ends — the tag beside it is usually what tells the rows apart.
 */
export function nodeLabel(node: Pick<RunNode, "path" | "tags">): string {
  const segment = node.path.slice(node.path.lastIndexOf("/") + 1).replace(/_[0-9a-f]{8}$/, "");
  const name =
    segment.length > NAME_MAX
      ? `${segment.slice(0, NAME_MAX / 2 - 1)}…${segment.slice(-(NAME_MAX / 2))}`
      : segment;
  return node.tags.length ? `${name} [${node.tags.join(", ")}]` : name;
}

/**
 * The time since `since`. Read at render, so every redraw shows it current; the tick only forces
 * one when nothing else does (an idle stack that is up). Unref'd, like {@link Spinner}'s
 * interval, so it never holds the process open.
 */
function Elapsed({ since }: { since: number }): ReactElement {
  const [, setTick] = useState(0);
  useEffect(() => {
    const id = setInterval(() => setTick((t) => t + 1), 1000);
    id.unref?.();
    return () => clearInterval(id);
  }, []);
  return <>{formatDuration(Date.now() - since)}</>;
}

/** The finished tally, a part per outcome that happened: `✓ 3 ok`, `✗ 1 failed`, `⊘ 1 cancelled`. */
export function tallyParts(s: RunSummary): string[] {
  return [
    s.ok ? `✓ ${s.ok} ok` : "",
    s.failed ? `✗ ${s.failed} failed` : "",
    s.cancelled ? `⊘ ${s.cancelled} cancelled` : "",
  ].filter(Boolean);
}

/**
 * The running nodes under the root, most recently active first — the order {@link RunSummary}
 * keeps — so whatever is talking right now stays on screen when the rest collapse.
 */
function liveNodes(nodes: readonly RunNode[], summary: RunSummary | undefined): RunNode[] {
  const byPath = new Map(nodes.map((n) => [n.path, n]));
  const order = summary?.running ?? nodes.filter((n) => n.status === "running").map((n) => n.path);
  return order
    .map((p) => byPath.get(p))
    .filter((n): n is RunNode => n !== undefined && n.path.includes("/"));
}

function Header({
  name,
  phase,
  startedAt,
  upAt,
}: {
  name: string;
  phase: RunPhase;
  startedAt: number;
  upAt?: number;
}): ReactElement {
  return (
    <Text>
      <Text bold>{name}</Text>
      <Text dimColor>{" · "}</Text>
      {phase === "stopping" ? (
        <Text color="yellow">stopping…</Text>
      ) : phase === "up" ? (
        <Text color="green">
          ● up <Elapsed since={upAt ?? startedAt} />
        </Text>
      ) : (
        <Text color="cyan">
          running <Elapsed since={startedAt} />
        </Text>
      )}
    </Text>
  );
}

/**
 * The live run panel, above the dock while a run streams (its milestones go to the scrollback
 * above it): a header with the phase and elapsed time, the running nodes with their latest line,
 * and the finished tally. A prompt the run raises goes to the dock, under this panel, so the
 * nodes stay in view while you answer.
 *
 * The panel only grows during a run: it keeps the tallest it has been, so nodes finishing don't
 * make the screen above it jump.
 */
export function RunView({
  name,
  phase,
  startedAt,
  upAt,
  nodes,
  summary,
}: {
  name: string;
  phase: RunPhase;
  startedAt: number;
  /** When the run's body returned (the `up` event), for the "up for" clock. */
  upAt?: number;
  nodes: readonly RunNode[];
  summary?: RunSummary;
}): ReactElement {
  const { stdout } = useStdout();
  const width = Math.max(30, (stdout?.columns || 100) - 4);
  const live = liveNodes(nodes, summary);
  const shown = live.slice(0, MAX_TREE_ROWS);
  const root = nodes.find((n) => !n.path.includes("/"));
  const now = Date.now();
  const stopping = phase === "stopping";
  const tally = summary ? tallyParts(summary) : [];
  const ref = useRef<DOMElement>(null);
  const minHeight = useHighWater(ref);

  return (
    <Box
      ref={ref}
      flexDirection="column"
      flexShrink={0}
      minHeight={minHeight}
      borderStyle="round"
      borderColor={stopping ? "yellow" : phase === "up" ? "green" : "gray"}
      paddingX={1}
    >
      <Header name={name} phase={phase} startedAt={startedAt} upAt={upAt} />
      {shown.map((n) => (
        <Box key={n.path} flexDirection="column">
          <Text wrap="truncate-end">
            {stopping ? <Text color="yellow">◌ </Text> : <Text color="cyan">● </Text>}
            {nodeLabel(n)}
            <Text dimColor>{`  ${formatDuration(now - n.startedAt)}`}</Text>
          </Text>
          {n.last ? (
            <Text dimColor wrap="truncate-end">
              {`  └ ${n.last.slice(0, width)}`}
            </Text>
          ) : null}
        </Box>
      ))}
      {live.length > shown.length ? (
        <Text dimColor>{`  +${live.length - shown.length} more running`}</Text>
      ) : null}
      {live.length === 0 && !stopping ? (
        // nothing launched under the root (yet): what the om's own body last said, if anything
        root?.last ? (
          <Text dimColor wrap="truncate-end">{`└ ${root.last.slice(0, width)}`}</Text>
        ) : (
          <Spinner label={phase === "up" ? "idle" : "starting…"} />
        )
      ) : null}
      {tally.length ? <Text dimColor>{tally.join(" · ")}</Text> : null}
    </Box>
  );
}
