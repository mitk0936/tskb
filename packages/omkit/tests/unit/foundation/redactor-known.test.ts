import { describe, expect, test } from "vitest";
import { Redactor } from "../../../src/foundation/Redactor.ts";

const log = { where: "log" } as const;

describe("Redactor — known values", () => {
  test("masks a registered value with its label", () => {
    const r = new Redactor();
    expect(r.register("s3cr3t-value", "API_TOKEN")).toBe("registered");
    expect(r.text("x s3cr3t-value y", log)).toBe("x ‹secret:API_TOKEN› y");
  });

  test("masks base64, base64url, URL-encoded and JSON-escaped forms", () => {
    // Chosen so that every encoding differs from the value and from each other.
    const v = 'a+b/c?d"e\\f=gh>>?';
    const r = new Redactor();
    r.register(v, "S");
    const forms = [
      Buffer.from(v).toString("base64"),
      Buffer.from(v).toString("base64url"),
      encodeURIComponent(v),
      JSON.stringify(v).slice(1, -1),
    ];
    expect(new Set(forms).size).toBe(4);
    for (const form of forms) expect(r.text(`[${form}]`, log)).toBe("[‹secret:S›]");
  });

  test("masks each line of a multi-line value", () => {
    const r = new Redactor();
    r.register("line-one-abc\nline-two-def", "S");
    expect(r.text("first: line-one-abc", log)).toBe("first: ‹secret:S›");
    expect(r.text("second: line-two-def", log)).toBe("second: ‹secret:S›");
    expect(r.text("both: line-one-abc\nline-two-def", log)).toBe("both: ‹secret:S›");
  });

  test("masks the longest value first when one contains another", () => {
    const r = new Redactor();
    r.register("abcdef", "A");
    r.register("abcdef-123456", "B");
    expect(r.text("abcdef-123456", log)).toBe("‹secret:B›");
    expect(r.text("abcdef", log)).toBe("‹secret:A›");
  });

  test("refuses short and empty values", () => {
    const r = new Redactor();
    expect(r.register("12345", "PIN")).toBe("too-short");
    expect(r.register("", "EMPTY")).toBe("empty");
    expect(r.text("pin 12345", log)).toBe("pin 12345");
  });

  test("keeps the first label for a known value", () => {
    const r = new Redactor();
    expect(r.register("same-value-1", "FIRST")).toBe("registered");
    expect(r.register("same-value-1", "SECOND")).toBe("known");
    expect(r.text("same-value-1", log)).toBe("‹secret:FIRST›");
  });

  test("treats regex metacharacters and unicode literally", () => {
    const r = new Redactor();
    r.register("a.b*c(d)[e]$^", "META");
    r.register("пароль-秘密-🔑", "UNI");
    expect(r.text("a.b*c(d)[e]$^", log)).toBe("‹secret:META›");
    expect(r.text("aXbbbc(d)[e]", log)).toBe("aXbbbc(d)[e]");
    expect(r.text("key: пароль-秘密-🔑!", log)).toBe("key: ‹secret:UNI›!");
  });

  test("strips placeholder brackets from labels", () => {
    const r = new Redactor();
    r.register("value-with-label", "we‹ir›d");
    expect(r.text("value-with-label", log)).toBe("‹secret:weird›");
  });

  test("is idempotent", () => {
    const r = new Redactor();
    r.register("token-value-1", "T");
    const once = r.text("a token-value-1 b dG9rZW4tdmFsdWUtMQ== c", log);
    expect(r.text(once, log)).toBe(once);
  });

  test("counts each replacement", () => {
    const r = new Redactor();
    r.register("counted-value", "C");
    r.text("counted-value and counted-value", log);
    expect(r.counts().known).toBe(2);
  });

  test("scrub applies only the known-values layer", () => {
    const r = new Redactor();
    r.register("scrub-me-now", "S");
    expect(r.scrub("x scrub-me-now y")).toBe("x ‹secret:S› y");
  });

  test("forms() lists every form as bytes, longest first", () => {
    const r = new Redactor();
    r.register("form-value", "F");
    const forms = r.forms();
    expect(forms.map((f) => f.bytes.toString("utf8"))).toContain("form-value");
    expect(forms.map((f) => f.bytes.toString("utf8"))).toContain(
      Buffer.from("form-value").toString("base64")
    );
    expect(forms.every((f) => f.label === "F")).toBe(true);
    const lengths = forms.map((f) => f.bytes.length);
    expect([...lengths].sort((a, b) => b - a)).toEqual(lengths);
  });
});

describe("Redactor — placeholders and keys", () => {
  test("a value that is a word in its own placeholder is not masked again", () => {
    // `secret` is a real, common value (a dev database password), and the word in `‹secret:…›`.
    const r = new Redactor();
    r.register("secret", "DB_PASSWORD");
    const once = r.text("the secret is secret", log);
    expect(once).toBe("the ‹secret:DB_PASSWORD› is ‹secret:DB_PASSWORD›");
    expect(r.text(once, log)).toBe(once);
    expect(r.scrub(once)).toBe(once);
  });

  test("only omkit's own placeholder shapes are left alone", () => {
    const r = new Redactor();
    r.register("s3cr3t-value", "S");
    expect(r.text("‹ s3cr3t-value ›", log)).toBe("‹ ‹secret:S› ›");
    expect(r.text("‹note:s3cr3t-value›", log)).toBe("‹note:‹secret:S››");
  });

  test("a registered value used as an object key is masked, in values and in leaves", () => {
    const r = new Redactor();
    r.register("s3cr3t-value", "S");
    expect(r.value({ "s3cr3t-value": true }, log)).toEqual({ "‹secret:S›": true });
    expect(r.leaves({ nested: { "s3cr3t-value": 1 } }, log)).toEqual({
      nested: { "‹secret:S›": 1 },
    });
  });

  test("a key that is both a registered value and a key name is masked both ways", () => {
    const r = new Redactor();
    r.register("password", "LOGIN_PASSWORD");
    expect(r.value({ password: "hunter22" }, log)).toEqual({
      "‹secret:LOGIN_PASSWORD›": "‹redacted:key›",
    });
  });
});

describe("Redactor — multi-line keys", () => {
  const pem = (body: string): string =>
    ["-----BEGIN ", "PRIVATE KEY-----\n", body, "\n-----END ", "PRIVATE KEY-----"].join("");

  test("registering one PEM key leaves another key whole for the PEM pattern", () => {
    const r = new Redactor();
    r.register(pem("QUFB".repeat(16)), "DEPLOY_PRIVATE_KEY");
    const other = pem("QkJC".repeat(16));
    expect(r.text(other, log)).toBe("‹redacted:pattern:pem-private-key›");
  });

  test("the registered key is still masked whole, and line by line", () => {
    const r = new Redactor();
    const key = pem("QUFB".repeat(16));
    r.register(key, "DEPLOY_PRIVATE_KEY");
    expect(r.text(key, log)).toBe("‹secret:DEPLOY_PRIVATE_KEY›");
    expect(r.text(`line ${"QUFB".repeat(16)}`, log)).toBe("line ‹secret:DEPLOY_PRIVATE_KEY›");
  });
});
