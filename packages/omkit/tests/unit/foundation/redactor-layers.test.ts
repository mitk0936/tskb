import { describe, expect, test } from "vitest";
import { Redactor } from "../../../src/foundation/Redactor.ts";
import { DEFAULT_PATTERNS } from "../../../src/foundation/redactionRules.ts";

// Every token here is assembled at runtime: the repo has GitHub push protection on, and a
// whole token-shaped literal in a source file can block a push.
const j = (...parts: string[]): string => parts.join("");
const A = (n: number): string => "A".repeat(n);
const a1 = (n: number): string => "a1".repeat(n).slice(0, n);

const log = { where: "log" } as const;

describe("Redactor — key names", () => {
  test("masks matching keys at any depth and in arrays", () => {
    const r = new Redactor();
    expect(r.value({ a: { Authorization: "x" }, list: [{ api_key: 1 }], ok: "y" }, log)).toEqual({
      a: { Authorization: "‹redacted:key›" },
      list: [{ api_key: "‹redacted:key›" }],
      ok: "y",
    });
    expect(r.counts().keys).toBe(2);
  });

  test("key matching ignores case, - and _", () => {
    const r = new Redactor();
    expect(r.value({ "Set-Cookie": "c", ACCESS_TOKEN: "t", clientSecret: "s" }, log)).toEqual({
      "Set-Cookie": "‹redacted:key›",
      ACCESS_TOKEN: "‹redacted:key›",
      clientSecret: "‹redacted:key›",
    });
  });

  test("a {name, value} pair whose name matches has its value masked", () => {
    const r = new Redactor();
    const headers = [
      { name: "authorization", value: "Bearer x" },
      { name: "accept", value: "text/html" },
    ];
    expect(r.value(headers, log)).toEqual([
      { name: "authorization", value: "‹redacted:key›" },
      { name: "accept", value: "text/html" },
    ]);
  });

  test("masks a HAR-style cookies array, and keeps it a list", () => {
    const r = new Redactor();
    expect(r.value({ cookies: [{ name: "sid", value: "abc" }] }, log)).toEqual({
      cookies: [{ name: "‹redacted:key›", value: "‹redacted:key›" }],
    });
  });

  test("redaction.keys adds to the defaults", () => {
    const r = new Redactor({ keys: ["sessionId"] });
    expect(r.value({ session_id: "s", token: "t" }, log)).toEqual({
      session_id: "‹redacted:key›",
      token: "‹redacted:key›",
    });
  });

  test("keys get the known-values layer only: no token formats, no plugins", () => {
    const shaped = ["gh", "p_", "k1".repeat(18)].join(""); // a GitHub token's shape, built here
    const r = new Redactor({ plugins: [{ name: "upper", redact: (t) => t.toUpperCase() }] });
    r.register("registered-key-1", "K");
    expect(r.value({ "registered-key-1": "v", [shaped]: "w" }, log)).toEqual({
      "‹secret:K›": "V",
      [shaped]: "W",
    });
  });

  test("leaves() skips the key layer but redacts leaves", () => {
    const r = new Redactor();
    r.register("leaf-secret-1", "L");
    expect(r.leaves({ token: "plain", note: "leaf-secret-1" }, log)).toEqual({
      token: "plain",
      note: "‹secret:L›",
    });
  });

  test("does not mutate its input and survives a cycle", () => {
    const r = new Redactor();
    const input: Record<string, unknown> = { password: "p" };
    input.self = input;
    const out = r.value(input, log) as Record<string, unknown>;
    expect(input.password).toBe("p");
    expect(out.password).toBe("‹redacted:key›");
  });

  test("an already-masked key value is not counted again", () => {
    const r = new Redactor();
    r.value({ token: "‹redacted:key›" }, log);
    expect(r.counts().keys).toBe(0);
  });
});

/** One real-shaped and one near-miss value per default rule. */
const cases: Record<string, { hit: string; miss: string }> = {
  "github-token": { hit: j("gh", "p_", a1(36)), miss: j("gh", "p_", "short") },
  "npm-token": { hit: j("np", "m_", a1(36)), miss: "npm_install" },
  "anthropic-key": { hit: j("sk", "-ant-", "api03-", a1(40)), miss: j("sk", "-ant-x") },
  "openai-key": { hit: j("sk", "-proj-", a1(40)), miss: "sk-learn" },
  "aws-access-key-id": { hit: j("AK", "IA", A(16)), miss: j("AK", "IA", "123") },
  "slack-token": { hit: j("xo", "xb-", "1234567890-", a1(24)), miss: "xoxo-hugs" },
  "google-api-key": { hit: j("AI", "za", a1(35)), miss: j("AI", "za-short") },
  "stripe-live-key": { hit: j("sk", "_live_", a1(24)), miss: j("sk", "_test_", a1(24)) },
  jwt: {
    hit: j("ey", "JhbGciOiJIUzI1NiJ9", ".", "eyJzdWIiOiIxMjM0In0", ".", a1(30)),
    miss: "eyJhbGciOiJIUzI1NiJ9",
  },
  "pem-private-key": {
    hit: j("-----BEGIN ", "PRIVATE KEY-----\n", a1(40), "\n-----END ", "PRIVATE KEY-----"),
    miss: j("-----BEGIN ", "PUBLIC KEY-----\n", a1(40), "\n-----END ", "PUBLIC KEY-----"),
  },
};

describe("Redactor — token formats", () => {
  test("every default rule has a case here", () => {
    const named = DEFAULT_PATTERNS.map((p) => p.name).sort();
    expect(named).toEqual([...Object.keys(cases), "url-credentials"].sort());
  });

  test.each(Object.entries(cases))("%s: a real-shaped value is masked", (rule, { hit }) => {
    const r = new Redactor();
    expect(r.text(`before ${hit} after`, log)).toBe(`before ‹redacted:pattern:${rule}› after`);
  });

  test.each(Object.entries(cases))("%s: a near miss is left alone", (_rule, { miss }) => {
    const r = new Redactor();
    expect(r.text(`before ${miss} after`, log)).toBe(`before ${miss} after`);
  });

  test("url-credentials masks only the password", () => {
    const r = new Redactor();
    expect(r.text("https://bob:hunter2pass@h/x", log)).toBe(
      "https://bob:‹redacted:pattern:url-credentials›@h/x"
    );
    expect(r.text("https://example.com:8080/x and mailto:bob@example.com", log)).toBe(
      "https://example.com:8080/x and mailto:bob@example.com"
    );
  });

  test("never flags omkit hashes, commit SHAs or UUIDs", () => {
    const r = new Redactor();
    for (const s of [
      "1a2b3c4d",
      "e24e968ab677a210f5932c6489c7c2696909da01",
      "3721457f-1c2d-4e5a-8b9c-0d1e2f3a4b5c",
      "logs/hello-1a2b3c4d/2026-12-23/16-39-29",
    ]) {
      expect(r.text(s, log)).toBe(s);
    }
    expect(r.counts().patterns).toBe(0);
  });

  test("patterns: false turns the layer off", () => {
    const r = new Redactor({ patterns: false });
    const tok = cases["github-token"]!.hit;
    expect(r.text(tok, log)).toBe(tok);
  });

  test("a pattern list replaces the defaults", () => {
    const r = new Redactor({ patterns: [{ name: "acme", pattern: /ACME-\d+/ }] });
    const tok = cases["github-token"]!.hit;
    expect(r.text(`${tok} ACME-42 ACME-43`, log)).toBe(
      `${tok} ‹redacted:pattern:acme› ‹redacted:pattern:acme›`
    );
  });

  test("records pattern hits with node and sequence", () => {
    const r = new Redactor();
    r.text(cases["github-token"]!.hit, log, { node: "main/x", sequence: 7 });
    expect(r.counts().patterns).toBe(1);
    expect(r.counts().patternHits).toEqual([{ rule: "github-token", node: "main/x", sequence: 7 }]);
  });

  test("known values are masked before patterns see them", () => {
    const r = new Redactor();
    const tok = cases["github-token"]!.hit;
    r.register(tok, "GH");
    expect(r.text(tok, log)).toBe("‹secret:GH›");
    expect(r.counts().patterns).toBe(0);
  });

  test("is idempotent across all layers", () => {
    const r = new Redactor();
    r.register("known-value-9", "K");
    const sample = [
      "known-value-9",
      cases["github-token"]!.hit,
      "https://bob:hunter2pass@h/x",
      JSON.stringify(r.value({ password: "x" }, log)),
    ].join(" | ");
    const once = r.text(sample, log);
    const before = r.counts();
    expect(r.text(once, log)).toBe(once);
    expect(r.counts().patterns).toBe(before.patterns);
    expect(r.counts().known).toBe(before.known);
  });

  test("stays fast: 10,000 lines against 50 secrets", () => {
    const r = new Redactor();
    for (let i = 0; i < 50; i++) r.register(`secret-number-${i}-${"x".repeat(i % 7)}`, `S${i}`);
    const lines = Array.from(
      { length: 10_000 },
      (_, i) => `line ${i}: build step ok · secret-number-${i % 60}- · https://h/x?q=${i}`
    );
    const t0 = performance.now();
    for (const line of lines) r.text(line, log);
    expect(performance.now() - t0).toBeLessThan(3000);
  });
});

describe("Redactor — the key layer keeps a value's shape", () => {
  test("a list or object under a key name keeps its shape; its strings and numbers are masked", () => {
    const r = new Redactor();
    expect(
      r.value(
        {
          cookies: [{ name: "sid", value: "abc123", httpOnly: true }],
          password: 4242,
          secret: false,
          token: null,
        },
        log
      )
    ).toEqual({
      cookies: [{ name: "‹redacted:key›", value: "‹redacted:key›", httpOnly: true }],
      password: "‹redacted:key›",
      secret: false,
      token: null,
    });
  });

  test("API key headers are key names by default, as keys and as HAR header pairs", () => {
    const r = new Redactor();
    expect(
      r.value(
        {
          "X-Api-Key": "k-1",
          "Proxy-Authorization": "k-2",
          "x-auth-token": "k-3",
          headers: [{ name: "X-API-Key", value: "k-4" }],
        },
        log
      )
    ).toEqual({
      "X-Api-Key": "‹redacted:key›",
      "Proxy-Authorization": "‹redacted:key›",
      "x-auth-token": "‹redacted:key›",
      headers: [{ name: "X-API-Key", value: "‹redacted:key›" }],
    });
  });
});
