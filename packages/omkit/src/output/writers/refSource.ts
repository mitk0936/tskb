import { existsSync, readFileSync, realpathSync } from "node:fs";
import path from "node:path";
import type { NodeCode } from "../../foundation/evidence.ts";

type TS = typeof import("typescript");
type Node = import("typescript").Node;
type SourceFile = import("typescript").SourceFile;

/**
 * The parser, and the files it has parsed so far: one per {@link sourceCache} call, so a file is
 * read once per finalize however many nodes look into it, and never goes stale across runs.
 */
export interface Sources {
  readonly ts: TS;
  /** `file` parsed, or `undefined` when it cannot be read. */
  parse(file: string): SourceFile | undefined;
}

/** A fresh {@link Sources}: every file parsed at most once for as long as it is kept. */
export function sourceCache(ts: TS): Sources {
  const parsed = new Map<string, SourceFile | undefined>();
  return {
    ts,
    parse(file) {
      if (!parsed.has(file)) parsed.set(file, parse(ts, file));
      return parsed.get(file);
    },
  };
}

/** How many re-export hops to follow (`export { x } from "./y"`) before giving up. */
const MAX_HOPS = 8;

/**
 * A declaration found: the module it is in, and the declaring statement — or no statement, for
 * a whole module (`typeof import("…")`). `container` is the class a member is read from.
 * `byDefault` marks what a module exports as its default.
 */
interface Found {
  readonly file: string;
  readonly sf: SourceFile;
  readonly decl?: Node;
  readonly name: string;
  readonly container?: string;
  readonly byDefault?: boolean;
}

/** Code as it was found: what the run records of it, and what only its {@link patternOf} reads. */
export interface FoundCode extends NodeCode {
  /** Set for a value that holds a collection: a `Map`, a `Set`, an array or a `Record`. */
  readonly collection?: true;
}

/**
 * The code a `Code<T>(…)` landmark names: read statically from the type argument of the call at
 * `site` (which the landmark recorded), the way an editor's go-to-definition would, and followed
 * through imports, re-exports and barrels to the declaration. A built file (`…/dist/x.js`) is
 * mapped back to its source (`…/src/x.ts`) when that exists, so the code shown is what was
 * written. See {@link typeArgumentTarget} for the type forms it reads.
 *
 * Best effort: anything it cannot follow (a computed key, a package it cannot find) gives
 * `undefined`, and the report shows the landmark's own call instead.
 */
export function refTarget(src: Sources, site: string): FoundCode | undefined {
  const at = siteOf(src, site);
  if (!at) return undefined;
  const found = typeArgumentTarget(src, at.sf, at.file, at.line);
  return found ? describe(src.ts, found) : undefined;
}

/**
 * The code a landmark names by its type argument — `Code<typeof fn>(…)`, `Code<Cls["method"]>(…)`,
 * `Code<typeof import("./m").Cls.prototype.method>(…)` — so code that must not be loaded (an
 * `import type` of another runtime's module) still resolves.
 * The first type argument of the call whose callee starts on `line` that names code wins.
 */
function typeArgumentTarget(
  src: Sources,
  sf: SourceFile,
  file: string,
  line: number
): Found | undefined {
  const { ts } = src;
  let found: Found | undefined;
  const visit = (node: Node): void => {
    if (found) return;
    if (ts.isCallExpression(node) && node.typeArguments && lineOf(sf, node.expression) === line) {
      for (const t of node.typeArguments) {
        found = typeTarget(src, sf, file, t);
        if (found) return;
      }
    }
    ts.forEachChild(node, visit);
  };
  visit(sf);
  return found;
}

/**
 * The declaration type `t` names: `Cls` / `ns.fn`, `typeof x.y`, `Cls["member"]`,
 * `InstanceType<typeof Cls>["member"]`, or `import("./m").Cls` (with `typeof`, too). Anything
 * else — a literal, a union, a computed key — gives `undefined`.
 */
function typeTarget(
  src: Sources,
  sf: SourceFile,
  file: string,
  t: import("typescript").TypeNode
): Found | undefined {
  const { ts } = src;
  if (ts.isParenthesizedTypeNode(t)) return typeTarget(src, sf, file, t.type);
  if (ts.isTypeReferenceNode(t)) return referenceTarget(src, sf, file, t);
  if (ts.isTypeQueryNode(t)) return follow(src, sf, file, entityChain(ts, t.exprName));
  if (ts.isIndexedAccessTypeNode(t)) return indexedTarget(src, sf, file, t);
  if (ts.isImportTypeNode(t)) return importTypeTarget(src, file, t);
  return undefined;
}

/** `Cls` / `ns.Cls`, a same-file alias, or `InstanceType<X>` read as `X`. */
function referenceTarget(
  src: Sources,
  sf: SourceFile,
  file: string,
  t: import("typescript").TypeReferenceNode
): Found | undefined {
  const chain = entityChain(src.ts, t.typeName);
  const inner = t.typeArguments?.[0];
  if (chain.length === 1 && chain[0] === "InstanceType" && inner) {
    return typeTarget(src, sf, file, inner);
  }
  // a same-file alias is read through to what it names; one that names nothing we follow (an
  // object type, a union) is itself the declaration
  const alias = chain.length === 1 ? typeAliasIn(src.ts, sf, chain[0]) : undefined;
  return (alias && typeTarget(src, sf, file, alias)) || follow(src, sf, file, chain);
}

/** `X["member"]`: `member` read off whatever `X` names. */
function indexedTarget(
  src: Sources,
  sf: SourceFile,
  file: string,
  t: import("typescript").IndexedAccessTypeNode
): Found | undefined {
  const { ts } = src;
  const key = t.indexType;
  if (!ts.isLiteralTypeNode(key) || !ts.isStringLiteral(key.literal)) return undefined;
  const owner = typeTarget(src, sf, file, t.objectType);
  return owner && member(src, owner, key.literal.text);
}

/** `import("./m")` as the module, then each name of its qualifier read off it in turn. */
function importTypeTarget(
  src: Sources,
  file: string,
  t: import("typescript").ImportTypeNode
): Found | undefined {
  const { ts } = src;
  const arg = t.argument;
  if (!ts.isLiteralTypeNode(arg) || !ts.isStringLiteral(arg.literal)) return undefined;
  const target = resolveModule(file, arg.literal.text);
  const msf = target && src.parse(target);
  if (!target || !msf) return undefined;
  const chain = t.qualifier ? entityChain(ts, t.qualifier) : [];
  return chain.reduce<Found | undefined>((at, name) => (at ? member(src, at, name) : undefined), {
    file: target,
    sf: msf,
    name: "*",
  });
}

/**
 * What a top-level, non-generic `type name = …` in `sf` aliases, so `Code<Restore>(…)` reads
 * through `type Restore = typeof import("…").Cls.prototype.restore`.
 */
function typeAliasIn(
  ts: TS,
  sf: SourceFile,
  name: string
): import("typescript").TypeNode | undefined {
  const s = sf.statements.find(
    (st): st is import("typescript").TypeAliasDeclaration =>
      ts.isTypeAliasDeclaration(st) && st.name.text === name && !st.typeParameters
  );
  return s?.type;
}

/** `a.b.c` in a type position as `["a", "b", "c"]` — `prototype` dropped. */
function entityChain(ts: TS, name: import("typescript").EntityName): string[] {
  if (ts.isIdentifier(name)) return [name.text];
  const left = entityChain(ts, name.left);
  return name.right.text === "prototype" ? left : [...left, name.right.text];
}

/** A `file:line` site's file, parsed, and its line. */
function siteOf(
  src: Sources,
  site: string
): { file: string; sf: SourceFile; line: number } | undefined {
  const m = /^(.*):(\d+)$/.exec(site);
  if (!m) return undefined;
  const sf = src.parse(m[1]!);
  return sf ? { file: m[1]!, sf, line: Number(m[2]) } : undefined;
}

/** Follow `chain` from the top of `sf`: its head's binding, then each member in turn. */
function follow(src: Sources, sf: SourceFile, file: string, chain: string[]): Found | undefined {
  const [head, ...rest] = chain;
  const b = binding(src, sf, file, head!);
  if (!b) return undefined;
  return rest.reduce<Found | undefined>(
    (at, name) => (at ? member(src, at, name) : undefined),
    b.kind === "import" ? exported(src, b.file, b.name) : b.found
  );
}

function parse(ts: TS, file: string): SourceFile | undefined {
  try {
    return ts.createSourceFile(file, readFileSync(file, "utf8"), ts.ScriptTarget.Latest, true);
  } catch {
    return undefined;
  }
}

const lineOf = (sf: SourceFile, node: Node): number =>
  sf.getLineAndCharacterOfPosition(node.getStart(sf)).line + 1;

type Binding = { kind: "found"; found: Found } | { kind: "import"; file: string; name: string };

/**
 * What `name` is bound to at the top of `sf` (read from `file`): a declaration here, or an
 * import. Sites use `file` as given — TypeScript rewrites `sf.fileName` with forward slashes,
 * and every site the report keys on must keep one spelling.
 */
function binding(src: Sources, sf: SourceFile, file: string, name: string): Binding | undefined {
  const local = declarationIn(src.ts, sf, name);
  if (local) return { kind: "found", found: { file, sf, decl: local, name } };
  for (const s of sf.statements) {
    const imported = importBinding(src, s, file, name);
    if (imported !== null) return imported;
  }
  return undefined;
}

/**
 * How import statement `s` binds `name`: `null` when it does not bind it at all (keep looking),
 * `undefined` when it does but its module cannot be found.
 */
function importBinding(
  src: Sources,
  s: Node,
  file: string,
  name: string
): Binding | undefined | null {
  const { ts } = src;
  if (!ts.isImportDeclaration(s) || !ts.isStringLiteral(s.moduleSpecifier)) return null;
  const clause = s.importClause;
  // `import type` binds too: a type argument names code through it without loading the module.
  if (!clause) return null;
  const imported = importedName(ts, clause, name);
  if (imported === undefined) return null;
  const target = resolveModule(file, s.moduleSpecifier.text);
  if (!target) return undefined;
  if (imported !== "*") return { kind: "import", file: target, name: imported };
  const msf = src.parse(target);
  return msf ? { kind: "found", found: { file: target, sf: msf, name: "*" } } : undefined;
}

/** The exported name `clause` imports as `name` — `*` for a namespace, `default` for a default. */
function importedName(
  ts: TS,
  clause: import("typescript").ImportClause,
  name: string
): string | undefined {
  if (clause.name?.text === name) return "default";
  const nb = clause.namedBindings;
  if (!nb) return undefined;
  if (ts.isNamespaceImport(nb)) return nb.name.text === name ? "*" : undefined;
  const el = nb.elements.find((e) => e.name.text === name);
  return el ? (el.propertyName ?? el.name).text : undefined;
}

/** A top-level function, class, or variable declared in `sf` under `name`. */
function declarationIn(ts: TS, sf: SourceFile, name: string): Node | undefined {
  return declarationAmong(ts, sf.statements, name);
}

/** The statement among `statements` that declares `name`: a named declaration or a variable. */
function declarationAmong(
  ts: TS,
  statements: readonly import("typescript").Statement[],
  name: string
): Node | undefined {
  return statements.find((s) => {
    if (isNamedDeclaration(ts, s)) return s.name?.text === name;
    if (!ts.isVariableStatement(s)) return false;
    return s.declarationList.declarations.some(
      (d) => ts.isIdentifier(d.name) && d.name.text === name
    );
  });
}

/** A declaration that names itself: a function, class, interface, type alias or enum. */
function isNamedDeclaration(
  ts: TS,
  s: Node
): s is
  | import("typescript").FunctionDeclaration
  | import("typescript").ClassDeclaration
  | import("typescript").InterfaceDeclaration
  | import("typescript").TypeAliasDeclaration
  | import("typescript").EnumDeclaration
  | import("typescript").ModuleDeclaration {
  return (
    ts.isFunctionDeclaration(s) ||
    ts.isClassDeclaration(s) ||
    ts.isInterfaceDeclaration(s) ||
    ts.isTypeAliasDeclaration(s) ||
    ts.isEnumDeclaration(s) ||
    ts.isModuleDeclaration(s)
  );
}

/** `export default function …` / `class …` / `interface …` in `sf`. */
function defaultDeclaration(ts: TS, sf: SourceFile): Node | undefined {
  return sf.statements.find(
    (s) =>
      (ts.isFunctionDeclaration(s) || ts.isClassDeclaration(s) || ts.isInterfaceDeclaration(s)) &&
      !!s.modifiers?.some((mod) => mod.kind === ts.SyntaxKind.DefaultKeyword)
  );
}

/** The name a declaration gives itself, if any. */
function declaredName(ts: TS, decl: Node): string | undefined {
  return isNamedDeclaration(ts, decl) ? decl.name?.text : undefined;
}

/** A member's own name, plain (`save`) or quoted (`"orders.save"`). */
function memberName(ts: TS, el: Node): string | undefined {
  const n = (el as import("typescript").NamedDeclaration).name;
  return n && (ts.isIdentifier(n) || ts.isStringLiteral(n) || ts.isNumericLiteral(n))
    ? n.text
    : undefined;
}

/** The members `name` can be read off: a class's, an interface's, or an object type alias's. */
function membersOf(ts: TS, decl: Node): readonly import("typescript").Node[] | undefined {
  if (ts.isClassDeclaration(decl) || ts.isInterfaceDeclaration(decl)) return decl.members;
  if (ts.isTypeAliasDeclaration(decl) && ts.isTypeLiteralNode(decl.type)) return decl.type.members;
  return undefined;
}

/** `export default <expression>` in `sf`. */
function defaultExpression(
  ts: TS,
  sf: SourceFile
): import("typescript").ExportAssignment | undefined {
  return sf.statements.find(
    (s): s is import("typescript").ExportAssignment => ts.isExportAssignment(s) && !s.isExportEquals
  );
}

/** What a declaration of a value holds: its declared type, if it has one, and its value. */
function valueOf(
  ts: TS,
  decl: Node,
  name: string
): { type?: import("typescript").TypeNode; init?: import("typescript").Expression } | undefined {
  if (ts.isExportAssignment(decl)) return { init: decl.expression };
  if (!ts.isVariableStatement(decl)) return undefined;
  const d = decl.declarationList.declarations.find(
    (x) => ts.isIdentifier(x.name) && x.name.text === name
  );
  return d && { type: d.type, init: d.initializer };
}

/** The type of the value `at` declares: the type it is given, or `Cls` for `new Cls(…)`. */
function valueType(src: Sources, at: Found): Found | undefined {
  const { ts } = src;
  const value = at.decl && valueOf(ts, at.decl, at.name);
  if (!value) return undefined;
  if (value.type) return typeTarget(src, at.sf, at.file, value.type);
  if (!value.init || !ts.isNewExpression(value.init)) return undefined;
  const cls = value.init.expression;
  return ts.isIdentifier(cls) ? follow(src, at.sf, at.file, [cls.text]) : undefined;
}

/**
 * `name` read off `at`: an export of a module, or a member of a class or interface — or of the
 * one a value is an instance of. `default` read off a default export is that export again: a
 * module that imports CommonJS sees its default as `module.default.default`.
 */
function member(src: Sources, at: Found, name: string): Found | undefined {
  const { ts } = src;
  if (!at.decl) return exported(src, at.file, name);
  if (name === "default" && at.byDefault) return at;
  // a namespace: what its block declares (`namespace A.B {}` nests B as A's body)
  if (ts.isModuleDeclaration(at.decl)) {
    const body = at.decl.body;
    const inner =
      body && ts.isModuleBlock(body)
        ? declarationAmong(ts, body.statements, name)
        : body && ts.isModuleDeclaration(body) && body.name.text === name
          ? body
          : undefined;
    return inner ? { file: at.file, sf: at.sf, decl: inner, name } : undefined;
  }
  const type = valueType(src, at);
  if (type) return member(src, type, name);
  const members = membersOf(ts, at.decl);
  const m = members?.find((el) => memberName(ts, el) === name);
  return m ? { file: at.file, sf: at.sf, decl: m, name, container: at.name } : undefined;
}

/** What `file` exports as `name`, marked when that is its default export. */
function exported(src: Sources, file: string, name: string): Found | undefined {
  const found = exportFound(src, file, name, 0);
  return found && name === "default" ? { ...found, byDefault: true } : found;
}

/** Where `file` exports `name` from — its own declaration, or wherever a re-export points. */
function exportFound(src: Sources, file: string, name: string, hops: number): Found | undefined {
  const { ts } = src;
  if (hops > MAX_HOPS) return undefined;
  const sf = src.parse(file);
  if (!sf) return undefined;
  const byDefault = name === "default" ? defaultDeclaration(ts, sf) : undefined;
  if (byDefault) return { file, sf, decl: byDefault, name: declaredName(ts, byDefault) ?? name };
  const expression = name === "default" ? defaultExpression(ts, sf) : undefined;
  if (expression) return defaultValue(src, sf, file, expression, hops);
  const own = declarationIn(ts, sf, name);
  if (own) return { file, sf, decl: own, name };
  for (const s of sf.statements) {
    if (!ts.isExportDeclaration(s)) continue;
    const found = reExportFound(src, sf, file, s, name, hops);
    if (found !== null) return found;
  }
  return undefined;
}

/** What `export default x` names: `x`'s own declaration, or the statement for any other value. */
function defaultValue(
  src: Sources,
  sf: SourceFile,
  file: string,
  s: import("typescript").ExportAssignment,
  hops: number
): Found | undefined {
  if (!src.ts.isIdentifier(s.expression)) return { file, sf, decl: s, name: "default" };
  return localFound(src, sf, file, s.expression.text, hops);
}

/** The declaration behind `name` as `sf` sees it: its own, or the one it imports. */
function localFound(
  src: Sources,
  sf: SourceFile,
  file: string,
  name: string,
  hops: number
): Found | undefined {
  const b = binding(src, sf, file, name);
  return b?.kind === "import" ? exportFound(src, b.file, b.name, hops + 1) : b?.found;
}

/**
 * Where export statement `s` sends `name`: `null` when it does not export it (keep looking).
 * Handles `export { a as b } from "./x"`, a local `export { a as b }`, and `export * from "./x"`.
 */
function reExportFound(
  src: Sources,
  sf: SourceFile,
  file: string,
  s: import("typescript").ExportDeclaration,
  name: string,
  hops: number
): Found | undefined | null {
  const { ts } = src;
  const from = exportSource(ts, file, s);
  if (!s.exportClause) return from ? (exportFound(src, from, name, hops + 1) ?? null) : null;
  if (!ts.isNamedExports(s.exportClause)) return null;
  const el = s.exportClause.elements.find((e) => e.name.text === name);
  if (!el) return null;
  const inner = (el.propertyName ?? el.name).text;
  if (from) return exportFound(src, from, inner, hops + 1);
  return localFound(src, sf, file, inner, hops);
}

/** The module an `export … from "./x"` names, resolved; `undefined` for a local export. */
function exportSource(
  ts: TS,
  file: string,
  s: import("typescript").ExportDeclaration
): string | undefined {
  const spec = s.moduleSpecifier;
  return spec && ts.isStringLiteral(spec) ? resolveModule(file, spec.text) : undefined;
}

/** A found declaration as the run records it: its site, and what kind of thing it is. */
function describe(ts: TS, f: Found): FoundCode {
  const line = f.decl ? lineOf(f.sf, f.decl) : 1;
  const symbol = f.decl ? f.name : path.basename(f.file);
  const doc = f.decl ? docSummary(ts, f.sf, f.decl) : undefined;
  return {
    site: `${f.file}:${line}`,
    file: f.file,
    line,
    symbol: symbol === "default" ? path.basename(f.file) : symbol,
    symbolKind: f.decl ? symbolKind(ts, f.decl, f.name) : "module",
    ...(f.container === undefined ? {} : { container: f.container }),
    ...(doc === undefined ? {} : { doc }),
    ...(f.decl && holdsCollection(ts, f.decl, f.name) ? { collection: true as const } : {}),
  };
}

const COLLECTIONS = /^(Readonly)?(Map|Set|Array)$|^Weak(Map|Set)$|^Record$/;

/** Whether a property, `const` or `let` holds a collection, by its type or by what it starts as. */
function holdsCollection(ts: TS, decl: Node, name: string): boolean {
  const { type, init } =
    ts.isPropertyDeclaration(decl) || ts.isPropertySignature(decl)
      ? { type: decl.type, init: ts.isPropertyDeclaration(decl) ? decl.initializer : undefined }
      : (valueOf(ts, decl, name) ?? {});
  const named = (n: Node) => ts.isIdentifier(n) && COLLECTIONS.test(n.text);
  const holds = (t: import("typescript").TypeNode): boolean =>
    ts.isUnionTypeNode(t)
      ? t.types.some(holds)
      : ts.isTypeOperatorNode(t) || ts.isParenthesizedTypeNode(t)
        ? holds(t.type)
        : ts.isArrayTypeNode(t) || (ts.isTypeReferenceNode(t) && named(t.typeName));
  if (type) return holds(type);
  return (
    !!init &&
    (ts.isArrayLiteralExpression(init) || (ts.isNewExpression(init) && named(init.expression)))
  );
}

/**
 * The first sentence of the `/** … *\/` comment right before `decl`, up to its first tag —
 * `Writes the order.` for `/** Writes the order. Then returns. *\/`.
 */
function docSummary(ts: TS, sf: SourceFile, decl: Node): string | undefined {
  const comments = ts.getLeadingCommentRanges(sf.text, decl.getFullStart()) ?? [];
  const last = comments[comments.length - 1];
  const text = last && sf.text.slice(last.pos, last.end);
  if (!text?.startsWith("/**")) return undefined;
  const lines = text
    .slice(3, -2)
    .split(/\r?\n/)
    .map((l) => l.replace(/^\s*\*?\s?/, ""));
  const tag = lines.findIndex((l) => l.startsWith("@"));
  const body = (tag < 0 ? lines : lines.slice(0, tag)).join(" ").replace(/\s+/g, " ").trim();
  const sentence = /^.*?[.!?](?=\s|$)/.exec(body)?.[0] ?? body;
  return sentence === "" ? undefined : sentence;
}

/**
 * `function`, `class`, `interface`, `type`, `enum`, `method`, `getter`, `property`, `const`,
 * `variable`, `action`, `om`.
 */
function symbolKind(ts: TS, decl: Node, name: string): string {
  if (ts.isFunctionDeclaration(decl)) return "function";
  if (ts.isClassDeclaration(decl)) return "class";
  if (ts.isInterfaceDeclaration(decl)) return "interface";
  if (ts.isTypeAliasDeclaration(decl)) return "type";
  if (ts.isEnumDeclaration(decl)) return "enum";
  if (ts.isModuleDeclaration(decl)) return "namespace";
  if (ts.isVariableStatement(decl) || ts.isExportAssignment(decl)) {
    return valueKind(ts, decl, name);
  }
  return memberKind(ts, decl);
}

/**
 * A class or interface member: `method` (an arrow-valued or function-typed property counts),
 * `getter`, or `property`.
 */
function memberKind(ts: TS, decl: Node): string {
  if (ts.isMethodDeclaration(decl) || ts.isMethodSignature(decl)) return "method";
  if (ts.isPropertySignature(decl)) {
    return decl.type && ts.isFunctionTypeNode(decl.type) ? "method" : "property";
  }
  if (ts.isGetAccessorDeclaration(decl) || ts.isSetAccessorDeclaration(decl)) return "getter";
  if (ts.isPropertyDeclaration(decl)) {
    return isFunctionLike(ts, decl.initializer) ? "method" : "property";
  }
  return "variable";
}

/**
 * A top-level `const`/`let`, or an `export default` value: by what it holds — a function, a
 * class, an action, an om.
 */
function valueKind(
  ts: TS,
  decl: import("typescript").VariableStatement | import("typescript").ExportAssignment,
  name: string
): string {
  const init = valueOf(ts, decl, name)?.init;
  if (isFunctionLike(ts, init)) return "function";
  if (init && ts.isClassExpression(init)) return "class";
  const factory = init ? chainRoot(ts, init) : undefined;
  if (factory === "action" || factory === "om") return factory;
  if (ts.isExportAssignment(decl)) return "const";
  return decl.declarationList.flags & ts.NodeFlags.Const ? "const" : "variable";
}

const isFunctionLike = (ts: TS, n: Node | undefined): boolean =>
  !!n && (ts.isArrowFunction(n) || ts.isFunctionExpression(n));

/** The function a call chain starts from: `action` for `action("x").describe(…).run(…)`. */
function chainRoot(ts: TS, n: Node): string | undefined {
  let cur: Node = n;
  for (;;) {
    if (ts.isCallExpression(cur)) cur = cur.expression;
    else if (ts.isPropertyAccessExpression(cur)) cur = cur.expression;
    else if (ts.isAwaitExpression(cur) || ts.isParenthesizedExpression(cur)) cur = cur.expression;
    else break;
  }
  return ts.isIdentifier(cur) ? cur.text : undefined;
}

/** A module specifier, as seen from `fromFile`, to a source file on disk — or `undefined`. */
function resolveModule(fromFile: string, spec: string): string | undefined {
  if (spec.startsWith(".")) {
    const target = path.resolve(path.dirname(fromFile), spec);
    return sourceFile(target);
  }
  const target = baseUrlEntry(fromFile, spec) ?? packageEntry(fromFile, spec);
  return target ? sourceFile(target) : undefined;
}

/** A source file rooted at an ancestor directory, as with `baseUrl: ".."` and `desktop/app/x`. */
function baseUrlEntry(fromFile: string, spec: string): string | undefined {
  for (let dir = path.dirname(fromFile); ; dir = path.dirname(dir)) {
    const target = sourceFile(path.resolve(dir, spec));
    if (target) return target;
    if (path.dirname(dir) === dir) return undefined;
  }
}

/** The file a bare specifier (`pkg`, `pkg/sub`) names: the nearest `node_modules/pkg` up from `fromFile`. */
function packageEntry(fromFile: string, spec: string): string | undefined {
  const parts = spec.split("/");
  const pkgName = spec.startsWith("@") ? parts.slice(0, 2).join("/") : parts[0]!;
  const sub = `.${spec.slice(pkgName.length)}`;
  for (let dir = path.dirname(fromFile); ; dir = path.dirname(dir)) {
    const pkgDir = path.join(dir, "node_modules", pkgName);
    // a workspace package is a symlink — report the real folder, the one an editor has open
    if (existsSync(path.join(pkgDir, "package.json"))) return entryOf(realpathSync(pkgDir), sub);
    if (path.dirname(dir) === dir) return undefined;
  }
}

/** The file package `pkgDir` serves for subpath `sub` (`.`, `./x`), read from its `exports`. */
function entryOf(pkgDir: string, sub: string): string | undefined {
  let pkg: { exports?: Record<string, unknown> | string; module?: string; main?: string };
  try {
    pkg = JSON.parse(readFileSync(path.join(pkgDir, "package.json"), "utf8"));
  } catch {
    return undefined;
  }
  const root = sub === ".";
  const exported =
    typeof pkg.exports === "string"
      ? root
        ? pkg.exports
        : undefined
      : pickTarget(pkg.exports?.[sub]);
  const rel = exported ?? (root ? (pkg.module ?? pkg.main) : undefined);
  return rel ? path.resolve(pkgDir, rel) : undefined;
}

function pickTarget(target: unknown): string | undefined {
  if (typeof target === "string") return target;
  if (target && typeof target === "object") {
    const t = target as Record<string, unknown>;
    return pickTarget(t.import ?? t.default ?? t.node ?? t.types);
  }
  return undefined;
}

/**
 * The source file behind `target`: a built `dist/…/x.js` (or `.d.ts`) mapped to its
 * `src/…/x.ts` when that exists, a `.js` specifier to its `.ts` sibling, and an
 * extensionless one to `x.ts` / `x/index.ts`. A module that only ships declarations
 * (`x.d.ts`) is read as last resort: the types are all there is to point at.
 */
function sourceFile(target: string): string | undefined {
  const stem = target.replace(/\.d\.ts$/, "").replace(/\.[cm]?[jt]sx?$/, "");
  const fromDist = stem.replace(/([\\/])dist([\\/])/, "$1src$2");
  const stems = fromDist === stem ? [stem] : [fromDist, stem];
  for (const s of stems)
    for (const ext of [".ts", ".tsx", ".mts", "/index.ts", ".js", ".mjs", ".d.ts", "/index.d.ts"])
      if (existsSync(s + ext)) return s + ext;
  return existsSync(target) ? target : undefined;
}
