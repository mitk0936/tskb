import { describe, it, expect } from "vitest";
import ts from "typescript";
import {
  outlineBody,
  importedNames,
  chainRoot,
  summaryOf,
  detailsOf,
} from "../../../src/client/outline.ts";

const parse = (src: string): ts.SourceFile =>
  ts.createSourceFile("t.ts", src, ts.ScriptTarget.ESNext, true);

/** Pull the function passed to `.run(...)` out of a parsed om chain. */
function bodyOf(sf: ts.SourceFile): ts.Node {
  let found: ts.Node | undefined;
  const visit = (n: ts.Node): void => {
    if (
      ts.isCallExpression(n) &&
      ts.isPropertyAccessExpression(n.expression) &&
      n.expression.name.text === "run" &&
      n.arguments[0]
    ) {
      found ??= n.arguments[0];
    }
    ts.forEachChild(n, visit);
  };
  visit(sf);
  if (!found) throw new Error("no .run(body) in source");
  return found;
}

const outline = (src: string): ReturnType<typeof outlineBody> => {
  const sf = parse(src);
  return outlineBody(bodyOf(sf), importedNames(sf));
};

describe("outlineBody", () => {
  it("lists imported calls in source order with their tags", () => {
    expect(
      outline(`
        import { command, healthcheck } from "omkit/actions";
        om("x").run(async () => {
          command("npm test", {}).tag("tskb:tests");
          await healthcheck({ url: "u" }).tag("gate").once("done");
        });
      `)
    ).toEqual([
      { name: "command", tag: "tskb:tests" },
      { name: "healthcheck", tag: "gate" },
    ]);
  });

  it("omits an untagged call's tag rather than inventing one", () => {
    expect(
      outline(`
        import { watchDir } from "omkit/actions";
        om("x").run(async () => { watchDir("."); });
      `)
    ).toEqual([{ name: "watchDir" }]);
  });

  it("ignores property-access calls and locally-declared functions", () => {
    expect(
      outline(`
        import path from "node:path";
        import { command } from "omkit/actions";
        function helper() {}
        om("x").run(async () => {
          path.resolve("a");
          console.log("hi");
          helper();
          command("go");
        });
      `)
    ).toEqual([{ name: "command" }]);
  });

  it("lists a conditional call unconditionally — the documented approximation", () => {
    expect(
      outline(`
        import { command } from "omkit/actions";
        om("x").run(async (_c, { flag }) => {
          if (flag) command("npm test").tag("tests");
        });
      `)
    ).toEqual([{ name: "command", tag: "tests" }]);
  });

  it("does not follow a module-level helper", () => {
    expect(
      outline(`
        import { prompt } from "omkit/actions";
        const ask = () => prompt({ kind: "choice" });
        om("x").run(async () => { await ask(); });
      `)
    ).toEqual([]);
  });

  it("de-duplicates an identical name and tag pair", () => {
    expect(
      outline(`
        import { command } from "omkit/actions";
        om("x").run(async () => { command("a").tag("t"); command("a").tag("t"); });
      `)
    ).toEqual([{ name: "command", tag: "t" }]);
  });

  it("keeps repeated calls apart when their tags differ", () => {
    expect(
      outline(`
        import { command } from "omkit/actions";
        om("x").run(async () => {
          command("a").tag("one");
          command("b").tag("two");
        });
      `)
    ).toEqual([
      { name: "command", tag: "one" },
      { name: "command", tag: "two" },
    ]);
  });

  it("does not attribute a sibling call's tag", () => {
    expect(
      outline(`
        import { browser, chromePage } from "omkit/actions";
        om("x").run(async () => {
          const c = await browser({}).tag("chrome").ref;
          await chromePage("E", await c, { url: "u" }).tag("page").ref;
        });
      `)
    ).toEqual([
      { name: "browser", tag: "chrome" },
      { name: "chromePage", tag: "page" },
    ]);
  });
});

describe("summaryOf", () => {
  /** The outermost call of the first statement's chain, resolved to its root. */
  const chain = (src: string) => {
    const stmt = parse(src).statements[0] as ts.ExpressionStatement;
    return chainRoot(stmt.expression as ts.CallExpression)!;
  };

  it("reads a string-literal summary anywhere in the chain", () => {
    expect(summaryOf(chain(`om("a").describe({ summary: "Boots it" }).run(() => {});`))).toBe(
      "Boots it"
    );
    expect(summaryOf(chain("om('a').args(s).describe({ summary: `tpl` }).run(() => {});"))).toBe(
      "tpl"
    );
  });

  it("collapses a multi-line template summary to one line", () => {
    const src =
      "om('a').describe({ summary: `\n    Boots it,\n    then waits.\n  ` }).run(() => {});";
    expect(summaryOf(chain(src))).toBe("Boots it, then waits.");
  });

  it("gives up on anything it would have to evaluate", () => {
    expect(summaryOf(chain(`om("a").describe({ summary: text }).run(() => {});`))).toBeUndefined();
    expect(
      summaryOf(chain("om('a').describe({ summary: `v${1}` }).run(() => {});"))
    ).toBeUndefined();
    expect(summaryOf(chain(`om("a").describe(meta).run(() => {});`))).toBeUndefined();
    expect(summaryOf(chain(`om("a").run(() => {});`))).toBeUndefined();
  });
});

describe("detailsOf", () => {
  const chain = (src: string) => {
    const stmt = parse(src).statements[0] as ts.ExpressionStatement;
    return chainRoot(stmt.expression as ts.CallExpression)!;
  };

  it("reads the props besides summary, in source order, as text", () => {
    const src = `om("a").describe({
      summary: "Boots it",
      owner: "platform",
      "docs-url": "https://x.dev/a",
      retries: 3,
      headless: false,
      needs: ["docker", "node 24"],
    }).run(() => {});`;
    expect(detailsOf(chain(src))).toEqual([
      { key: "owner", value: "platform" },
      { key: "docs-url", value: "https://x.dev/a" },
      { key: "retries", value: "3" },
      { key: "headless", value: "false" },
      { key: "needs", value: "docker, node 24" },
    ]);
  });

  it("leaves out a prop it would have to evaluate, keeping the rest", () => {
    const src = `om("a").describe({ summary: "s", owner: who, team: "core", tags: [t] }).run(() => {});`;
    expect(detailsOf(chain(src))).toEqual([{ key: "team", value: "core" }]);
    expect(detailsOf(chain(`om("a").describe(meta).run(() => {});`))).toEqual([]);
  });
});
