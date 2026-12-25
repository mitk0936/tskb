import { afterEach, describe, expect, test } from "vitest";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { createHash, randomUUID } from "node:crypto";
import { om } from "../../../../src/index.ts";
import { ExecutionTree } from "../../../../src/core/ExecutionTree.ts";
import type { RunView } from "../../../../src/output/writers/views.ts";
import { filesContaining, githubToken, withEnv } from "./helpers.ts";

let restore: (() => void) | undefined;
const temps: string[] = [];

afterEach(() => {
  restore?.();
  restore = undefined;
  ExecutionTree.reset();
  process.exitCode = 0;
  for (const dir of temps.splice(0)) {
    fs.rmSync(dir, { recursive: true, force: true, maxRetries: 3, retryDelay: 100 });
  }
});

const secretValue = (): string => `files-${randomUUID()}`;
const lastFolder = (): string => ExecutionTree.last!.folder.path();
const readResult = (): RunView =>
  JSON.parse(fs.readFileSync(path.join(lastFolder(), "result.json"), "utf8")) as RunView;
const readReport = (): string => fs.readFileSync(path.join(lastFolder(), "report.html"), "utf8");
const sha = (file: string): string =>
  createHash("sha256").update(fs.readFileSync(file)).digest("hex");
const binaryWith = (v: string): Buffer =>
  Buffer.concat([Buffer.from([0, 255, 3]), Buffer.from(v), Buffer.from([0, 0, 254])]);

// The report embeds this file's source (it defines the oms), so the banner copy is put together
// at runtime: written whole here, it would be "in the report" whether a banner showed or not.
const words = (...parts: string[]): string => parts.join(" ");
const PATTERN_BANNER = words(
  "A value that looks like a token was masked by its format.",
  "Register it with ctx.secret() or mark the arg with secret(...),",
  "so it's masked as a known value."
);
/** What the report warns of: across its top, and in its Errors tab. */
const reportNotices = (): { banners: string[]; warnings: string[] } => {
  const data = /<script id="omkit-data" type="application\/json">([\s\S]*?)<\/script>/.exec(
    readReport()
  )!;
  const { banners, warnings } = JSON.parse(data[1]!);
  return { banners, warnings };
};
const NOT_CHANGED = words("was not", "changed:");
const binaryBanner = (files: string): string =>
  words("A binary file in this run contains a registered secret and", NOT_CHANGED, `${files}.`);

describe("files in the run folder", () => {
  test("a registered text artifact and an unregistered file are both redacted and listed", async () => {
    const v = secretValue();
    await om("files-artifacts").run(async (ctx) => {
      await ctx.secret(v, "tok");
      const kept = path.join(ctx.artifactsFolder, "response.json");
      fs.writeFileSync(kept, JSON.stringify({ body: `got ${v}` }));
      ctx.artifact("response", kept);
      fs.mkdirSync(path.join(ctx.artifactsFolder, "notes"));
      fs.writeFileSync(path.join(ctx.artifactsFolder, "notes", "plain.txt"), `saw ${v}\n`);
    });
    const folder = lastFolder();
    expect(filesContaining(folder, v)).toEqual([]);
    expect(fs.readFileSync(path.join(folder, "notes", "plain.txt"), "utf8")).toBe(
      "saw ‹secret:tok›\n"
    );
    expect(readResult().redactions.files.redacted.sort()).toEqual([
      "notes/plain.txt",
      "response.json",
    ]);
    expect(readResult().ok).toBe(true);
  });

  test("an artifact registered before it is written is redacted at finalize", async () => {
    const v = secretValue();
    await om("files-later").run(async (ctx) => {
      await ctx.secret(v, "tok");
      const file = path.join(ctx.artifactsFolder, "later.txt");
      ctx.artifact("later", file);
      fs.writeFileSync(file, `late ${v}`);
    });
    expect(fs.readFileSync(path.join(lastFolder(), "later.txt"), "utf8")).toBe("late ‹secret:tok›");
  });

  test("a late ctx.secret leaves the om's files where they are, and they are masked at the end", async () => {
    const v = secretValue();
    let same = false;
    await om("files-late-secret").run(async (ctx) => {
      const file = path.join(ctx.artifactsFolder, "dump.log");
      fs.writeFileSync(file, `dump ${v}\n`);
      const before = fs.statSync(file).ino;
      await ctx.secret(v, "tok");
      same = fs.statSync(file).ino === before; // not replaced by another file mid-run
    });
    expect(same).toBe(true);
    expect(fs.readFileSync(path.join(lastFolder(), "dump.log"), "utf8")).toBe(
      "dump ‹secret:tok›\n"
    );
  });

  test("a file a process still writes to keeps what it writes after a late ctx.secret", async () => {
    // Like a server's output redirected into the run folder: the handle stays open all run.
    const v = secretValue();
    await om("files-held-open").run(async (ctx) => {
      const out = fs.openSync(path.join(ctx.artifactsFolder, "server.log"), "a");
      fs.writeSync(out, `token ${v}\n`);
      await ctx.secret(v, "tok");
      fs.writeSync(out, "after the secret\n");
      fs.closeSync(out);
    });
    expect(fs.readFileSync(path.join(lastFolder(), "server.log"), "utf8")).toBe(
      "token ‹secret:tok›\nafter the secret\n"
    );
  });

  test("an artifact outside the run folder is left alone, masked in the report, and listed", async () => {
    const v = secretValue();
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), "omkit-outside-"));
    temps.push(dir);
    const file = path.join(dir, "out.txt");
    fs.writeFileSync(file, `outside ${v}\n`);
    const before = sha(file);
    await om("files-outside").run(async (ctx) => {
      await ctx.secret(v, "tok");
      ctx.artifact("outside", file);
    });
    expect(sha(file)).toBe(before);
    expect(readReport()).not.toContain(v);
    expect(readReport()).toContain("outside ‹secret:tok›");
    expect(readResult().redactions.files.outside).toEqual([path.resolve(file)]);
  });

  test("an outside JSON artifact gets the key-name layer in the report", async () => {
    // Never registered: only the key names (a HAR's authorization header, its cookies) mask them.
    const bearer = `opaque-session-${randomUUID()}`;
    const cookie = `sid-cookie-${randomUUID()}`;
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), "omkit-outside-har-"));
    temps.push(dir);
    const file = path.join(dir, "session.har");
    const har = {
      log: {
        entries: [
          {
            request: {
              url: "https://api.example.test/me",
              headers: [{ name: "Authorization", value: `Bearer ${bearer}` }],
              cookies: [{ name: "sid", value: cookie }],
            },
          },
        ],
      },
    };
    fs.writeFileSync(file, JSON.stringify(har, null, 2));
    await om("files-outside-har").run(async (ctx) => {
      ctx.artifact("session", file);
    });
    const report = readReport();
    expect(report).not.toContain(bearer);
    expect(report).not.toContain(cookie);
    expect(report).toContain("https://api.example.test/me");
    expect(fs.readFileSync(file, "utf8")).toContain(bearer); // the file itself is never changed
  });

  test("a binary holding the secret is flagged, unchanged, and the run still passes", async () => {
    const v = secretValue();
    let before = "";
    await om("files-binary").run(async (ctx) => {
      await ctx.secret(v, "tok");
      const file = path.join(ctx.artifactsFolder, "shot.bin");
      fs.writeFileSync(file, binaryWith(v));
      before = sha(file);
    });
    const run = readResult();
    expect(run.redactions.files.flagged).toEqual([{ file: "shot.bin", label: "tok" }]);
    expect(sha(path.join(lastFolder(), "shot.bin"))).toBe(before);
    expect(run.ok).toBe(true);
    expect(readReport()).toContain(binaryBanner("shot.bin"));
  });

  test("in strict mode a flagged binary fails the run", async () => {
    const v = secretValue();
    restore = withEnv({ OMKIT_REDACT: "strict" });
    await om("files-binary-strict").run(async (ctx) => {
      await ctx.secret(v, "tok");
      fs.writeFileSync(path.join(ctx.artifactsFolder, "shot.bin"), binaryWith(v));
    });
    const run = readResult();
    expect(run.ok).toBe(false);
    expect(run.failures).toContainEqual({
      action: "redaction",
      error: "strict: shot.bin contains the registered secret tok",
    });
  });

  test("the canary: a secret in one of omkit's own files fails the run and is taken out", async () => {
    const v = secretValue();
    await om("files-canary").run(async (ctx) => {
      await ctx.secret(v, "tok");
      // A path that skips redaction, standing in for a bug in omkit's own writers.
      fs.mkdirSync(path.join(ctx.artifactsFolder, "snapshots"), { recursive: true });
      fs.writeFileSync(
        path.join(ctx.artifactsFolder, "snapshots", "99-planted.json"),
        JSON.stringify({ leaked: v })
      );
    });
    const run = readResult();
    expect(run.ok).toBe(false);
    expect(run.failures).toContainEqual({
      action: "redaction",
      error: "redaction missed a registered secret in snapshots/99-planted.json (tok)",
    });
    expect(filesContaining(lastFolder(), v)).toEqual([]);
    expect(process.exitCode).toBe(1);
  });

  test("the report shows the pattern banner only when a token format fired", async () => {
    await om("files-banner-clean").run(async () => {
      console.log("nothing secret");
    });
    expect(readReport()).not.toContain(PATTERN_BANNER);
    expect(readReport()).not.toContain(NOT_CHANGED);
    ExecutionTree.reset();
    await om("files-banner-pattern").run(async () => {
      console.log(`using ${githubToken()}`);
    });
    // a warning for the Errors tab, not one across the top of the page
    expect(reportNotices()).toEqual({ banners: [], warnings: [PATTERN_BANNER] });
  });

  test("a secret left in a binary file stays at the top of the report", async () => {
    const v = secretValue();
    await om("files-banner-binary").run(async (ctx) => {
      await ctx.secret(v, "tok");
      const bytes = Buffer.concat([Buffer.from([0, 1, 2, 255]), Buffer.from(v), Buffer.from([0])]);
      fs.writeFileSync(path.join(ctx.artifactsFolder, "shot.bin"), bytes);
    });
    expect(reportNotices()).toEqual({ banners: [binaryBanner("shot.bin")], warnings: [] });
  });
});
