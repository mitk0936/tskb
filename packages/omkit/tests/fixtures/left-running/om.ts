import fs from "node:fs";
import { syncBuiltinESMExports } from "node:module";
import path from "node:path";
import { om } from "../../../src/index.ts";
import { tailLog } from "../../../src/actions/tail-log.ts";
import { watch } from "../../../src/actions/watch.ts";
import { watchDir } from "../../../src/actions/watch-dir.ts";

// Runs one battery, in the way LEFT_RUNNING names, then ends like any run. Whatever the battery
// left running keeps this process alive after its last line.
const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));
const folder = path.resolve("folder");
const file = path.join(folder, "a.log");

const cases: Record<string, () => Promise<void>> = {
  "tailLog: missing folder": async () => {
    const tail = tailLog(file);
    await sleep(300);
    tail.cancel();
    await tail.result;
  },
  "tailLog: missing folder, fromStart": async () => {
    const tail = tailLog(file, { fromStart: true });
    await sleep(300);
    tail.cancel();
    await tail.result;
  },
  "tailLog: the watch throws": async () => {
    fs.watch = (() => {
      throw new Error("no watchers left");
    }) as unknown as typeof fs.watch;
    syncBuiltinESMExports();
    await tailLog(file).result;
  },
  "watch: missing folder": async () => {
    const watching = watch(file);
    await sleep(300);
    watching.cancel();
    await watching.result;
  },
  "tailLog: folder deleted while followed": async () => {
    fs.mkdirSync(folder);
    const tail = tailLog(file);
    await sleep(300);
    fs.rmdirSync(folder);
    await sleep(500);
    tail.cancel();
    await tail.result;
  },
  "watch: folder deleted while followed": async () => {
    fs.mkdirSync(folder);
    const watching = watch(file);
    await sleep(300);
    fs.rmdirSync(folder);
    await sleep(500);
    watching.cancel();
    await watching.result;
  },
  "watchDir: folder deleted while watched": async () => {
    fs.mkdirSync(folder);
    const watching = watchDir(folder);
    await sleep(300);
    fs.rmdirSync(folder);
    await sleep(500);
    watching.cancel();
    await watching.result;
  },
  "watchDir: folder wiped as it stops": async () => {
    fs.mkdirSync(folder);
    const watching = watchDir(folder);
    await sleep(300);
    fs.rmdirSync(folder);
    fs.mkdirSync(folder);
    watching.cancel();
    await watching.result;
  },
  "watchDir: a listener throws as it stops": async () => {
    fs.mkdirSync(folder);
    const watching = watchDir(folder, { debounceMs: 60_000 }); // only the final check sees the file
    watching.on("create", () => {
      throw new Error("listener threw");
    });
    await sleep(300);
    fs.writeFileSync(file, "x");
    watching.cancel();
    await watching.result;
  },
};

let failure = "none";
await om("left-running").run(async () => {
  await cases[process.env.LEFT_RUNNING!]!().catch((error: Error) => (failure = error.message));
});
await sleep(200); // anything set to go off just after the stop has done so
const watchers = process.getActiveResourcesInfo().filter((r) => r === "FSEventWrap").length;
console.log(`om returned · failure: ${failure} · watchers: ${watchers}`);
