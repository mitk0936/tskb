import { afterAll, describe, expect, test } from "vitest";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { createHash, randomUUID } from "node:crypto";
import {
  listFiles,
  scanFiles,
  searchFile,
  SEARCH_CHUNK,
} from "../../../src/output/scan/scanRunFolder.ts";
import { Redactor } from "../../../src/foundation/Redactor.ts";

const root = fs.mkdtempSync(path.join(os.tmpdir(), "omkit-scan-"));
afterAll(() => fs.rmSync(root, { recursive: true, force: true, maxRetries: 3 }));

let n = 0;
/** A fresh folder for one test, and a redactor that knows one value as `tok`. */
function setup(): { dir: string; v: string; redactor: Redactor } {
  const dir = path.join(root, `t${++n}`);
  fs.mkdirSync(dir, { recursive: true });
  const v = `scan-${randomUUID()}`;
  const redactor = new Redactor();
  redactor.register(v, "tok");
  return { dir, v, redactor };
}
const put = (dir: string, name: string, data: string | Buffer): string => {
  const file = path.join(dir, name);
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file, data);
  return file;
};
const sha = (file: string): string =>
  createHash("sha256").update(fs.readFileSync(file)).digest("hex");

describe("scanFiles", () => {
  test("redacts a text file in place and lists it; leaves a clean one alone", async () => {
    const { dir, v, redactor } = setup();
    const dirty = put(dir, "out.txt", `line one\ntoken ${v}\n`);
    const clean = put(dir, "clean.txt", "nothing here\n");
    const scan = await scanFiles([dirty, clean], redactor);
    expect(scan.redacted).toEqual([dirty]);
    expect(fs.readFileSync(dirty, "utf8")).toBe("line one\ntoken ‹secret:tok›\n");
    expect(fs.readFileSync(clean, "utf8")).toBe("nothing here\n");
  });

  test("masks a HAR file's authorization header and cookies, and keeps it valid JSON", async () => {
    const { dir, redactor } = setup();
    const har = {
      log: {
        entries: [
          {
            request: {
              url: "https://example.test/api",
              headers: [
                { name: "Authorization", value: "Bearer opaque-session-value" },
                { name: "accept", value: "application/json" },
              ],
              cookies: [{ name: "sid", value: "cookie-session-value" }],
            },
          },
        ],
      },
    };
    const file = put(dir, "net.har", JSON.stringify(har, null, 2));
    const scan = await scanFiles([file], redactor);
    expect(scan.redacted).toEqual([file]);
    const back = JSON.parse(fs.readFileSync(file, "utf8")) as typeof har;
    const request = back.log.entries[0]!.request;
    expect(request.headers[0]!.value).toBe("‹redacted:key›");
    expect(request.headers[1]!.value).toBe("application/json");
    // Still a list of cookies, as a HAR viewer expects: only what is in them is masked.
    expect(request.cookies).toEqual([{ name: "‹redacted:key›", value: "‹redacted:key›" }]);
    expect(request.url).toBe("https://example.test/api");
  });

  test("masks a .json file that doesn't parse, line by line", async () => {
    const { dir, v, redactor } = setup();
    const file = put(dir, "broken.json", `{ "token": "${v}",\n  "cut off`);
    await scanFiles([file], redactor);
    expect(fs.readFileSync(file, "utf8")).toBe(`{ "token": "‹secret:tok›",\n  "cut off`);
  });

  test("streams a 40 MB log without holding it in memory", async () => {
    const { dir, v, redactor } = setup();
    const file = path.join(dir, "big.log");
    const fd = fs.openSync(file, "w");
    const block = `${"x".repeat(200)} ${v}\n`.repeat(1000);
    while (fs.fstatSync(fd).size < 40 * 1024 * 1024) fs.writeSync(fd, block);
    fs.closeSync(fd);
    const before = process.memoryUsage().heapUsed;
    let peak = before;
    const sample = setInterval(() => {
      peak = Math.max(peak, process.memoryUsage().heapUsed);
    }, 2);
    try {
      await scanFiles([file], redactor);
    } finally {
      clearInterval(sample);
    }
    expect(peak - before).toBeLessThan(32 * 1024 * 1024);
    const head = Buffer.alloc(4096);
    const rfd = fs.openSync(file, "r");
    fs.readSync(rfd, head, 0, head.length, 0);
    fs.closeSync(rfd);
    expect(head.toString("utf8")).toContain("‹secret:tok›");
    expect(head.toString("utf8")).not.toContain(v);
  }, 60_000);

  test("flags a binary file holding the value and leaves its bytes alone", async () => {
    const { dir, v, redactor } = setup();
    const noise = Buffer.from([0, 255, 1, 254, 0, 0, 7]);
    const file = put(dir, "shot.bin", Buffer.concat([noise, Buffer.from(v), noise]));
    const before = sha(file);
    const scan = await scanFiles([file], redactor);
    expect(scan.flagged).toEqual([{ file, label: "tok" }]);
    expect(scan.redacted).toEqual([]);
    expect(sha(file)).toBe(before);
  });

  test("finds an encoded form in a binary too", async () => {
    const { dir, v, redactor } = setup();
    const file = put(dir, "blob.bin", Buffer.concat([Buffer.from([0, 1]), Buffer.from(btoa(v))]));
    expect((await scanFiles([file], redactor)).flagged).toEqual([{ file, label: "tok" }]);
  });

  test("lists an archive as unscanned", async () => {
    const { dir, v, redactor } = setup();
    const file = put(dir, "trace.zip", Buffer.from(`PK\u0003\u0004${v}`));
    const scan = await scanFiles([file], redactor);
    expect(scan.unscanned).toEqual([file]);
    expect(scan.flagged).toEqual([]);
  });

  test("a rewrite whose rename fails is skipped, and the file is left as it was", async () => {
    const { dir, v, redactor } = setup();
    const file = put(dir, "held.log", `token ${v}\n`);
    const busy = async (): Promise<void> => {
      throw Object.assign(new Error("busy"), { code: "EBUSY" });
    };
    const scan = await scanFiles([file], redactor, { rename: busy });
    expect(scan.skipped).toEqual([{ file, reason: "EBUSY" }]);
    expect(scan.redacted).toEqual([]);
    expect(fs.readFileSync(file, "utf8")).toBe(`token ${v}\n`);
  });
});

describe("searchFile", () => {
  test("finds a form split across two read chunks", async () => {
    const { dir, v, redactor } = setup();
    const at = SEARCH_CHUNK - Math.floor(v.length / 2);
    const bytes = Buffer.alloc(SEARCH_CHUNK * 2, 0);
    Buffer.from(v).copy(bytes, at);
    const file = put(dir, "split.bin", bytes);
    expect(await searchFile(file, redactor.forms())).toBe("tok");
  });

  test("finds nothing in a file without the value", async () => {
    const { dir, redactor } = setup();
    const file = put(dir, "none.bin", Buffer.alloc(SEARCH_CHUNK + 10, 1));
    expect(await searchFile(file, redactor.forms())).toBeUndefined();
  });
});

describe("listFiles", () => {
  test("lists files recursively, minus what skip names and rewrite temp files", async () => {
    const { dir } = setup();
    const a = put(dir, "a.txt", "a");
    const b = put(dir, "sub/deep/b.json", "{}");
    put(dir, "snapshots/1-main-s.json", "{}");
    put(dir, "c.txt.omkit-tmp-123", "half");
    const skip = (abs: string): boolean => abs === path.join(dir, "snapshots");
    expect((await listFiles(dir, skip)).sort()).toEqual([a, b].sort());
  });
});
