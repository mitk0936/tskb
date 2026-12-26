import { existsSync } from "node:fs";
import { open, readFile, readdir, stat, writeFile } from "node:fs/promises";
import { createRequire } from "node:module";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { promisify } from "node:util";
import { gzip } from "node:zlib";
import type { LogEntry } from "../../foundation/LogEntry.ts";
import { isTextMime } from "../../foundation/mime.ts";
import { isPackedReport, PACKED_MARK } from "../scan/packedReport.ts";
import { JSON_CAP } from "../scan/scanRunFolder.ts";
import type { ArtifactView, NodeView, RedactionSummary, RunView, WarningView } from "./views.ts";

/**
 * `report.html` — the run as one self-contained page: the run view, every log entry, the
 * snapshot payloads, the run's images (as base64), d3, and the viewer itself, all inlined so
 * the file opens straight from disk, survives being zipped or attached, and needs no server.
 *
 * The run, the code and the styles are packed: gzipped, as base64, for a log is mostly the same
 * words again. `load.js`, plain in the page, unpacks them in the browser behind a loader. The file
 * can't be searched for what it holds, so its text is checked for secrets before it is packed
 * ({@link ReportInput.check}). Images are kept out of the run's JSON — each sits in its own inert
 * `<script type="text/plain">` block the viewer decodes only when it shows that image — so the
 * page's one parse stays proportional to the log, not to the screenshots.
 */

/** Snapshot payloads larger than this are embedded as truncated text, not parsed JSON. */
const SNAPSHOT_CAP = 2 * 1024 * 1024;
/** A single image larger than this is listed but not embedded. */
const IMAGE_CAP = 25 * 1024 * 1024;
/** Images stop being embedded once this many bytes are in the page. */
const IMAGES_TOTAL_CAP = 200 * 1024 * 1024;
/**
 * Text artifacts (logs, json, md, …) are embedded up to this size; a longer one is embedded as
 * its first this-many bytes. A run's text files are mostly logs it also tailed into the run's
 * own log, so the whole of each would be in the page twice.
 */
const TEXT_CAP = 64 * 1024;

const IMAGE_MIME: Record<string, string> = {
  ".png": "image/png",
  ".jpg": "image/jpeg",
  ".jpeg": "image/jpeg",
  ".gif": "image/gif",
  ".webp": "image/webp",
  ".svg": "image/svg+xml",
};

export interface ReportInput {
  /** The om's name, as given to `om(name)`. */
  readonly name: string;
  /** The run folder (absolute). */
  readonly folder: string;
  readonly run: RunView;
  readonly entries: readonly LogEntry[];
  /** The curated artifacts, as in `run.artifacts`, with the node that registered each. */
  readonly artifacts: ReadonlyArray<ArtifactView & { readonly nodeId: string }>;
  /**
   * Masks secrets in what the page copies from outside the record: source excerpts and the
   * text of artifacts. Applied line by line, so excerpt line numbers still hold.
   */
  readonly redact?: (text: string, where: "source" | "file") => string;
  /**
   * Masks a JSON file's text whole, so the key-name layer applies (a HAR's authorization header
   * and cookies); `undefined` when it doesn't parse. Used before the page's preview is cut.
   */
  readonly redactJson?: (text: string) => string | undefined;
  /**
   * The last look for secrets: given all the text of the run the page holds, before it is packed
   * (nothing can be found in it afterwards), returns it without them.
   */
  readonly check?: (text: string) => string;
}

/** One file shown in the report: a curated artifact, or an image found in the run folder. */
interface ReportFile {
  readonly name: string;
  /** Path relative to the run folder (forward slashes), or absolute when outside it. */
  readonly rel: string;
  /** Absolute path, for "copy path" / `file://` links. */
  readonly file: string;
  readonly mime: string;
  readonly size: number;
  readonly curated: boolean;
  readonly nodeId?: string;
  readonly ts?: number;
  readonly description?: string;
  /** Id of the `<script>` block holding the base64 payload, when embedded. */
  readonly asset?: string;
  /** Inline text content, for text artifacts: the whole file, or its start past {@link TEXT_CAP}. */
  readonly text?: string;
  /** Set when {@link text} is only the file's start. */
  readonly truncated?: boolean;
  /** Why the content is not in the page, when it is not. */
  readonly omitted?: string;
}

/** An image in the page, in a `<script>` block of its own with this id. */
interface Asset {
  readonly id: string;
  readonly mime: string;
  readonly data: Buffer;
}

interface ReportSnapshot {
  readonly seq: number;
  readonly name: string;
  readonly nodeId: string;
  readonly ts: number;
  readonly rel: string;
  readonly file: string;
  /** The parsed payload, or the (possibly truncated) raw text when it is too large or not JSON. */
  readonly value?: unknown;
  readonly text?: string;
  readonly truncated?: boolean;
}

/** Writes `report.html` for a finished run. */
export async function writeReport(file: string, input: ReportInput): Promise<void> {
  const assets: Asset[] = [];
  const files = await collectFiles(input, assets);
  const snapshots = await collectSnapshots(input);
  const root = await projectRoot(input.folder);
  const mapSites = mapNodeSites(input.run);
  const payload = {
    version: 1,
    name: input.name,
    folder: input.folder,
    projectRoot: root,
    sources: definitionSources(input.run.root, root, mapSites),
    ...redactCode(await definitionCode(input.run.root, mapSites), input.redact),
    library: librarySites(input.run.root),
    generatedAt: Date.now(),
    run: { ...input.run, root: compactNode(input.run.root, input.folder) },
    entries: compactEntries(input.entries),
    snapshots,
    files,
    banners: redactionBanners(input.run.redactions),
    warnings: [
      ...redactionWarnings(input.run.redactions),
      ...(input.run.warnings ?? []).map((w) => startWarning(w, root)),
    ],
  };
  const check = input.check ?? ((text: string) => text);
  const page = {
    title: check(`Run: ${input.name}`),
    data: check(JSON.stringify(payload)),
    assets,
    code: await reportCode(),
  };
  await writeFile(file, await renderPage(page), "utf8");
}

/** The page's own scripts, in the order they load: `report.js` uses the ones before it. */
const SCRIPTS = ["shapes.js", "text.js", "words.js", "diagram.js", "report.js"];

interface PageCode {
  /** What the page carries as it is, to show it is loading and to unpack the rest. */
  readonly load: { readonly css: string; readonly script: string };
  readonly css: string;
  /** d3, then {@link SCRIPTS}, as one script. */
  readonly script: string;
}

async function reportCode(): Promise<PageCode> {
  const read = (file: string): Promise<string> => readFile(file, "utf8");
  const [loadCss, load, css, ...scripts] = await Promise.all([
    ...["load.css", "load.js", "report.css"].map((name) => read(assetPath(name))),
    read(d3Path()),
    ...SCRIPTS.map((name) => read(assetPath(name))),
  ]);
  return {
    load: { css: loadCss!, script: load! },
    css: css!,
    script: scripts.join("\n;\n"),
  };
}

/**
 * The code every `report.html` carries whatever the run (d3, the page's scripts and styles).
 * A search of the page for a secret skips forms found in here: a weak secret that happens to be
 * a word in this code says nothing about the run.
 */
export async function reportTemplate(): Promise<Buffer> {
  const { load, css, script } = await reportCode();
  return Buffer.from([load.css, load.script, css, script].join("\n"), "utf8");
}

/**
 * What the report says across its top: a secret is still in the run folder. Worked out here, as
 * {@link redactionWarnings} is, so the text is in the page only when it applies.
 */
export function redactionBanners(r: RedactionSummary | undefined): string[] {
  if (!r || r.files.flagged.length === 0) return [];
  const files = r.files.flagged.map((f) => f.file).join(", ");
  return [`A binary file in this run contains a registered secret and was not changed: ${files}.`];
}

/** What the report's Errors tab warns of: nothing leaked, but something is worth fixing. */
export function redactionWarnings(r: RedactionSummary | undefined): string[] {
  if (!r || r.patterns === 0) return [];
  return [
    "A value that looks like a token was masked by its format. Register it with ctx.secret() or mark the arg with secret(...), so it's masked as a known value.",
  ];
}

/** A step's start the run warns of, with the line that made it, relative to the project root. */
function startWarning({ warning, site, count }: WarningView, projectDir: string): string {
  const where = site && path.relative(projectDir, site).split(path.sep).join("/");
  const place = [where, count && `${count} times`].filter(Boolean).join(", ");
  return place ? `${warning} (${place})` : warning;
}

interface Page {
  readonly title: string;
  /** The run, as JSON. */
  readonly data: string;
  readonly assets: readonly Asset[];
  readonly code: PageCode;
}

const gz = promisify(gzip);
/** A part of the page `load.js` unpacks. Base64 holds no `<`, so nothing in it can end the block. */
async function packed(attrs: string, content: string | Buffer): Promise<string> {
  const data = (await gz(content, { level: 9 })).toString("base64");
  return `<script type="text/plain" ${attrs} data-gz>${data}</script>`;
}

async function renderPage({ title, data, assets, code }: Page): Promise<string> {
  const images = assets.map((a) => {
    const attrs = `id="${a.id}" data-mime="${a.mime}"`;
    // the others are compressed already
    return a.mime === "image/svg+xml"
      ? packed(attrs, a.data)
      : `<script type="text/plain" ${attrs}>${a.data.toString("base64")}</script>`;
  });
  const parts = await Promise.all([
    packed('id="omkit-css"', code.css),
    packed('id="omkit-data"', data),
    packed('id="omkit-code"', code.script),
    ...images,
  ]);
  return `<!doctype html>
<html lang="en" ${PACKED_MARK}>
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${escapeHtml(title)}</title>
<style>${code.load.css}</style>
</head>
<body>
<div id="loader" role="status" aria-live="polite">
  <div class="loader-card">
    <div class="loader-spin"></div>
    <div class="loader-title">${escapeHtml(title)}</div>
    <div class="loader-step" id="loader-step">Loading the run record…</div>
  </div>
</div>
<div id="app" hidden></div>
${parts.join("\n")}
<script>${code.load.script}</script>
</body>
</html>
`;
}

async function collectFiles(input: ReportInput, assets: Asset[]): Promise<ReportFile[]> {
  const out: ReportFile[] = [];
  const seen = new Set<string>();
  let budget = IMAGES_TOTAL_CAP;
  const artifactTs = artifactTimes(input.entries);

  const add = async (
    abs: string,
    meta: Omit<ReportFile, "rel" | "file" | "size" | "asset" | "text" | "truncated" | "omitted">
  ): Promise<void> => {
    const key = path.resolve(abs).toLowerCase();
    if (seen.has(key)) return;
    seen.add(key);
    const base: Omit<ReportFile, "size"> = { ...meta, file: abs, rel: relTo(input.folder, abs) };
    let size: number;
    try {
      size = (await stat(abs)).size;
    } catch {
      out.push({ ...base, size: 0, omitted: "file not found" });
      return;
    }
    if (meta.mime.startsWith("image/")) {
      if (size > IMAGE_CAP) {
        out.push({ ...base, size, omitted: `larger than ${mb(IMAGE_CAP)}` });
      } else if (size > budget) {
        out.push({ ...base, size, omitted: `page image budget (${mb(IMAGES_TOTAL_CAP)}) spent` });
      } else {
        budget -= size;
        const id = `asset-${assets.length + 1}`;
        assets.push({ id, mime: meta.mime, data: await readFile(abs) });
        out.push({ ...base, size, asset: id });
      }
    } else if (await isPackedReport(abs)) {
      out.push({ ...base, size, omitted: "another run's report" });
    } else if (isTextMime(meta.mime)) {
      const start = (await jsonStart(abs, size, meta.mime, input)) ?? (await textStart(abs, size));
      const redact = input.redact;
      out.push({
        ...base,
        size,
        ...("text" in start && redact
          ? { ...start, text: byLine(start.text, (l) => redact(l, "file")) }
          : start),
      });
    } else {
      out.push({ ...base, size, omitted: "binary" });
    }
  };

  for (const a of input.artifacts) {
    const ts = artifactTs.get(`${a.nodeId}\0${path.resolve(a.file)}`);
    await add(a.file, {
      name: a.name,
      mime: a.mime,
      curated: true,
      nodeId: a.nodeId,
      ...(ts === undefined ? {} : { ts }),
      ...(a.description === undefined ? {} : { description: a.description }),
    });
  }
  // Images the run left in its folder without labelling them still belong in the picture.
  for (const abs of await walk(input.folder)) {
    const mime = IMAGE_MIME[path.extname(abs).toLowerCase()];
    if (mime) await add(abs, { name: path.basename(abs), mime, curated: false });
  }
  return out;
}

async function collectSnapshots(input: ReportInput): Promise<ReportSnapshot[]> {
  const out: ReportSnapshot[] = [];
  let seq = 0;
  for (const e of input.entries) {
    if (e.level !== "snapshot") continue;
    const split = e.message.lastIndexOf(" → ");
    if (split < 0) continue;
    const name = e.message.slice(0, split);
    const abs = e.message.slice(split + 3);
    const base = {
      seq: ++seq,
      name,
      nodeId: e.nodeId,
      ts: e.ts,
      file: abs,
      rel: relTo(input.folder, abs),
    };
    try {
      const raw = await readFile(abs, "utf8");
      if (raw.length > SNAPSHOT_CAP) {
        out.push({ ...base, text: raw.slice(0, SNAPSHOT_CAP), truncated: true });
      } else {
        try {
          out.push({ ...base, value: JSON.parse(raw) as unknown });
        } catch {
          out.push({ ...base, text: raw });
        }
      }
    } catch {
      out.push({ ...base, text: "(snapshot file not found)" });
    }
  }
  return out;
}

/** A text file's content, or its first {@link TEXT_CAP} bytes (cut at a line end) when longer. */
/**
 * A JSON file's preview, masked whole before it is cut: a cut preview no longer parses, and
 * only a parsed one gets the key-name layer. `undefined` for other files, files too big to
 * parse, and JSON that doesn't parse — those are masked line by line.
 */
async function jsonStart(
  abs: string,
  size: number,
  mime: string,
  input: ReportInput
): Promise<{ text: string; truncated?: boolean } | undefined> {
  if (mime !== "application/json" || !input.redactJson || size > JSON_CAP) return undefined;
  const clean = input.redactJson(await readFile(abs, "utf8").catch(() => ""));
  if (clean === undefined) return undefined;
  const bytes = Buffer.from(clean, "utf8");
  if (bytes.length <= TEXT_CAP) return { text: clean };
  const text = bytes.subarray(0, TEXT_CAP).toString("utf8");
  const cut = text.lastIndexOf("\n");
  return { text: cut > 0 ? text.slice(0, cut + 1) : text, truncated: true };
}

async function textStart(
  abs: string,
  size: number
): Promise<{ text: string; truncated?: boolean } | { omitted: string }> {
  try {
    if (size <= TEXT_CAP) return { text: await readFile(abs, "utf8") };
    const fh = await open(abs, "r");
    try {
      const buf = Buffer.alloc(TEXT_CAP);
      const { bytesRead } = await fh.read(buf, 0, TEXT_CAP, 0);
      const text = buf.subarray(0, bytesRead).toString("utf8");
      const cut = text.lastIndexOf("\n");
      return { text: cut > 0 ? text.slice(0, cut + 1) : text, truncated: true };
    } finally {
      await fh.close();
    }
  } catch {
    return { omitted: "file not readable" };
  }
}

/** Terminal colour codes: the page shows plain text, so they would only be noise in it. */
const ANSI = /\x1b\[[0-9;?]*[A-Za-z]/g;

/**
 * The log as the viewer reads it: no `child` / `tag` lines (the run's tree already holds what
 * they say), no `path` (always its node's, which the tree has), and no colour codes.
 */
function compactEntries(entries: readonly LogEntry[]): unknown[] {
  const out: unknown[] = [];
  for (const e of entries) {
    if (e.level === "child" || e.level === "tag") continue;
    const { path: _path, ...rest } = e;
    out.push(e.message.includes("\x1b") ? { ...rest, message: e.message.replace(ANSI, "") } : rest);
  }
  return out;
}

/** The tree with each log file relative to the run folder, which the viewer joins back on. */
function compactNode(n: NodeView, folder: string): NodeView {
  return {
    ...n,
    ...(n.logFile ? { logFile: relTo(folder, n.logFile) } : {}),
    children: n.children.map((c) => compactNode(c, folder)),
  };
}

/** `ts` of each `artifact` timeline line, keyed by `(nodeId, file)` — the latest wins. */
function artifactTimes(entries: readonly LogEntry[]): Map<string, number> {
  const out = new Map<string, number>();
  for (const e of entries) {
    if (e.level !== "artifact") continue;
    const split = e.message.lastIndexOf(" → ");
    if (split >= 0) out.set(`${e.nodeId}\0${path.resolve(e.message.slice(split + 3))}`, e.ts);
  }
  return out;
}

/**
 * The project the run belongs to, for project-relative paths: the nearest ancestor of the run
 * folder holding `.git`, else the folder `logs/` sits in (the root omkit was given), else cwd.
 */
async function projectRoot(folder: string): Promise<string> {
  let dir = path.resolve(folder);
  for (;;) {
    try {
      await stat(path.join(dir, ".git"));
      return dir;
    } catch {
      /* keep climbing */
    }
    const up = path.dirname(dir);
    if (up === dir) break;
    dir = up;
  }
  return process.env.OMKIT_ROOT ? path.resolve(process.env.OMKIT_ROOT) : process.cwd();
}

/**
 * Each distinct site — actions' `definedAt`/`calledAt`, the map nodes' declarations and
 * `node(...)` calls — → its file, relative to the project root, forward-slashed, no line.
 */
function definitionSources(
  root: NodeView,
  projectDir: string,
  mapSites: readonly string[] = []
): Record<string, string> {
  const out: Record<string, string> = {};
  for (const site of allSites(root, mapSites)) {
    const file = site.replace(/:\d+(:\d+)?$/, "");
    out[site] = path.relative(projectDir, file).split(path.sep).join("/") || file;
  }
  return out;
}

/**
 * The sites a node's own records were written at: its links and events, and the asserts and
 * snapshots a proof it ran was made of.
 */
const ownSites = (n: NodeView): (string | undefined)[] =>
  [...(n.links ?? []), ...(n.events ?? []), ...(n.proof?.evidence ?? [])].map((x) => x.site);

/**
 * Every site the report shows code for: actions, their links, events and proof evidence, and the
 * map's nodes.
 */
function allSites(root: NodeView, mapSites: readonly string[]): Set<string> {
  const sites = new Set<string>(mapSites);
  const visit = (n: NodeView): void => {
    if (n.definedAt) sites.add(n.definedAt);
    if (n.calledAt) sites.add(n.calledAt);
    for (const site of ownSites(n)) if (site) sites.add(site);
    n.children.forEach(visit);
  };
  visit(root);
  return sites;
}

/**
 * The deepest statement containing `pos`. For an action's `.run(…)` line that is the whole
 * `export const x = action(…)…` statement (nothing nests the chain); for a call site inside a
 * body — `await intent("x", async () => …)`, `await command(…)` — it is that one statement, the
 * callback included, rather than the om that happens to contain it.
 */
function innermostStatement(
  ts: typeof import("typescript"),
  sf: import("typescript").SourceFile,
  pos: number
): import("typescript").Node | undefined {
  let found: import("typescript").Node | undefined;
  const visit = (node: import("typescript").Node): void => {
    if (pos < node.getStart(sf) || pos >= node.getEnd()) return;
    // a statement, or a class / interface / object type member: a site on a method or a
    // property is that member, not the whole declaration (or namespace) around it
    const parent = node.parent as
      | {
          statements?: readonly import("typescript").Node[];
          members?: readonly import("typescript").Node[];
        }
      | undefined;
    if (parent?.statements?.includes(node) || parent?.members?.includes(node)) found = node;
    ts.forEachChild(node, visit);
  };
  ts.forEachChild(sf, visit);
  return found;
}

/**
 * The code a line runs inside: the statement holding the nearest function around it — for an
 * assert in `await intent("x", async () => { … })`, that whole `intent(…)` call; for one in an
 * action's body, the `action(…).run(…)` statement. None at a file's top level.
 */
function scopeAt(
  ts: typeof import("typescript"),
  sf: import("typescript").SourceFile,
  pos: number
): import("typescript").Node | undefined {
  let deepest: import("typescript").Node = sf;
  const visit = (node: import("typescript").Node): void => {
    if (pos < node.getStart(sf) || pos >= node.getEnd()) return;
    deepest = node;
    ts.forEachChild(node, visit);
  };
  ts.forEachChild(sf, visit);
  for (
    let n: import("typescript").Node | undefined = deepest;
    n && !ts.isSourceFile(n);
    n = n.parent
  ) {
    if (
      ts.isArrowFunction(n) ||
      ts.isFunctionExpression(n) ||
      ts.isFunctionDeclaration(n) ||
      ts.isMethodDeclaration(n)
    )
      return innermostStatement(ts, sf, n.getStart(sf)) ?? n;
  }
  return undefined;
}

/**
 * The name the action defined at `pos` (its `.run(` call) is bound to, for a title the run itself
 * cannot know: the variable its chain or a function making it is assigned to
 * (`const proveBareRun = action(…).run(…)`), or the function that returns it — a battery
 * (`function command(…) { return … action(…).run(…) }`). None for an action made and run in place
 * (`await action("x").run(…)`, `const r = await …`): its string name is all it has.
 */
function bindingAt(
  ts: typeof import("typescript"),
  sf: import("typescript").SourceFile,
  pos: number
): string | undefined {
  let deepest: import("typescript").Node = sf;
  const visit = (node: import("typescript").Node): void => {
    if (pos < node.getStart(sf) || pos >= node.getEnd()) return;
    deepest = node;
    ts.forEachChild(node, visit);
  };
  ts.forEachChild(sf, visit);
  for (let n: import("typescript").Node | undefined = deepest; n && !ts.isSourceFile(n); ) {
    const found = boundName(ts, n);
    if (found !== undefined) return found || undefined;
    n = n.parent;
  }
  return undefined;
}

/**
 * What `n`, on the way out from an action's `.run(`, says it is bound to: a name; `""` for
 * nothing (an action made and run in place); `undefined` to look further out.
 */
function boundName(
  ts: typeof import("typescript"),
  n: import("typescript").Node
): string | undefined {
  // a site on `export const …` itself: its (first) declaration
  const at = ts.isVariableStatement(n) ? n.declarationList.declarations[0] : n;
  if (at && ts.isVariableDeclaration(at)) return variableName(ts, at);
  if (ts.isFunctionDeclaration(n) || ts.isMethodDeclaration(n)) {
    return n.name && ts.isIdentifier(n.name) ? n.name.text : "";
  }
  return ts.isExpressionStatement(n) ? "" : undefined;
}

/**
 * A variable's name, when its value makes the action — a chain (`action(…).run(…)`) or a function
 * returning one; `""` when it only holds a run's result (`const r = await action(…).run(…)`).
 */
function variableName(
  ts: typeof import("typescript"),
  d: import("typescript").VariableDeclaration
): string {
  const init = d.initializer;
  const makes =
    !!init &&
    (ts.isCallExpression(init) || ts.isArrowFunction(init) || ts.isFunctionExpression(init));
  return makes && ts.isIdentifier(d.name) ? d.name.text : "";
}

/**
 * The 1-based line range to show for a site: its innermost statement, or — when the file will
 * not parse or nothing encloses the line — a window around it.
 */
function excerptRange(
  ts: typeof import("typescript"),
  file: string,
  text: string,
  line: number,
  total: number
): { from: number; to: number; binding?: string; scope?: readonly [number, number] } {
  try {
    const sf = ts.createSourceFile(file, text, ts.ScriptTarget.Latest, true);
    const lineStart = sf.getPositionOfLineAndCharacter(
      Math.min(line, sf.getLineStarts().length) - 1,
      0
    );
    // the line's first token, so indentation doesn't fall outside the statement it opens
    const pos = lineStart + (/^\s*/.exec(text.slice(lineStart))?.[0].length ?? 0);
    const stmt = innermostStatement(ts, sf, pos);
    if (stmt) {
      const binding = bindingAt(ts, sf, pos);
      const lineOf = (at: number): number => sf.getLineAndCharacterOfPosition(at).line + 1;
      const from = lineOf(stmt.getStart(sf, true));
      const to = lineOf(stmt.getEnd());
      const scope = scopeAt(ts, sf, pos);
      const around = scope && ([lineOf(scope.getStart(sf, true)), lineOf(scope.getEnd())] as const);
      return {
        from,
        to,
        ...(binding ? { binding } : {}),
        ...(around && (around[0] < from || around[1] > to) ? { scope: around } : {}),
      };
    }
  } catch {
    /* fall back to the window around the line */
  }
  return { from: Math.max(1, line - 10), to: Math.min(total, line + 20) };
}

/** omkit's own package folder — `src/output/writers` (or `dist/…`) is three levels in. */
const OMKIT_DIR = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..", "..", "..");

/**
 * Sites inside omkit itself or an installed package — a battery's definition or a step's
 * wrapper — where the viewer shows the user's call instead of library source.
 */
function librarySites(root: NodeView): string[] {
  const out = new Set<string>();
  const inside = (file: string): boolean => {
    const rel = path.relative(OMKIT_DIR, file);
    return (!rel.startsWith("..") && !path.isAbsolute(rel)) || /[\\/]node_modules[\\/]/.test(file);
  };
  const visit = (n: NodeView): void => {
    for (const site of [n.definedAt, n.calledAt, ...ownSites(n)]) {
      if (site && inside(site.replace(/:\d+(:\d+)?$/, ""))) out.add(site);
    }
    n.children.forEach(visit);
  };
  visit(root);
  return [...out];
}

/**
 * A source file the viewer's `<>` popover shows — whole, so a site is read in its module. A file
 * past {@link MODULE_LINES} is embedded as a window around its sites instead, starting at line
 * `start`.
 */
interface ModuleCode {
  readonly text: string;
  readonly lang: "ts" | "js";
  /** The file's line the text starts at, when it is a window; 1 otherwise. */
  readonly start?: number;
  readonly truncated?: boolean;
}

/** A site in a {@link ModuleCode}: the top-level statement holding it, as 1-based lines. */
interface SiteCode {
  readonly module: string;
  readonly from: number;
  readonly to: number;
  /** The name the action defined here is bound to, when it is bound to one ({@link bindingAt}). */
  readonly binding?: string;
  /** The lines of the code the site runs inside, when wider than its statement ({@link scopeAt}). */
  readonly scope?: readonly [number, number];
}

/** Longest module embedded whole; a longer one is embedded as windows around its sites. */
const MODULE_LINES = 3000;
/** Lines of context kept on each side of a site's excerpt in a long file's window. */
const WINDOW_MARGIN = 60;

/**
 * Each distinct `definedAt` / `calledAt` site → the module it is in, and the extent of the
 * statement holding that line there (`export const x = action(…)…run(…)`, or the `om(…).run(…)`
 * call), found with the TypeScript parser so it is the real extent, not a guess at one. A site
 * whose file is unparseable gets a window of lines around it instead; one whose file is gone,
 * nothing. Each file is embedded once, however many sites it holds.
 */
export async function definitionCode(
  root: NodeView,
  mapSites: readonly string[] = []
): Promise<{ modules: Record<string, ModuleCode>; code: Record<string, SiteCode> }> {
  const sites = allSites(root, mapSites);
  const modules: Record<string, ModuleCode> = {};
  const code: Record<string, SiteCode> = {};
  if (sites.size === 0) return { modules, code };
  // Loaded only here: the parser is heavy, and a run that never writes a report never pays for it.
  const ts = (await import("typescript")).default;
  const texts = new Map<string, string | null>();
  for (const site of sites) {
    const m = /^(.*):(\d+)(?::\d+)?$/.exec(site);
    if (!m) continue;
    const file = m[1]!;
    const line = Number(m[2]);
    if (!texts.has(file)) texts.set(file, await readFile(file, "utf8").catch(() => null));
    const text = texts.get(file);
    if (!text) continue;
    const lines = text.split(/\r?\n/);
    const lang = /\.[cm]?tsx?$/i.test(file) ? "ts" : "js";
    // `named`: the binding and the scope, only when there are any
    const { from, to, ...named } = excerptRange(ts, file, text, line, lines.length);
    if (lines.length <= MODULE_LINES) {
      modules[file] ??= { text: lines.join("\n"), lang };
      code[site] = { module: file, from, to, ...named };
      continue;
    }
    // a long file (a large .d.ts): a window around this excerpt, shared by the sites it holds
    const key = Object.keys(modules).find((k) => {
      const m = modules[k]!;
      const start = m.start ?? 1;
      const end = start + m.text.split("\n").length - 1;
      return k.startsWith(`${file}#`) && start <= from && to <= end;
    });
    if (key) {
      code[site] = { module: key, from, to, ...named };
      continue;
    }
    const start = Math.max(1, from - WINDOW_MARGIN);
    const end = Math.min(
      lines.length,
      Math.max(to, from) + WINDOW_MARGIN,
      start + MODULE_LINES - 1
    );
    const id = `${file}#${start}`;
    modules[id] = {
      text: lines.slice(start - 1, end).join("\n"),
      lang,
      start,
      ...(to > end ? { truncated: true } : {}),
    };
    code[site] = { module: id, from, to: Math.min(to, end), ...named };
  }
  return { modules, code };
}

/**
 * The sites the map's code popover shows: each code node's declaration (`code.site`, resolved at
 * finalize), and each `node(...)` call (`definedAt`) — so a `node({ ref })` keeps its call too.
 */
function mapNodeSites(run: RunView): string[] {
  const out = new Set<string>();
  for (const n of run.map?.nodes ?? []) {
    if (n.code?.site) out.add(n.code.site);
    if (n.definedAt) out.add(n.definedAt);
  }
  return [...out];
}

async function walk(dir: string, depth = 0): Promise<string[]> {
  if (depth > 4) return [];
  let names;
  try {
    names = await readdir(dir, { withFileTypes: true });
  } catch {
    return [];
  }
  const out: string[] = [];
  for (const d of names) {
    const abs = path.join(dir, d.name);
    if (d.isDirectory()) out.push(...(await walk(abs, depth + 1)));
    else if (d.isFile()) out.push(abs);
  }
  return out.sort();
}

/** `text` with `fn` applied to each line; the line count never changes. */
function byLine(text: string, fn: (line: string) => string): string {
  return text
    .split("\n")
    .map((line) => fn(line))
    .join("\n");
}

/** The source excerpts with secrets masked, line by line so their ranges still hold. */
function redactCode<T extends { modules: Record<string, ModuleCode> }>(
  found: T,
  redact: ReportInput["redact"]
): T {
  if (!redact) return found;
  const modules: Record<string, ModuleCode> = {};
  for (const [key, mod] of Object.entries(found.modules)) {
    modules[key] = { ...mod, text: byLine(mod.text, (l) => redact(l, "source")) };
  }
  return { ...found, modules };
}

function relTo(folder: string, abs: string): string {
  const rel = path.relative(folder, abs);
  return rel.startsWith("..") || path.isAbsolute(rel) ? abs : rel.split(path.sep).join("/");
}

function mb(bytes: number): string {
  return `${Math.round(bytes / 1024 / 1024)} MB`;
}

function escapeHtml(s: string): string {
  return s.replace(
    /[&<>"]/g,
    (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c]!
  );
}

/** The viewer's own files, next to this module (`report/`) in both `src` and `dist`. */
function assetPath(name: string): string {
  return fileURLToPath(new URL(`./report/${name}`, import.meta.url));
}

/**
 * The parts of d3 the page uses, which the build bundles next to its scripts. Run from source, all
 * of d3: the package's `exports` hide its UMD bundle in `dist/`, so go via its resolved entry.
 */
function d3Path(): string {
  const parts = assetPath("d3.js");
  if (existsSync(parts)) return parts;
  const entry = createRequire(import.meta.url).resolve("d3");
  return path.join(path.dirname(entry), "..", "dist", "d3.min.js");
}
