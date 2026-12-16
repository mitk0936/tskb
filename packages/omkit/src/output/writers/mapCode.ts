import { canonicalPath } from "../../foundation/canonicalPath.ts";
import { omHash } from "../../foundation/ids.ts";
import type { MapNodeSpec, NodeCode, StepEnd } from "../../foundation/evidence.ts";
import { refTarget, sourceCache, type Sources } from "./refSource.ts";
import type { RunView } from "./views.ts";

/**
 * A resolved code node's id: its qualified symbol (`Repo.insert`) and a hash of that and its
 * declaring file — stable across runs of one checkout, and apart for namesakes in different
 * files. The file is hashed by its {@link canonicalPath}, as run folders are, so two spellings
 * of one path (`d:\` and `D:\`) give one id.
 */
export function codeId(code: NodeCode): string {
  const q = code.container ? `${code.container}.${code.symbol}` : code.symbol;
  return `${q}-${omHash(q, canonicalPath(code.file))}`;
}

/** What the run prints when finding the map's code fails — for the whole map or one `node`. */
export function mapCodeFailure(e: unknown, node?: string): string {
  const reason = e instanceof Error ? e.message : String(e);
  return `omkit: map code not resolved — ${node === undefined ? "" : `${node}: `}${reason}`;
}

/**
 * The run with its map's code found: each `Code<T>` landmark's declaration, read from the type
 * argument at its call site. A landmark that resolved is re-keyed to {@link codeId}, in the map
 * and in every trajectory step, so the same code declared by two trajectory files is one node:
 * its placements and sites are unioned, its first label kept, and a differing label reported
 * through `warn`. A landmark's `desc` defaults to the declaration's JSDoc summary.
 *
 * Each file is parsed once per call. A landmark whose lookup throws stays as the run recorded
 * it, and `warn` gets {@link mapCodeFailure}; the others are still resolved. A run without a map
 * is returned as is, and never loads the parser.
 */
export async function withMapCode(run: RunView, warn: (message: string) => void): Promise<RunView> {
  if (!run.map) return run;
  const src = sourceCache((await import("typescript")).default);
  const rekey = new Map<string, string>();
  const merged = new Map<string, MapNodeSpec>();
  for (const n of run.map.nodes) {
    let resolved = n;
    try {
      resolved = withCode(src, n);
    } catch (e) {
      warn(mapCodeFailure(e, n.id));
    }
    const id = resolved.code ? codeId(resolved.code) : n.id;
    if (id !== n.id) rekey.set(n.id, id);
    const prior = merged.get(id);
    if (prior && prior.label !== resolved.label) {
      warn(
        `omkit: map landmark ${id} is labelled '${prior.label}' and '${resolved.label}'; ` +
          `using '${prior.label}'`
      );
    }
    merged.set(id, prior ? merge(prior, resolved) : { ...resolved, id });
  }
  const end = (e: StepEnd): StepEnd => {
    const id = rekey.get(e.id) ?? e.id;
    return { ...e, id, label: merged.get(id)?.label ?? e.label };
  };
  return {
    ...run,
    map: { ...run.map, nodes: [...merged.values()] },
    trajectories: run.trajectories.map((t) => ({
      ...t,
      paths: t.paths.map((p) => ({
        ...p,
        steps: p.steps.map((s) => ({ ...s, from: end(s.from), to: end(s.to) })),
      })),
    })),
  };
}

/** `n` with its `code`, read from the type argument of its `Code<T>(…)` call; concepts as they are. */
function withCode(src: Sources, n: MapNodeSpec): MapNodeSpec {
  if (n.kind !== "code" || n.definedAt === undefined) return n;
  const code: NodeCode | undefined = refTarget(src, n.definedAt);
  if (!code) return n;
  const desc = n.desc ?? code.doc;
  return { ...n, code, ...(desc === undefined ? {} : { desc }) };
}

/** Two landmarks on one id: `a` as it was, with both landmarks' sites and placements. */
function merge(a: MapNodeSpec, b: MapNodeSpec): MapNodeSpec {
  const union = (x: readonly string[], y: readonly string[]) => [...new Set([...x, ...y])];
  return {
    ...a,
    ...(a.desc === undefined && b.desc !== undefined ? { desc: b.desc } : {}),
    sites: union(a.sites, b.sites),
    placements: union(a.placements, b.placements),
  };
}
