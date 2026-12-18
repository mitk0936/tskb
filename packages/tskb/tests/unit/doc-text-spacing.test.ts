/**
 * Unit tests for the spaces in a doc's extracted text. They follow JSX: a space on the same line
 * as a reference is kept, a line break next to one is not, and `{" "}` is one space.
 */
import ts from "typescript";
import { describe, expect, it } from "vitest";
import { extractFromTsxFile } from "../../src/core/extraction/documentation/index.js";

/** Extracts a doc whose `<P>` holds `body` and returns the paragraph's html, links reduced to `[id]`. */
function paragraph(body: string): string {
  const source = ts.createSourceFile(
    "doc.tskb.tsx",
    `const Auth = ref as tskb.Modules["auth"];\n` +
      `const Db = ref as tskb.Modules["db"];\n` +
      `export default (<Doc explains="q?"><P>${body}</P></Doc>);\n`,
    ts.ScriptTarget.Latest,
    true,
    ts.ScriptKind.TSX
  );
  const { content } = extractFromTsxFile(source)!;
  return /<p>([\s\S]*)<\/p>/
    .exec(content)![1]!
    .replace(/<a [^>]*data-node-id="([^"]*)"[^>]*>.*?<\/a>/g, "[$1]");
}

describe("spaces in doc text", () => {
  it("keeps the space on both sides of a reference", () => {
    expect(paragraph("The {Auth} module reads {Db} first.")).toBe(
      "The [auth] module reads [db] first."
    );
  });

  it("adds no space around punctuation and brackets", () => {
    expect(paragraph("Login ({Auth}), then {Db}.")).toBe("Login ([auth]), then [db].");
  });

  it("keeps a space that is the only text between two references", () => {
    expect(paragraph("{Auth} {Db}")).toBe("[auth] [db]");
  });

  it("keeps the spaces around inline tags", () => {
    expect(paragraph("Set <code>a.b</code>, or <b>not</b> at all.")).toBe(
      "Set <code>a.b</code>, or <b>not</b> at all."
    );
  });

  it("joins wrapped lines with one space and drops the indentation", () => {
    expect(paragraph("\n      one\n      two\r\n      three\n    ")).toBe("one two three");
  });

  it('drops a line break next to a reference, and reads {" "} as one space', () => {
    expect(paragraph('\n      see{" "}\n      {Auth}\n      .\n    ')).toBe("see [auth].");
  });
});
