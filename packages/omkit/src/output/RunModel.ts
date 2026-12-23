import type { LogEntry } from "../foundation/LogEntry.ts";
import { format, type Rendered } from "./milestones.ts";

export type RunNodeStatus = "running" | "ok" | "failed" | "cancelled";

/** One node of the live tree: where it is, how it's doing, and the tags it has picked up. */
export interface RunNode {
  /** The node's execution path, e.g. `main/dev`. */
  readonly path: string;
  readonly status: RunNodeStatus;
  readonly tags: readonly string[];
  /** Epoch millis of the node's first entry. */
  readonly startedAt: number;
  /** Epoch millis it settled; absent while it runs. */
  readonly endedAt?: number;
  /** First line of the node's latest output (console or proc), for a live "what is it doing" row. */
  readonly last?: string;
}

/** A compact roll-up of the live tree, for a one-line status strip. */
export interface RunSummary {
  /** Paths of nodes still running, most-recently-active first. */
  readonly running: readonly string[];
  readonly ok: number;
  readonly failed: number;
  readonly cancelled: number;
}

/** One line a node said, with the node that said it. */
export interface RunLine {
  readonly node: RunNode;
  readonly text: string;
}

/** How many of a run's last lines to keep, for an account of how it ended. */
export const RECENT_LINES = 6;

/** How many milestone lines to keep. Older lines fall off the top so a long run can't grow without bound. */
export const MILESTONE_CAP = 500;

interface MutableNode {
  path: string;
  status: RunNodeStatus;
  tags: string[];
  order: number;
  startedAt: number;
  endedAt?: number;
  last?: string;
  /** The sequence `last` came from — so a rewrite of that entry can replace it. */
  lastSeq?: number;
}

/** A line the model keeps, with the sequence of the entry it came from. */
interface Kept {
  seq: number | undefined;
  text: string;
}

/**
 * Folds a run's {@link LogEntry} stream into live, bounded state: a per-node status map (the tree)
 * and a capped tail of milestone lines. One reducer shared by every frontend — the bare
 * `LiveRenderer` and the interactive app both drive it — so "how a run looks" has one definition.
 */
export class RunModel {
  private readonly _nodes = new Map<string, MutableNode>();
  private readonly _milestones: Kept[] = [];
  private seq = 0;
  private readonly _recent: (Kept & { node: MutableNode })[] = [];
  private _firstError?: Kept & { node: MutableNode };

  /** Apply one entry: update node/tag state, append its milestone line (if any), and return it. */
  apply(entry: LogEntry): Rendered | null {
    const node = this.touch(entry);
    if (entry.level === "tag" && entry.source === "tag") {
      node.tags.push(entry.message);
      return null; // tags decorate a node's lines; they aren't a line of their own
    }
    this.transition(node, entry);
    const seq = entry.sequence;
    if (isActivity(entry)) {
      const line = latestLine(entry);
      if (line) {
        node.last = line;
        node.lastSeq = seq;
        this._recent.push({ node, text: line, seq });
        if (this._recent.length > RECENT_LINES) this._recent.shift();
        if (entry.level === "error" && entry.source === "error") {
          this._firstError ??= { node, text: line, seq };
        }
      }
    }
    const rendered = format(entry, node.tags);
    if (rendered) this.push({ seq, text: rendered.text });
    return rendered;
  }

  /**
   * An entry already applied, again, as rewritten after a late `ctx.secret`: every line kept
   * from it — the node's latest line, a recent line, the first error, a milestone — is
   * replaced. Node status and order stay as they are; only text changes.
   */
  rewrite(entry: LogEntry): void {
    const seq = entry.sequence;
    if (seq === undefined) return;
    const node = this._nodes.get(entry.nodeId);
    const line = latestLine(entry);
    if (node?.lastSeq === seq) node.last = line;
    replaceKept(this._recent, seq, line);
    replaceKept(this._firstError ? [this._firstError] : [], seq, line);
    const rendered = format(entry, node?.tags ?? []);
    if (rendered) replaceKept(this._milestones, seq, rendered.text);
  }

  /** The live tree: every node touched so far, with its current status and tags. */
  nodes(): readonly RunNode[] {
    return [...this._nodes.values()].map(view);
  }

  /** One node of the live tree by id, as it stands now — for a caller rendering one entry. */
  node(nodeId: string): RunNode | undefined {
    const n = this._nodes.get(nodeId);
    return n && view(n);
  }

  /** The last lines any node said, oldest first — what a finished run ended on. */
  recent(): readonly RunLine[] {
    return this._recent.map((l) => ({ node: view(l.node), text: l.text }));
  }

  /** The first error of the run: the cause, where later ones are usually its fallout. */
  firstError(): RunLine | undefined {
    return this._firstError && { node: view(this._firstError.node), text: this._firstError.text };
  }

  /** The capped tail of milestone lines, oldest first. */
  milestones(): readonly string[] {
    return this._milestones.map((m) => m.text);
  }

  /** A compact roll-up for a status strip: who's still running, and how many finished each way. */
  summary(): RunSummary {
    let ok = 0;
    let failed = 0;
    let cancelled = 0;
    const running: MutableNode[] = [];
    for (const n of this._nodes.values()) {
      if (n.status === "ok") ok++;
      else if (n.status === "failed") failed++;
      else if (n.status === "cancelled") cancelled++;
      else running.push(n);
    }
    running.sort((a, b) => b.order - a.order); // most-recently-active first
    return { running: running.map((n) => n.path), ok, failed, cancelled };
  }

  private touch(entry: LogEntry): MutableNode {
    const existing = this._nodes.get(entry.nodeId);
    if (existing) {
      existing.order = this.seq++; // most-recent activity wins the ordering
      return existing;
    }
    const node: MutableNode = {
      path: entry.path,
      status: "running",
      tags: [],
      order: this.seq++,
      startedAt: entry.ts,
    };
    this._nodes.set(entry.nodeId, node);
    return node;
  }

  private transition(node: MutableNode, entry: LogEntry): void {
    if (entry.level === "event" && entry.source === "lifecycle") {
      // A node reports `done · <status>` when it settles; "launched" leaves it running.
      if (entry.message.startsWith("done · ")) {
        node.status = statusOf(entry.message.slice("done · ".length));
        node.endedAt = entry.ts;
      }
    } else if (entry.level === "event" && entry.source === "cancel") {
      node.status = "cancelled";
      node.endedAt ??= entry.ts;
    }
  }

  private push(kept: Kept): void {
    this._milestones.push(kept);
    if (this._milestones.length > MILESTONE_CAP) this._milestones.shift();
  }
}

/**
 * What a node is doing, for its "latest line": its output and its own events (a watcher's
 * `update · …`), not its lifecycle or a cancellation, which its status already says.
 */
function isActivity(e: LogEntry): boolean {
  if (e.level === "info" || e.level === "error") return true;
  return e.level === "event" && e.source !== "lifecycle" && e.source !== "cancel";
}

function replaceKept(kept: readonly Kept[], seq: number, text: string): void {
  for (const k of kept) if (k.seq === seq) k.text = text;
}

/** The first line of an entry, trimmed — what a node "says" in the live tree. */
const latestLine = (e: LogEntry): string => e.message.split("\n", 1)[0]!.trim();

function view(n: MutableNode): RunNode {
  return {
    path: n.path,
    status: n.status,
    tags: [...n.tags],
    startedAt: n.startedAt,
    ...(n.endedAt === undefined ? {} : { endedAt: n.endedAt }),
    ...(n.last === undefined ? {} : { last: n.last }),
  };
}

function statusOf(s: string): RunNodeStatus {
  return s === "ok" ? "ok" : s === "cancelled" ? "cancelled" : "failed";
}
