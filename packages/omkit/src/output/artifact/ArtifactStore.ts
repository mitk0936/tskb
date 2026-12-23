import path from "node:path";
import { mimeOf } from "../../foundation/mime.ts";

/** One curated artifact — a file the om chose to label. */
export interface ArtifactRecord {
  readonly name: string;
  /** Absolute path to the file. */
  readonly file: string;
  readonly description?: string;
  readonly mime: string;
  /** The node that registered it. */
  readonly nodeId: string;
}

/**
 * The run's curated artifacts — the files an om labelled via `ctx.artifact`, in
 * registration order. Holds no I/O: the om already wrote the file, this records what it
 * means. Unregistered files stay in the run folder and stay listed by anything
 * enumerating it; curation raises signal, it does not gate access.
 */
export class ArtifactStore {
  private readonly records: ArtifactRecord[] = [];

  register(
    name: string,
    file: string,
    nodeId: string,
    opts: { description?: string; mime?: string } = {}
  ): ArtifactRecord {
    // `file` is documented absolute; a caller that passes a relative path still gets
    // one back — resolved against process.cwd(), same base `path.resolve` uses by
    // default — so every consumer (the return value, the timeline message, the
    // on-disk rollups) carries a path that means the same thing without them.
    const resolved = path.resolve(file);
    const record: ArtifactRecord = {
      name,
      file: resolved,
      nodeId,
      mime: opts.mime ?? mimeOf(resolved),
      ...(opts.description === undefined ? {} : { description: opts.description }),
    };
    this.records.push(record);
    return record;
  }

  all(): readonly ArtifactRecord[] {
    return this.records;
  }
}
