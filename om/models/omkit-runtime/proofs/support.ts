/**
 * Shared plumbing for the proofs: where the subject project is, a client over it, and ways to
 * read a child run's record back.
 */
import fs from "node:fs";
import net from "node:net";
import path from "node:path";
import { createOmkitClient, type RunSession, type Verdict } from "omkit/client";
import type { LogEntry } from "omkit/internals";

const here = import.meta.dirname;
export const repoRoot = path.resolve(here, "../../../..");
export const subjects = path.join(here, "..", "subjects");
export const subjectTsconfig = path.join(subjects, "tsconfig.omkit.json");
export const subject = (name: string): string => path.join(subjects, `${name}.ts`);

/**
 * The subjects are their own omkit project: a client roots its runs at its tsconfig's folder
 * (OMKIT_ROOT), so every child run — bare, supervised, over MCP — lands in subjects/logs/.
 */
export const childLogs = path.join(subjects, "logs");

/** The client a frontend would build over the subject project. */
export const subjectClient = createOmkitClient({ tsconfig: subjectTsconfig });

/** The `omkit` bin, found the way npm finds it: the package's `bin` field. */
export function omkitBin(): string {
  const pkgDir = fs.realpathSync(path.join(repoRoot, "node_modules", "omkit"));
  const pkg = JSON.parse(fs.readFileSync(path.join(pkgDir, "package.json"), "utf8")) as {
    bin: Record<string, string>;
  };
  return path.join(pkgDir, pkg.bin.omkit!);
}

/** A port nothing is listening on right now. */
export function freePort(): Promise<number> {
  return new Promise((resolve, reject) => {
    const s = net.createServer();
    s.once("error", reject);
    s.listen(0, "127.0.0.1", () => {
      const { port } = s.address() as net.AddressInfo;
      s.close(() => resolve(port));
    });
  });
}

/** Whether a server can bind `port` on 127.0.0.1 right now — it is closed again at once. */
export function canListen(port: number): Promise<boolean> {
  return new Promise((resolve) => {
    const s = net.createServer();
    s.once("error", () => resolve(false));
    s.listen(port, "127.0.0.1", () => s.close(() => resolve(true)));
  });
}

/** A node of a child run's `result.json` tree — the fields read here. */
export interface ChildNode {
  name: string;
  path: string;
  status: string;
  logFile: string;
  children: ChildNode[];
}
export interface ChildResult {
  ok: boolean;
  root: ChildNode;
}

export const readResult = (folder: string): ChildResult =>
  JSON.parse(fs.readFileSync(path.join(folder, "result.json"), "utf8")) as ChildResult;

export const flatten = (n: ChildNode): ChildNode[] => [n, ...n.children.flatMap(flatten)];

export const readRaw = (folder: string): LogEntry[] =>
  fs
    .readFileSync(path.join(folder, "raw.jsonl"), "utf8")
    .split("\n")
    .filter(Boolean)
    .map((l) => JSON.parse(l) as LogEntry);

/** The newest run folder of om `name` in the subject project, written after `since`. */
export function newestRun(name: string, since: number): string | undefined {
  const prefix = `${name.replace(/[^\w.-]+/g, "-")}-`;
  const found: Array<{ dir: string; at: number }> = [];
  for (const omDir of fs.readdirSync(childLogs).filter((d) => d.startsWith(prefix)))
    for (const day of fs.readdirSync(path.join(childLogs, omDir)))
      for (const time of fs.readdirSync(path.join(childLogs, omDir, day))) {
        const dir = path.join(childLogs, omDir, day, time);
        const at = fs.statSync(dir).mtimeMs;
        if (at >= since) found.push({ dir, at });
      }
  return found.sort((a, b) => b.at - a.at)[0]?.dir;
}

/** Collect a session's log events while it runs; resolve them with its verdict. */
export async function watch(session: RunSession): Promise<{ logs: LogEntry[]; verdict: Verdict }> {
  const logs: LogEntry[] = [];
  session.on("log", (e) => logs.push(e));
  return { logs, verdict: await session.result };
}
