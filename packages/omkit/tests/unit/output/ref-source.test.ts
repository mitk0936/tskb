import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import ts from "typescript";
import { refTarget, sourceCache, type Sources } from "../../../src/output/writers/refSource.ts";

let dir: string;
/** A fresh parse cache per test, as each finalize gets its own. */
let src: Sources;
beforeEach(() => {
  src = sourceCache(ts);
});

/** Write `files` (path → text) under the temp project. */
function write(files: Record<string, string>): void {
  for (const [rel, text] of Object.entries(files)) {
    const file = path.join(dir, rel);
    fs.mkdirSync(path.dirname(file), { recursive: true });
    fs.writeFileSync(file, text);
  }
}
const at = (rel: string, line: number) => `${path.join(dir, rel)}:${line}`;

beforeAll(() => {
  dir = fs.realpathSync.native(fs.mkdtempSync(path.join(os.tmpdir(), "omkit-refsrc-")));
  write({
    "app/intent.ts": [
      "export interface Intent { name: string }",
      "",
      "export function resolveIntent(t: string): Intent {",
      "  return { name: t };",
      "}",
      "export class Cart {}",
      "export const applyTax = (n: number) => n * 1.2;",
    ].join("\n"),
    "app/index.ts":
      'export { resolveIntent as resolve } from "./intent.ts";\nexport * from "./intent.ts";\n',
    // a built file and its source, as in a workspace package
    "pkg/dist/core/run.js": "export function runIt() {}\n",
    "pkg/src/core/run.ts": "// source\n\nexport function runIt(): void {}\n",
    // a bare package resolved through node_modules + exports
    "node_modules/kit/package.json": JSON.stringify({
      name: "kit",
      exports: { ".": { import: "./dist/index.js" }, "./sub": { import: "./dist/sub.js" } },
    }),
    "node_modules/kit/dist/index.js": 'export { boot } from "./boot.js";\n',
    "node_modules/kit/dist/boot.js": "\nexport function boot() {}\n",
    "node_modules/kit/dist/sub.js": "export const sub = 1;\n",
    "app/tree.ts": [
      'import { action } from "omkit";',
      "export class Tree {",
      "  launch(): void {}",
      "  get size(): number { return 0; }",
      "  static make(): Tree { return new Tree(); }",
      "  handler = () => 1;",
      "}",
      'export const hello = action("hello").describe({ summary: "hi" }).run(() => {});',
      "export let counter = 0;",
      "export function placeOrder(): void {}", // 10
      "export class Repo {",
      "  insert(): void {}",
      "}",
      "/**",
      " * Writes the order. Then returns.", // 15
      " * @param nothing",
      " */",
      "export function writeOrder(): void {}",
      "export class Tracker {",
      "  private record: Repo | undefined;", // 20
      "}",
    ].join("\n"),
    "app/ports.ts": [
      "/** Where orders are kept. */",
      "export interface Store {",
      "  name: string;",
      "  save(order: string): void;",
      "}", // 5
      "export type Shape = { kind: string };",
      "export enum Mode { A, B }",
    ].join("\n"),
    // a declaration-only module: types in nested namespaces, keyed by quoted names
    "app/client.d.ts": [
      "export declare namespace Client {",
      "  export namespace Hooks {",
      "    export interface Messages {",
      '      "orders.save": { id: string };', // 4
      "    }",
      "    export interface Config {",
      "      handler(msg: unknown): void;", // 7
      "    }",
      "  }",
      "}",
    ].join("\n"),
    // default exports that are values: a named instance, an inline one, a typed one, a re-export
    "app/boot.ts": [
      "class Boot {",
      "  private async start(): Promise<void> {}", // 2
      "}",
      "const boot = new Boot();",
      "export default boot;",
    ].join("\n"),
    "app/inline.ts": [
      'import { Tree } from "./tree.ts";',
      "export default new Tree();", // 2
    ].join("\n"),
    "app/typed.ts": [
      'import type { Store } from "./ports.ts";',
      "declare function make(): Store;",
      "const store: Store = make();",
      "export { store as default };",
    ].join("\n"),
    "app/relay.ts": 'import boot from "./boot.ts";\nexport default boot;\n',
    "views/defaults.ts": [
      'import { Code } from "omkit/maps";',
      'import type * as bootModule from "../app/boot.ts";',
      'import type * as inlineModule from "../app/inline.ts";',
      'import type typed from "../app/typed.ts";',
      'import type relay from "../app/relay.ts";', // 5
      "type Boot = typeof bootModule.default.default;",
      'export const a = Code<Boot["start"]>("a");',
      'export const b = Code<(typeof bootModule.default)["start"]>("b");',
      'export const c = Code<typeof bootModule.default>("c");',
      'export const d = Code<(typeof inlineModule.default.default)["launch"]>("d");', // 10
      'export const e = Code<typeof inlineModule.default>("e");',
      'export const f = Code<(typeof typed)["save"]>("f");',
      'export const g = Code<(typeof relay)["start"]>("g");',
      'export const h = Code<Boot["missing"]>("h");',
    ].join("\n"),
    "app/ha.ts": "export function handler(): void {}\n",
    "app/hb.ts": "\nexport function handler(): void {}\n",
    "desktop/app/rooted.ts": "export class Rooted { run(): void {} }\n",
    "views/nodes.ts": [
      'import { Code, Concept } from "omkit/maps";',
      'import { resolveIntent as resolveFn, Cart } from "../app/intent.ts";',
      'import * as tax from "../app/intent.ts";',
      'import { resolve } from "../app/index.ts";',
      'import { runIt } from "../pkg/dist/core/run.js";',
      'import { boot } from "kit";',
      'import { sub } from "kit/sub";',
      "function local() {}",
      "",
      'export const a = Code<typeof resolveFn>("a");', // 10
      'export const b = Code<typeof Cart>("b");',
      'export const c = Code<typeof tax.applyTax>("c");',
      'export const d = Code<typeof tax>("d");',
      'export const e = Code<typeof resolve>("e");',
      'export const f = Code<typeof runIt>("f");', // 15
      'export const g = Code<typeof boot>("g");',
      'export const h = Code<typeof sub>("h");',
      'export const i = Code<typeof local>("i");',
      "export const j = Code<typeof resolveFn>(",
      '  "j",', // 20
      '  { desc: "spread" },',
      ");",
      'export const k = Concept("k", { type: "storage" });',
      'export const l = Code<ReturnType<typeof local>>("l");',
      'import { Tree, hello, counter } from "../app/tree.ts";', // 25
      'export const m = Code<Tree["launch"]>("m");',
      'export const n = Code<typeof Tree.make>("n");',
      'export const o = Code<Tree["size"]>("o");',
      'export const p = Code<typeof hello>("p");',
      'export const q = Code<typeof counter>("q");', // 30
      'export const r = Code<Tree["missing"]>("r");',
      'export const s = Code<Tree["handler"]>("s");',
    ].join("\n"),
    "views/types.ts": [
      'import { Code } from "omkit/maps";',
      'import type { Tree } from "../app/tree.ts";',
      'import type * as tax from "../app/intent.ts";',
      'import { type Repo, placeOrder } from "../app/tree.ts";',
      'export const a = Code<Tree["launch"]>("a");', // 5
      'export const b = Code<typeof Tree.prototype.launch>("b");',
      'export const c = Code<typeof tax.applyTax>("c");',
      'export const d = Code<typeof import("../app/tree.ts").Tree.make>("d");',
      'export const e = Code<InstanceType<typeof Repo>["insert"]>("e");',
      'export const f = Code<typeof import("../app/intent.ts")>("f");', // 10
      'export const g = Code<Tree>("g");',
      'export const h = Code<typeof placeOrder>("h");',
      'export const i = Code<"literal">("i");',
      'export const j = Code<Tree["missing"]>("j");',
      'type Launch = typeof import("../app/tree.ts").Tree.prototype.launch;', // 15
      "type Insert = InstanceType<typeof Repo>['insert'];",
      'export const k = Code<Launch>("k");',
      'export const l = Code<Insert>("l");',
      'import type { Rooted } from "desktop/app/rooted.ts";',
      'export const m = Code<Rooted["run"]>("m");',
      'import type { Store, Shape } from "../app/ports.ts";', // 21
      'export const n = Code<Store>("n");',
      'export const o = Code<Store["save"]>("o");',
      'export const p = Code<Store["name"]>("p");',
      'export const q = Code<Shape>("q");', // 25
      'import type { Intent } from "../app/index.ts";',
      'export const r = Code<Intent>("r");',
      'import { Mode } from "../app/ports.ts";',
      'export const s = Code<typeof Mode>("s");',
      'import type { Client } from "../app/client.js";', // 30
      "type Messages = Client.Hooks.Messages;",
      'export const t = Code<Messages["orders.save"]>("t");',
      'export const u = Code<Client.Hooks.Config["handler"]>("u");',
      'export const v = Code<Client.Hooks.Messages>("v");',
      'import type { Tracker } from "../app/tree.ts";', // 35
      'export const w = Code<Tracker["record"]>("w");',
    ].join("\n"),
  });
});
afterAll(() => fs.rmSync(dir, { recursive: true, force: true }));

describe("refTarget sites (Code<typeof …>)", () => {
  const from = (line: number) => refTarget(src, at("views/nodes.ts", line))?.site;

  it("follows a renamed named import to the function's declaration", () => {
    expect(from(10)).toBe(at("app/intent.ts", 3));
  });

  it("finds a class", () => {
    expect(from(11)).toBe(at("app/intent.ts", 6));
  });

  it("looks a namespace member up in its module", () => {
    expect(from(12)).toBe(at("app/intent.ts", 7));
  });

  it("points a whole namespace at its module's first line", () => {
    expect(from(13)).toBe(at("app/intent.ts", 1));
  });

  it("follows a renaming re-export through a barrel", () => {
    expect(from(14)).toBe(at("app/index.ts", 1).replace(/index\.ts:1$/, "intent.ts:3"));
  });

  it("maps a built dist file back to its source", () => {
    expect(from(15)).toBe(at("pkg/src/core/run.ts", 3));
  });

  it("resolves a bare package through node_modules and its exports", () => {
    expect(from(16)).toBe(at("node_modules/kit/dist/boot.js", 2));
    expect(from(17)).toBe(at("node_modules/kit/dist/sub.js", 1));
  });

  it("finds a declaration in the node's own file", () => {
    expect(from(18)).toBe(at("views/nodes.ts", 8));
  });

  it("reads a call spread over several lines from the line it starts on", () => {
    expect(from(19)).toBe(at("app/intent.ts", 3));
  });

  it("gives undefined when there is nothing to follow", () => {
    expect(from(23)).toBeUndefined(); // a concept: no type argument
    expect(from(24)).toBeUndefined(); // a computed type
    expect(refTarget(src, at("views/missing.ts", 1))).toBeUndefined();
    expect(refTarget(src, "not a site")).toBeUndefined();
  });
});

describe("refTarget", () => {
  const of = (line: number) => refTarget(src, at("views/nodes.ts", line));
  const tree = () => path.join(dir, "app", "tree.ts");

  it("says what a declaration is", () => {
    expect(of(10)).toMatchObject({ symbol: "resolveIntent", symbolKind: "function" });
    expect(of(11)).toMatchObject({ symbol: "Cart", symbolKind: "class" });
    expect(of(12)).toMatchObject({ symbol: "applyTax", symbolKind: "function" }); // an arrow const
    expect(of(17)).toMatchObject({ symbol: "sub", symbolKind: "const" });
    expect(of(29)).toMatchObject({ symbol: "hello", symbolKind: "action" });
    expect(of(30)).toMatchObject({ symbol: "counter", symbolKind: "variable" });
  });

  it("carries the declaring file and line alongside the site", () => {
    const t = of(10)!;
    expect(t.file).toBe(path.join(dir, "app", "intent.ts"));
    expect(t.line).toBe(3);
    expect(t.site).toBe(`${t.file}:3`);
  });

  it("names a whole namespace as its module", () => {
    expect(of(13)).toMatchObject({ symbol: "intent.ts", symbolKind: "module", line: 1 });
  });

  it('follows Cls["member"] to the member, under its class', () => {
    expect(of(26)).toEqual({
      site: `${tree()}:3`,
      file: tree(),
      line: 3,
      symbol: "launch",
      symbolKind: "method",
      container: "Tree",
    });
    expect(of(28)).toMatchObject({ symbol: "size", symbolKind: "getter", container: "Tree" });
    expect(of(32)).toMatchObject({ symbol: "handler", symbolKind: "method", container: "Tree" });
  });

  it("follows a static member read off the class", () => {
    expect(of(27)).toMatchObject({ symbol: "make", symbolKind: "method", line: 5 });
  });

  it("gives undefined for a member the class does not declare", () => {
    expect(of(31)).toBeUndefined();
  });
});

describe("refTarget from a type argument", () => {
  const of = (line: number) => refTarget(src, at("views/types.ts", line));
  const tree = () => path.join(dir, "app", "tree.ts");

  it("follows an import type to a class member named by an indexed access", () => {
    expect(of(5)).toMatchObject({ file: tree(), line: 3, symbol: "launch", container: "Tree" });
  });

  it("follows a private field that may be undefined to its declaration", () => {
    expect(of(36)).toMatchObject({
      file: tree(),
      line: 20,
      symbol: "record",
      container: "Tracker",
    });
  });

  it("follows typeof queries, through a type-only namespace too", () => {
    expect(of(6)).toMatchObject({ symbol: "launch", container: "Tree" });
    expect(of(7)).toMatchObject({ symbol: "applyTax", file: path.join(dir, "app", "intent.ts") });
  });

  it("resolves an inline import() type without any import statement", () => {
    expect(of(8)).toMatchObject({ symbol: "make", container: "Tree", line: 5 });
    expect(of(10)).toMatchObject({ symbol: "intent.ts", symbolKind: "module" });
  });

  it("unwraps InstanceType and follows an inline `type` specifier", () => {
    expect(of(9)).toMatchObject({ symbol: "insert", container: "Repo", line: 12 });
  });

  it("names an interface by its type reference, with its doc", () => {
    const ports = path.join(dir, "app", "ports.ts");
    expect(of(22)).toMatchObject({
      file: ports,
      line: 2,
      symbol: "Store",
      symbolKind: "interface",
      doc: "Where orders are kept.",
    });
  });

  it('follows Iface["member"] to the interface\'s method or property', () => {
    expect(of(23)).toMatchObject({
      line: 4,
      symbol: "save",
      symbolKind: "method",
      container: "Store",
    });
    expect(of(24)).toMatchObject({
      line: 3,
      symbol: "name",
      symbolKind: "property",
      container: "Store",
    });
  });

  it("names an imported type alias and an enum", () => {
    expect(of(25)).toMatchObject({ line: 6, symbol: "Shape", symbolKind: "type" });
    expect(of(29)).toMatchObject({ line: 7, symbol: "Mode", symbolKind: "enum" });
  });

  it("follows an interface through export *", () => {
    expect(of(27)).toMatchObject({
      file: path.join(dir, "app", "intent.ts"),
      line: 1,
      symbol: "Intent",
      symbolKind: "interface",
    });
  });

  it("reads a declaration-only module (.d.ts) into its nested namespaces", () => {
    const dts = path.join(dir, "app", "client.d.ts");
    expect(of(34)).toMatchObject({
      file: dts,
      line: 3,
      symbol: "Messages",
      symbolKind: "interface",
    });
    expect(of(33)).toMatchObject({
      line: 7,
      symbol: "handler",
      symbolKind: "method",
      container: "Config",
    });
  });

  it("follows a quoted member through a same-file alias of a namespaced interface", () => {
    expect(of(32)).toMatchObject({
      file: path.join(dir, "app", "client.d.ts"),
      line: 4,
      symbol: "orders.save",
      symbolKind: "property",
      container: "Messages",
    });
  });

  it("names a class by its type reference", () => {
    expect(of(11)).toMatchObject({ symbol: "Tree", symbolKind: "class", line: 2 });
  });

  it("reads through a type alias declared in the same file", () => {
    expect(of(17)).toMatchObject({ symbol: "launch", container: "Tree", line: 3 });
    expect(of(18)).toMatchObject({ symbol: "insert", container: "Repo", line: 12 });
  });

  it("resolves source imports rooted at an ancestor baseUrl", () => {
    expect(of(20)).toMatchObject({
      file: path.join(dir, "desktop", "app", "rooted.ts"),
      symbol: "run",
      container: "Rooted",
      line: 1,
    });
  });

  it("follows typeof a value import, and gives undefined for a type that names no code", () => {
    expect(of(12)).toMatchObject({ symbol: "placeOrder", line: 10 });
    expect(of(13)).toBeUndefined();
    expect(of(14)).toBeUndefined();
  });
});

describe("refTarget default exports that are values", () => {
  const of = (line: number) => refTarget(src, at("views/defaults.ts", line));
  const start = () => ({ site: at("app/boot.ts", 2), symbol: "start", container: "Boot" });

  it("reads a member of a default-exported instance off its class", () => {
    expect(of(8)).toMatchObject({ ...start(), symbolKind: "method" });
  });

  it("reads `module.default.default`, a CommonJS default export, as the default export", () => {
    expect(of(7)).toMatchObject(start());
  });

  it("names the instance itself by its declaration", () => {
    expect(of(9)).toMatchObject({ site: at("app/boot.ts", 4), symbol: "boot" });
  });

  it("follows `export default new Cls()` to the class, imported or not", () => {
    expect(of(10)).toMatchObject({
      site: at("app/tree.ts", 3),
      symbol: "launch",
      container: "Tree",
    });
    expect(of(11)).toMatchObject({ site: at("app/inline.ts", 2), symbol: "inline.ts" });
  });

  it("reads a member off a value's declared type", () => {
    expect(of(12)).toMatchObject({ symbol: "save", container: "Store" });
  });

  it("follows a default import that is exported again", () => {
    expect(of(13)).toMatchObject(start());
  });

  it("gives undefined for a member the instance's class does not declare", () => {
    expect(of(14)).toBeUndefined();
  });
});
