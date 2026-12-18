import type { LogEntry, LogEvent, LogLink } from "../../foundation/LogEntry.ts";
import type { EventView, LinkView } from "./views.ts";

/** What {@link nodeRecords} needs of a node: who it is, and when each of its children started. */
export interface RecordedNode {
  readonly id: string;
  readonly childStarts: readonly number[];
}

/** A node's own side of the log: what it did to other nodes, and what it emitted. */
export interface NodeRecord {
  readonly links: readonly LinkView[];
  readonly events: readonly EventView[];
}

/**
 * Reads, off the run's log, what each node did besides launching children: the links it made
 * (a ref call, a wait on an event, a cancel) and the events it emitted, in the order they
 * started. The log records a link on the node it targets; here it is turned round, onto the
 * node that made it, so the tree reads as what each node did.
 *
 * The same thing repeated from the same line folds into one entry with a `count`, so a polling
 * loop stays one line of the record. A child starting in between keeps the two sides apart:
 * what came before a launch is never folded into what came after it.
 */
export function nodeRecords(
  entries: readonly LogEntry[],
  nodes: readonly RecordedNode[]
): Map<string, NodeRecord> {
  const links = new Map<string, LinkView[]>();
  const events = new Map<string, EventView[]>();
  const put = <T>(into: Map<string, T[]>, id: string, item: T): void => {
    const list = into.get(id);
    if (list) list.push(item);
    else into.set(id, [item]);
  };
  for (const e of entries) {
    if (e.link) put(links, e.link.from, linkView(e, e.link));
    else if (e.event) put(events, e.nodeId, eventView(e, e.event));
  }
  const out = new Map<string, NodeRecord>();
  for (const { id, childStarts } of nodes) {
    out.set(id, {
      links: fold(
        links.get(id) ?? [],
        childStarts,
        (l) => [l.op, l.node, l.key, l.site, l.outcome].join("\0"),
        (a, b) => ({ ...a, duration: a.duration + b.duration })
      ),
      events: fold(
        events.get(id) ?? [],
        childStarts,
        (e) => [e.key, e.site].join("\0"),
        (a) => a
      ),
    });
  }
  return out;
}

function linkView(e: LogEntry, { op, key, site, ms = 0, outcome }: LogLink): LinkView {
  return {
    op,
    node: e.path,
    ...(key === undefined ? {} : { key }),
    ...(site === undefined ? {} : { site }),
    startedAt: e.ts - ms,
    endedAt: e.ts,
    duration: ms,
    ...(outcome === undefined ? {} : { outcome }),
    sequence: e.sequence,
  };
}

function eventView(e: LogEntry, { key, site }: LogEvent): EventView {
  return {
    key,
    ...(site === undefined ? {} : { site }),
    startedAt: e.ts,
    endedAt: e.ts,
    sequence: e.sequence,
  };
}

/** In start order, with each run of alike entries no child started within folded into its first. */
function fold<T extends { startedAt: number; endedAt: number; sequence: number; count?: number }>(
  list: readonly T[],
  childStarts: readonly number[],
  alike: (item: T) => string,
  merge: (into: T, item: T) => T
): T[] {
  const starts = [...childStarts].sort((a, b) => a - b);
  const out: T[] = [];
  let next = 0; // the first child start not yet passed
  for (const item of [...list].sort(
    (a, b) => a.startedAt - b.startedAt || a.sequence - b.sequence
  )) {
    const before = next;
    while (next < starts.length && starts[next]! <= item.startedAt) next++;
    const last = out[out.length - 1];
    if (last && next === before && alike(last) === alike(item)) {
      out[out.length - 1] = {
        ...merge(last, item),
        endedAt: Math.max(last.endedAt, item.endedAt),
        count: (last.count ?? 1) + 1,
      };
    } else out.push(item);
  }
  return out;
}
