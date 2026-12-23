import ts from "typescript";
import path from "node:path";
import { fork } from "node:child_process";
import { fileURLToPath } from "node:url";
import { omHash } from "../foundation/ids.ts";
import { fsSafe } from "../foundation/fsSafe.ts";
import { canonicalPath } from "../foundation/canonicalPath.ts";
import { tsxLoader } from "./runner.ts";
import { chainRoot, detailsOf, importedNames, outlineBody, summaryOf } from "./outline.ts";
import type { OmRegistrationMessage } from "../core/discovery-mode.ts";
import type { ActionsMessage, ScanMessage } from "./discover-child.ts";
import type {
  Registry,
  DiscoveredOm,
  DiscoveredAction,
  ActionRegistration,
  OmRegistration,
  RegistrationSet,
} from "./registry.ts";

/** Local binding names imported from "omkit" (handles `import { om as run } from "omkit"`). */
interface OmkitNames {
  om?: string;
  action?: string;
}

/**
 * Statically scan the project described by `tsconfigPath` for runnable oms and inspectable
 * actions, from each file's syntax alone.
 *
 * Reads exactly the files the config lists, in the order it lists them, and parses each one on
 * its own: no program is built, no import is followed, nothing is type-checked. Everything this
 * returns — `om("name")`, `action("name")`, `.describe`, `.ref`, `.emits`, the call outline — is
 * in the syntax tree, so a project whose oms import half of another repo lists as fast as its
 * own files parse. The flip side: an om with a type error or a missing import is listed like any
 * other, and nothing here mentions the error. `omkit check` is the one place that reports them.
 *
 * A **fatal config problem** — a missing, unparseable, or invalid tsconfig — throws, so the CLI
 * crashes visibly instead of silently returning an empty project.
 */
export function discover(tsconfigPath: string): Registry {
  const oms: DiscoveredOm[] = [];
  const actions: DiscoveredAction[] = [];
  const { parsed, warnings } = loadProject(tsconfigPath);

  for (const fileName of parsed.fileNames) {
    const text = ts.sys.readFile(fileName);
    if (text === undefined) {
      warnings.push(`could not read ${fileName}`);
      continue;
    }
    // JSDoc carries nothing discovery reads, so skip parsing it.
    const sf = ts.createSourceFile(fileName, text, {
      languageVersion: ts.ScriptTarget.Latest,
      jsDocParsingMode: ts.JSDocParsingMode.ParseNone,
    });

    // TypeScript hands back its own spelling of the path (forward slashes on Windows), and
    // every consumer downstream keys on this string: the discovery fork imports it, `omHash`
    // hashes it, and Node caches modules by it. Canonicalise once here so the whole chain
    // agrees with the filesystem, and with the paths a real run reports.
    const file = canonicalPath(fileName);

    const names = omkitImports(sf);
    const outlines = outlinesIn(sf, names.om, importedNames(sf));

    // Only `om(...)` is runnable on its own. An `intent(...)` is an inline child of whatever run
    // launches it — it throws outside one — so it is part of an om's outline, never an entry.
    const visit = (node: ts.Node): void => {
      if (
        ts.isCallExpression(node) &&
        ts.isIdentifier(node.expression) &&
        node.expression.text === names.om
      ) {
        const arg = node.arguments[0];
        if (arg && ts.isStringLiteralLike(arg)) {
          const { calls, summary, details } = outlines.get(arg.text) ?? {};
          oms.push({
            name: arg.text,
            file,
            line: lineOf(sf, node),
            ...(summary !== undefined ? { summary } : {}),
            ...(details?.length ? { details } : {}),
            ...(calls?.length ? { calls } : {}),
          });
        }
      }
      ts.forEachChild(node, visit);
    };
    visit(sf);

    for (const stmt of sf.statements) {
      if (!ts.isVariableStatement(stmt) || !isExported(stmt)) continue;
      for (const decl of stmt.declarationList.declarations) {
        if (!decl.initializer || !ts.isIdentifier(decl.name)) continue;
        const info = actionChain(decl.initializer, names.action);
        if (info) {
          actions.push({
            name: info.name,
            file,
            exportName: decl.name.text,
            publishesCapability: info.ref,
            events: info.emits,
          });
        }
      }
    }
  }

  return { oms, actions, warnings };
}

/** What one om chain's outline pass collects: its steps and its literal description. */
type Outline = Pick<DiscoveredOm, "calls" | "summary" | "details">;

/**
 * Outline every `om("name")…​.run(body)` chain in a file, keyed by om name, along with the
 * chain's literal `.describe({ summary, … })`.
 *
 * Collected in its own pass rather than alongside the `om(...)` match, because a body is only
 * reachable from the `.run` end of the chain and the om name only from the other — and the
 * chain is walked downward (see {@link chainRoot}), so one pass cannot have both.
 */
function outlinesIn(
  sf: ts.SourceFile,
  omName: string | undefined,
  imported: ReadonlySet<string>
): Map<string, Outline> {
  const outlines = new Map<string, Outline>();
  if (omName === undefined) return outlines;

  const visit = (node: ts.Node): void => {
    if (
      ts.isCallExpression(node) &&
      ts.isPropertyAccessExpression(node.expression) &&
      node.expression.name.text === "run"
    ) {
      const root = chainRoot(node);
      const body = node.arguments[0];
      const name = root?.call.arguments[0];
      if (root?.name === omName && name && ts.isStringLiteralLike(name)) {
        const summary = summaryOf(root);
        const details = detailsOf(root);
        outlines.set(name.text, {
          ...(body && ts.isFunctionLike(body) ? { calls: outlineBody(body, imported) } : {}),
          ...(summary !== undefined ? { summary } : {}),
          ...(details.length ? { details } : {}),
        });
      }
    }
    ts.forEachChild(node, visit);
  };
  visit(sf);
  return outlines;
}

/** How long the child gets to import every file before it is killed and reported. */
const DISCOVER_TIMEOUT_MS = 30_000;

/**
 * Absolute path of a sibling module, carrying the extension this build actually uses —
 * `.ts` under tsx and vitest, `.js` once compiled. `rewriteRelativeImportExtensions`
 * rewrites import specifiers; this path is data (a fork target), so it does not.
 */
function siblingScript(name: string): string {
  const here = fileURLToPath(import.meta.url);
  return path.join(path.dirname(here), `${name}${path.extname(here)}`);
}

/** Project an om's registration message onto the client-facing shape, folder name and all. */
function toOmRegistration(m: OmRegistrationMessage): OmRegistration {
  return {
    name: m.name,
    file: m.file ?? "",
    folderName: `${fsSafe(m.name)}-${omHash(m.name, m.file)}`,
    ...(m.description ? { summary: m.description.summary } : {}),
    ...(m.mcp ? { mcp: m.mcp } : {}),
    ...(m.inputSchema ? { inputSchema: m.inputSchema } : {}),
    ...(m.schemaError ? { unavailable: m.schemaError } : {}),
  };
}

/**
 * Import `files` in a throwaway child with `OMKIT_DISCOVER=1` and collect what they
 * declare. Exposed separately from {@link discoverRegistrations} so the fork can be driven
 * with an explicit file list — by tests, and by anything that already knows its candidates.
 *
 * Never rejects for user-code problems: an import failure, a crashed child, or a child
 * that outstays its timeout all come back as warnings on an otherwise usable set.
 */
export function readRegistrations(
  files: string[],
  opts: { cwd?: string; timeoutMs?: number } = {}
): Promise<RegistrationSet> {
  if (files.length === 0) return Promise.resolve({ oms: [], actions: [], warnings: [] });
  const timeoutMs = opts.timeoutMs ?? DISCOVER_TIMEOUT_MS;

  return new Promise((resolve) => {
    const oms: OmRegistration[] = [];
    const warnings: string[] = [];
    const child = fork(siblingScript("discover-child"), [], {
      execArgv: ["--import", tsxLoader],
      cwd: opts.cwd ?? path.dirname(files[0]!),
      env: { ...process.env, OMKIT_DISCOVER: "1" },
      stdio: ["ignore", "pipe", "pipe", "ipc"],
    });

    let settled = false;
    const finish = (actions: ActionRegistration[]): void => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      if (child.exitCode === null && child.signalCode === null) child.kill();
      resolve({ oms, actions, warnings });
    };

    const timer = setTimeout(() => {
      warnings.push(`discovery timed out after ${timeoutMs}ms`);
      finish([]);
    }, timeoutMs);

    child.on("message", (message: unknown) => {
      const m = message as OmRegistrationMessage | ActionsMessage;
      if (m.kind === "om-registration") oms.push(toOmRegistration(m));
      else if (m.kind === "actions") {
        warnings.push(...m.warnings);
        finish(m.actions);
      }
    });
    // A child that dies before reporting still yields whatever streamed in before it did.
    child.on("close", () => finish([]));
    child.on("error", (e) => {
      warnings.push(`discovery child failed: ${e.message}`);
      finish([]);
    });

    child.send({ kind: "scan", files } satisfies ScanMessage);
  });
}

/**
 * The full pass: the AST scan picks the candidate files — it stays the only cheap,
 * never-executing phase — then {@link readRegistrations} imports just those. AST warnings
 * are carried through so nothing is lost between the two phases.
 */
export async function discoverRegistrations(
  tsconfigPath: string,
  opts: { timeoutMs?: number } = {}
): Promise<RegistrationSet> {
  const ast = discover(tsconfigPath);
  const files = [...new Set([...ast.oms.map((o) => o.file), ...ast.actions.map((a) => a.file)])];
  const set = await readRegistrations(files, {
    cwd: path.dirname(path.resolve(tsconfigPath)),
    ...opts,
  });
  return { ...set, warnings: [...ast.warnings, ...set.warnings], registry: ast };
}

/**
 * Load and validate the tsconfig, throwing on a fatal config problem — a missing/unparseable file,
 * or a config-level error (bad compilerOptions, an unresolvable `extends`). The benign "no inputs
 * found" (TS18003) is not fatal: an empty-but-valid project comes back as a warning instead.
 *
 * Parses against an absolute base dir so `parsed.fileNames` are absolute whatever the working
 * directory, and so is every `file` discovery reports from them.
 */
function loadProject(tsconfigPath: string): { parsed: ts.ParsedCommandLine; warnings: string[] } {
  const flatten = (d: ts.Diagnostic): string =>
    ts.flattenDiagnosticMessageText(d.messageText, "\n");

  // TypeScript wants its own forward-slashed spelling here: given a Windows path, a syntax error
  // in the file trips an internal assertion ("Debug Failure") instead of coming back as `error`.
  const configFile = ts.readConfigFile(tsconfigPath.replace(/\\/g, "/"), ts.sys.readFile);
  if (configFile.error)
    throw new Error(`could not read ${tsconfigPath}: ${flatten(configFile.error)}`);

  const parsed = ts.parseJsonConfigFileContent(
    configFile.config,
    ts.sys,
    path.resolve(path.dirname(tsconfigPath))
  );
  const fatal = parsed.errors.filter(
    (e) => e.category === ts.DiagnosticCategory.Error && e.code !== 18003
  );
  if (fatal.length) {
    throw new Error(`invalid ${tsconfigPath}:\n${fatal.map((e) => `  ${flatten(e)}`).join("\n")}`);
  }
  const warnings = parsed.errors.filter((e) => e.code === 18003).map(flatten);
  return { parsed, warnings };
}

/** Collect the local names bound to om/step/action from `import … from "omkit"`. */
function omkitImports(sf: ts.SourceFile): OmkitNames {
  const names: OmkitNames = {};
  for (const stmt of sf.statements) {
    if (!isOmkitImport(stmt)) continue;
    const bindings = stmt.importClause?.namedBindings;
    if (!bindings || !ts.isNamedImports(bindings)) continue;
    for (const el of bindings.elements) bindName(names, el);
  }
  return names;
}

/** True for `import … from "omkit"`. */
function isOmkitImport(stmt: ts.Statement): stmt is ts.ImportDeclaration {
  return (
    ts.isImportDeclaration(stmt) &&
    ts.isStringLiteral(stmt.moduleSpecifier) &&
    stmt.moduleSpecifier.text === "omkit"
  );
}

/** Record the local binding for an imported `om` / `action` specifier. */
function bindName(names: OmkitNames, el: ts.ImportSpecifier): void {
  const imported = (el.propertyName ?? el.name).text;
  if (imported === "om") names.om = el.name.text;
  else if (imported === "action") names.action = el.name.text;
}

/**
 * Walk a builder chain (`action("x").emits<…>().ref<…>().run(fn)`) from the outer call down to
 * the base `action("name")` call, noting whether `.ref` / `.emits` appear. Returns undefined
 * when the chain is not rooted in the local `action` binding with a string-literal name.
 */
function actionChain(
  expr: ts.Node,
  actionName: string | undefined
): { name: string; ref: boolean; emits: boolean } | undefined {
  if (actionName === undefined) return undefined;
  let ref = false;
  let emits = false;
  let node: ts.Node = expr;
  while (ts.isCallExpression(node)) {
    if (ts.isPropertyAccessExpression(node.expression)) {
      const method = node.expression.name.text;
      if (method === "ref") ref = true;
      if (method === "emits") emits = true;
      node = node.expression.expression;
      continue;
    }
    if (ts.isIdentifier(node.expression) && node.expression.text === actionName) {
      const arg = node.arguments[0];
      if (arg && ts.isStringLiteralLike(arg)) return { name: arg.text, ref, emits };
    }
    return undefined;
  }
  return undefined;
}

function isExported(stmt: ts.VariableStatement): boolean {
  return Boolean(stmt.modifiers?.some((m) => m.kind === ts.SyntaxKind.ExportKeyword));
}

function lineOf(sf: ts.SourceFile, node: ts.Node): number {
  return sf.getLineAndCharacterOfPosition(node.getStart(sf)).line + 1;
}
