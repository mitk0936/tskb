import { afterEach, beforeAll, beforeEach, describe, expect, test } from "vitest";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { InMemoryTransport } from "@modelcontextprotocol/sdk/inMemory.js";
import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import {
  latestRun,
  mimeOf,
  readRunFile,
  registerResources,
  resolveRunFolder,
  runFileLinks,
} from "../../../src/mcp/resources.ts";

let root: string;
const RUN = "smoke-a1b2c3d4";
const FIRST = ["2026-08-01", "10-00-00"];

beforeAll(() => {
  root = fs.mkdtempSync(path.join(os.tmpdir(), "omkit-res-"));
  const runs = path.join(root, "logs", RUN);
  for (const [date, time] of [FIRST, ["2026-08-04", "09-00-00"], ["2026-08-04", "11-30-00"]]) {
    fs.mkdirSync(path.join(runs, date!, time!), { recursive: true });
    fs.writeFileSync(path.join(runs, date!, time!, "main.log"), `${date} ${time}\n`, "utf8");
  }
  fs.writeFileSync(path.join(root, "secret.txt"), "not yours", "utf8");
});

const first = (): string => path.join(root, "logs", RUN, FIRST[0]!, FIRST[1]!);

describe("resolveRunFolder", () => {
  test("accepts a folder inside logs/", () => {
    expect(resolveRunFolder(root, first())).toBe(fs.realpathSync.native(first()));
  });

  test("refuses a path that escapes logs/ with ..", () => {
    expect(resolveRunFolder(root, path.join(root, "logs", "..", "secret.txt"))).toBeUndefined();
  });

  test("refuses an absolute path elsewhere on the machine", () => {
    expect(resolveRunFolder(root, os.homedir())).toBeUndefined();
  });

  test("refuses logs/ itself — a run folder, not the root", () => {
    expect(resolveRunFolder(root, path.join(root, "logs"))).toBeUndefined();
  });

  test("refuses a file, since a run folder is a directory", () => {
    expect(resolveRunFolder(root, path.join(first(), "main.log"))).toBeUndefined();
  });
});

describe("latestRun", () => {
  test("picks the newest date, then the newest time within it", () => {
    // Names are zero-padded and fixed-width, so lexical sort is chronological sort.
    expect(latestRun(root, RUN)!.endsWith(path.join("2026-08-04", "11-30-00"))).toBe(true);
  });

  test("an om that has never run resolves to nothing rather than throwing", () => {
    expect(latestRun(root, "never-00000000")).toBeUndefined();
  });

  test("a traversal in the folder name is refused", () => {
    expect(latestRun(root, "../..")).toBeUndefined();
  });
});

describe("readRunFile", () => {
  const segments = [RUN, FIRST[0]!, FIRST[1]!, "main.log"];

  test("reads a text file with its MIME type", () => {
    const read = readRunFile(root, segments)!;
    expect(read.mimeType).toBe("text/plain");
    expect(read.text).toContain("2026-08-01");
  });

  test("refuses a traversal in the file segment", () => {
    expect(
      readRunFile(root, [RUN, FIRST[0]!, FIRST[1]!, "../../../../secret.txt"])
    ).toBeUndefined();
  });

  test("truncates an oversized text file and says so", () => {
    fs.writeFileSync(path.join(first(), "big.log"), "x".repeat(400 * 1024), "utf8");
    const read = readRunFile(root, [RUN, FIRST[0]!, FIRST[1]!, "big.log"])!;
    expect(read.text!.length).toBeLessThan(400 * 1024);
    expect(read.text).toMatch(/truncated/i);
  });

  test("a binary file comes back base64 with an image MIME type", () => {
    const png = Buffer.from([0x89, 0x50, 0x4e, 0x47]);
    fs.writeFileSync(path.join(first(), "shot.png"), png);
    const read = readRunFile(root, [RUN, FIRST[0]!, FIRST[1]!, "shot.png"])!;
    expect(read.mimeType).toBe("image/png");
    expect(read.blob).toBe(png.toString("base64"));
    expect(read.text).toBeUndefined();
  });

  test("an oversized binary is described rather than inlined or refused", () => {
    // A read carrying neither `text` nor `blob` is not a valid MCP result, so the answer
    // is a plain-text explanation with the path.
    fs.writeFileSync(path.join(first(), "huge.png"), Buffer.alloc(400 * 1024));
    const read = readRunFile(root, [RUN, FIRST[0]!, FIRST[1]!, "huge.png"])!;
    expect(read.blob).toBeUndefined();
    expect(read.mimeType).toBe("text/plain");
    expect(read.text).toMatch(/over the .* cap/);
  });

  test("a missing file resolves to nothing", () => {
    expect(readRunFile(root, [RUN, FIRST[0]!, FIRST[1]!, "nope.log"])).toBeUndefined();
  });

  test("a directory is not a file", () => {
    expect(readRunFile(root, [RUN, FIRST[0]!])).toBeUndefined();
  });
});

describe("runFileLinks", () => {
  test("puts curated artifacts first, with their name and description", () => {
    const dir = path.join(root, "logs", "curated-11111111", "2026-08-05", "12-00-00");
    fs.mkdirSync(dir, { recursive: true });
    fs.writeFileSync(path.join(dir, "shot.png"), Buffer.from([0x89]));
    fs.writeFileSync(path.join(dir, "main.log"), "hi\n", "utf8");
    fs.writeFileSync(
      path.join(dir, "result.json"),
      JSON.stringify({
        artifacts: [
          {
            name: "Landing screenshot",
            file: path.join(dir, "shot.png"),
            description: "after login",
            mime: "image/png",
          },
        ],
      }),
      "utf8"
    );

    const links = runFileLinks(root, dir);
    expect(links[0]).toMatchObject({
      type: "resource_link",
      name: "Landing screenshot",
      description: "after login",
      mimeType: "image/png",
    });
    // Curation raises signal; it does not gate access — the rest is still listed.
    expect(links.map((l) => l.name)).toContain("main.log");
    // …and the curated file is not listed twice.
    expect(links.filter((l) => l.uri.endsWith("shot.png"))).toHaveLength(1);
  });

  test("uses omkit:// URIs the resource templates can resolve", () => {
    const links = runFileLinks(root, first());
    expect(links.every((l) => l.uri.startsWith(`omkit://runs/${RUN}/`))).toBe(true);
  });

  test("a folder outside logs/ yields nothing rather than leaking a listing", () => {
    expect(runFileLinks(root, root)).toEqual([]);
  });
});

describe("reading a run's files over MCP", () => {
  const NESTED = "nested-22222222";
  const DATE = "2026-08-06";
  const TIME = "13-00-00";
  let dir: string;
  let mcp: Client;

  beforeEach(async () => {
    dir = path.join(root, "logs", NESTED, DATE, TIME);
    fs.mkdirSync(path.join(dir, "snapshots"), { recursive: true });
    fs.writeFileSync(path.join(dir, "snapshots", "state.json"), '{"from":"snapshots"}', "utf8");

    const server = new McpServer({ name: "test", version: "0" });
    registerResources(server, { root });
    const [clientSide, serverSide] = InMemoryTransport.createLinkedPair();
    mcp = new Client({ name: "test", version: "0" });
    await Promise.all([mcp.connect(clientSide), server.connect(serverSide)]);
  });

  afterEach(async () => {
    await mcp.close();
    fs.rmSync(path.join(root, "logs", NESTED), { recursive: true, force: true });
  });

  const read = async (uri: string): Promise<string | undefined> =>
    ((await mcp.readResource({ uri })).contents[0] as { text?: string }).text;

  /** `result.json` as a run leaves it: absolute paths, from wherever the run was recorded. */
  const recordArtifact = (recordedAt: string, name: string, file: string): void =>
    fs.writeFileSync(
      path.join(dir, "result.json"),
      JSON.stringify({
        rawStream: path.join(recordedAt, "raw.jsonl"),
        artifacts: [{ name, file, mime: mimeOf(file) }],
      }),
      "utf8"
    );

  const linkNamed = (name: string) => runFileLinks(root, dir).find((l) => l.name === name);

  test("a file in a subfolder is read from a specific run", async () => {
    const uri = `omkit://runs/${NESTED}/${DATE}/${TIME}/snapshots/state.json`;
    expect(await read(uri)).toBe('{"from":"snapshots"}');
  });

  test("a file in a subfolder is read from the latest run", async () => {
    const uri = `omkit://runs/${NESTED}/latest/snapshots/state.json`;
    expect(await read(uri)).toBe('{"from":"snapshots"}');
  });

  test("the link to an artifact in a subfolder opens that artifact", async () => {
    recordArtifact(dir, "State", path.join(dir, "snapshots", "state.json"));
    expect(await read(linkNamed("State")!.uri)).toBe('{"from":"snapshots"}');
  });

  test("an artifact in a subfolder does not hide a top-level file of the same name", () => {
    fs.writeFileSync(path.join(dir, "state.json"), '{"from":"top"}', "utf8");
    recordArtifact(dir, "State", path.join(dir, "snapshots", "state.json"));
    expect(linkNamed("state.json")).toBeDefined();
  });

  test("an artifact's link still opens after the project folder has moved", async () => {
    const before = path.join(root, "old-place", "logs", NESTED, DATE, TIME);
    recordArtifact(before, "State", path.join(before, "snapshots", "state.json"));
    expect(await read(linkNamed("State")!.uri)).toBe('{"from":"snapshots"}');
  });

  test("an artifact outside the run folder gets no link, since it could not be read", () => {
    recordArtifact(dir, "Elsewhere", path.join(root, "secret.txt"));
    expect(linkNamed("Elsewhere")).toBeUndefined();
  });

  test.each(["my shot.txt", "50% #1.txt", "снимка.txt"])(
    "the link to a file named %j opens it",
    async (name) => {
      fs.writeFileSync(path.join(dir, name), "found it", "utf8");
      expect(await read(linkNamed(name)!.uri)).toBe("found it");
    }
  );

  test("an encoded traversal in the file part is still refused", async () => {
    // Four levels up from the run folder is the project root, where secret.txt is.
    const up = "..%2F".repeat(4);
    expect(fs.existsSync(path.join(dir, "../../../..", "secret.txt"))).toBe(true);
    await expect(read(`omkit://runs/${NESTED}/latest/${up}secret.txt`)).rejects.toThrow(
      /outside this project's logs/
    );
  });
});

describe("mimeOf", () => {
  test("maps the extensions a run folder actually contains", () => {
    expect(mimeOf("a/result.json")).toBe("application/json");
    expect(mimeOf("a/raw.jsonl")).toBe("application/x-ndjson");
    expect(mimeOf("a/main.log")).toBe("text/plain");
    expect(mimeOf("a/shot.png")).toBe("image/png");
  });

  test("an unknown extension falls back to octet-stream, not to text", () => {
    expect(mimeOf("a/thing.bin")).toBe("application/octet-stream");
  });
});
