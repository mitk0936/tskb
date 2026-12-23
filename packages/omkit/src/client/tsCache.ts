import ts from "typescript";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { createHash } from "node:crypto";
import { canonicalPath } from "../foundation/canonicalPath.ts";

/**
 * A type-checking view of the project that remembers the last check, for `omkit check` (discovery
 * reads syntax only and never comes here). It keeps TypeScript's incremental state in a
 * `.tsbuildinfo` file between processes, so a file whose content (and dependencies) didn't change
 * isn't checked again.
 *
 * Only the project's own files — the ones its tsconfig lists — are checked; the files they import
 * are loaded for their types, never checked for errors of their own. The program itself is still
 * rebuilt every time, so a check with nothing changed costs what loading the files costs. The
 * cache is best-effort throughout: a missing, stale, or unwritable file only costs a full check,
 * never a wrong answer (TypeScript validates the stored state against each file's content hash).
 */
export interface CheckedProgram {
  readonly program: ts.Program;
  /** Semantic diagnostics for `sf` — from the cache when nothing it depends on changed. */
  semanticDiagnostics(sf: ts.SourceFile): readonly ts.Diagnostic[];
  /** Persist what this check learned. Never throws. */
  save(): void;
}

/**
 * A key that matches a project file however its path is spelled. TypeScript writes paths with
 * forward slashes and its own drive-letter case, so a plain comparison misses a file reached two
 * ways on Windows. Fold case where the OS does.
 */
export function fileKey(file: string): string {
  const normalized = path.normalize(file);
  return ts.sys.useCaseSensitiveFileNames ? normalized : normalized.toLowerCase();
}

export function checkedProgram(parsed: ts.ParsedCommandLine, tsconfigPath: string): CheckedProgram {
  const file = buildInfoFile(tsconfigPath);
  if (!file) return uncached(parsed);
  const options: ts.CompilerOptions = {
    ...parsed.options,
    noEmit: true,
    incremental: true,
    // TypeScript compares this against its own forward-slashed spelling of the path
    tsBuildInfoFile: file.replace(/\\/g, "/"),
    // the user's own composite/outDir settings describe their build, not this check
    composite: false,
  };
  let builder: ts.EmitAndSemanticDiagnosticsBuilderProgram;
  try {
    builder = ts.createIncrementalProgram({
      rootNames: parsed.fileNames,
      options,
      host: ts.createIncrementalCompilerHost(options),
    });
  } catch {
    // a cache TypeScript can't read back (corrupt, foreign) — drop it and check from scratch
    fs.rmSync(file, { force: true });
    return uncached(parsed);
  }
  settle(builder, new Set(parsed.fileNames.map(fileKey)));
  return {
    program: builder.getProgram(),
    semanticDiagnostics: (sf) => builder.getSemanticDiagnostics(sf),
    save() {
      try {
        // with `noEmit`, emitting writes only the build info
        builder.emit(undefined, (target, text) => writeAtomic(target, text));
      } catch {
        // a cache that can't be written is just a cache miss next time
      }
    },
  };
}

/**
 * Work through every file TypeScript counts as affected by a change, so the build info saved
 * afterwards lists none of them as changed.
 *
 * Asking for one file's diagnostics checks that file but leaves TypeScript's list of changed files
 * as it was. Saved like that, the next check starts with every file still listed as changed and
 * does all the work again, and it can answer from a stale cache: a project file whose import was
 * fixed keeps the error it had. Walking the affected files is what empties the list, and it also
 * invalidates the files that import a changed one.
 *
 * Files the project doesn't own are walked but not checked. Their errors are never reported, and
 * checking them would make a first check several times slower in a project that imports another
 * repo's sources. A project file that imports one of them is still re-checked when it changes:
 * TypeScript marks the importer affected either way.
 */
function settle(builder: ts.EmitAndSemanticDiagnosticsBuilderProgram, own: Set<string>): void {
  const notOwn = (sf: ts.SourceFile): boolean => !own.has(fileKey(sf.fileName));
  while (builder.getSemanticDiagnosticsOfNextAffectedFile(undefined, notOwn)) {
    // each call checks the next affected project file; the diagnostics are cached for later
  }
}

function uncached(parsed: ts.ParsedCommandLine): CheckedProgram {
  const program = ts.createProgram({
    rootNames: parsed.fileNames,
    options: { ...parsed.options, noEmit: true },
  });
  return { program, semanticDiagnostics: (sf) => program.getSemanticDiagnostics(sf), save() {} };
}

/**
 * Where a project's build info lives: `node_modules/.cache/omkit/` nearest the tsconfig —
 * the usual home for tool caches, already ignored by git — else the OS temp folder.
 * Keyed by the tsconfig and the TypeScript version, so two projects (or a TS upgrade)
 * never share state. `OMKIT_CACHE_DIR` moves it; `OMKIT_NO_CACHE=1` turns it off.
 */
export function buildInfoFile(tsconfigPath: string): string | undefined {
  if (process.env.OMKIT_NO_CACHE === "1") return undefined;
  const config = canonicalPath(path.resolve(tsconfigPath));
  const key = createHash("sha1").update(`${config}\0${ts.version}`).digest("hex").slice(0, 12);
  const name = `${path.basename(config, ".json")}-${key}.tsbuildinfo`;
  for (const dir of candidateDirs(path.dirname(config))) {
    try {
      fs.mkdirSync(dir, { recursive: true });
      return path.join(dir, name);
    } catch {
      // not writable — try the next place
    }
  }
  return undefined;
}

function candidateDirs(from: string): string[] {
  if (process.env.OMKIT_CACHE_DIR) return [path.resolve(process.env.OMKIT_CACHE_DIR)];
  const out: string[] = [];
  for (let dir = from; ; dir = path.dirname(dir)) {
    if (fs.existsSync(path.join(dir, "node_modules"))) {
      out.push(path.join(dir, "node_modules", ".cache", "omkit"));
      break;
    }
    if (path.dirname(dir) === dir) break;
  }
  out.push(path.join(os.tmpdir(), "omkit-cache"));
  return out;
}

/** Write via a temp file + rename, so a concurrent reader (a picker, a check) never sees half a file. */
function writeAtomic(target: string, text: string): void {
  const tmp = `${target}.${process.pid}.tmp`;
  fs.writeFileSync(tmp, text);
  try {
    fs.renameSync(tmp, target);
  } catch (error) {
    fs.rmSync(tmp, { force: true });
    throw error;
  }
}
