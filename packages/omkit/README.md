# omkit

[![npm version](https://badge.fury.io/js/omkit.svg)](https://www.npmjs.com/package/omkit)
[![License: MIT](https://img.shields.io/badge/License-MIT-blue.svg)](https://opensource.org/licenses/MIT)

**Run your software for real, check that it works, and keep the record.**

omkit is a TypeScript runtime for the tasks you run again and again against a real system: start the servers, wait until they answer, use the product, check the outcome, and shut everything down. Write a task once, then run it after every change, from the terminal, in CI or through an AI assistant. Every run leaves a folder with logs, a structured result and a self-contained HTML report that shows what ran, what was checked, and what failed.

![An omkit run report: the run "checkout" passed with all 4 checks, drawn as numbered steps that start the shop, wait until it answers, buy with a valid card and buy with an expired card](https://raw.githubusercontent.com/mitk0936/tskb/main/references/omkit/report-checkout.png)

## Contents

**Getting started**

- [Overview](#overview)
- [Features](#features)
- [Installation](#installation)
- [Quick start](#quick-start)
- [Project setup](#project-setup)

**Guides**

- [Concepts](#concepts)
- [What a passing run tells you](#what-a-passing-run-tells-you)
- [The run report](#the-run-report)
- [The run folder](#the-run-folder)
- [Supervision and teardown](#supervision-and-teardown)
- [Recipes](#recipes)
- [Using omkit with AI assistants](#using-omkit-with-ai-assistants): [MCP server](#mcp-server) · [Skill file](#skill-file)
- [Maps, trajectories and proofs (beta)](#maps-trajectories-and-proofs-beta)

**Reference**

- [CLI](#cli)
- [API](#api-reference): [`om`](#omname) · [`action`](#actionname) · [Activity](#activity) · [contexts](#contexts) · [`intent`](#intentname-fn) · [errors](#errors) · [`secret`](#secretschema) · [`defineConfig`](#defineconfigconfig)
- [Built-in actions (`omkit/actions`)](#built-in-actions-omkitactions)
- [Keeping secrets out of the record](#keeping-secrets-out-of-the-record)
- [Migrating from `om(name, body)`](#migrating-from-omname-body)

## Overview

An omkit workflow is called an **om**. It is a TypeScript file that takes your system through one task from start to finish, and you run it as often as you need. Each run gives you:

1. **The real system, running.** The om starts your servers and processes, waits until they answer, uses them, and stops them again.
2. **Checks made while it runs.** `assert` records whether something held, and `snapshot` keeps the state you saw. One failed check fails the run.
3. **A record.** Passed or failed, every run writes a folder of its own, so you can see later what happened and compare one run with another.

Typical uses:

- **Verifying critical flows**, the ones a team would otherwise check by hand after a change.
- **Running a development stack** of several servers, with real readiness checks between them.
- **Automating releases and maintenance**, with every run on record.
- **Giving a coding agent a way to check its work** against the running system.

## Features

**Runtime verification**

- **Checks on the running system.** Assertions count towards the run's verdict, and a failed run exits with code 1.
- **Real readiness.** Wait until a URL answers, a port is free or a line appears in a log, instead of sleeping for a fixed time.
- **Waits that fail instead of hanging.** Waiting on an action rejects when that action fails or is cancelled.
- **Supervision.** An unhandled failure stops the whole run and everything it started.

**Re-runnable tasks**

- **Plain TypeScript.** Workflows use `await`, `if` and loops. There is no YAML and no DSL.
- **Typed handoffs.** An action can publish a live value, such as a port, a client or a Playwright `Page`, and the next one receives it, typed.
- **Typed arguments.** Declare what a run needs [as a schema](#run-arguments). omkit asks for whatever is missing.
- **No repeated work.** A step can [skip itself](#skip-work-that-is-already-done) when its inputs haven't changed since the last success.

**Run records**

- **One folder per run.** Logs, structured results, snapshots and artifacts are kept together, with [secrets masked](#keeping-secrets-out-of-the-record).
- **A report for every reader.** It opens on a plain-language account of the run. The code and a timeline are one click away.

**AI assistants**

- **An MCP server**, so Claude and other MCP clients can discover your oms, run them and read the results.
- **A generated skill file** that tells an assistant what it can run in your project.

**In beta**

- **Maps, trajectories and proofs.** Describe the paths a product flow can take, and let runs show [which ones they proved](#maps-trajectories-and-proofs-beta) with the checks they already make.

omkit is the companion of [tskb](https://www.npmjs.com/package/tskb): tskb documents what a system **is**, and omkit shows whether it **works**. Each is useful without the other.

## Installation

```sh
npm install omkit
```

omkit requires Node.js 20.11 or later and is published as ESM only. The browser actions use `playwright-core` and need a local Chrome or Chromium.

## Quick start

This example starts a small shop, buys from it, and checks what happened. Then it breaks the shop to show what a failure looks like. Start in an empty folder:

```sh
npm init -y
npm pkg set type=module
npm install omkit
npm install --save-dev @types/node
mkdir shop
mkdir om
cd om
npx omkit init
```

### 1. The product

A shop with a checkout, and a list of the orders it stored:

```ts
// shop/server.ts
import { createServer } from "node:http";

const orders: { card: string; status: string }[] = [];

export function placeOrder(card: string) {
  if (card === "expired") return { status: "declined" };
  orders.push({ card, status: "paid" });
  return { status: "paid" };
}

createServer((req, res) => {
  const { pathname, searchParams } = new URL(req.url ?? "/", "http://localhost");
  const answer = pathname === "/checkout" ? placeOrder(searchParams.get("card") ?? "") : orders;
  res.end(JSON.stringify(answer));
}).listen(4000);
```

### 2. The om

It starts the shop, buys with a valid card and with an expired one, and checks the outcome of each:

```ts
// om/oms/checkout.ts
import { intent, om } from "omkit";
import { command, healthcheck } from "omkit/actions";

const get = (route: string) => fetch(`http://localhost:4000${route}`).then((r) => r.json());

om("checkout")
  .describe({ summary: "Start the shop, buy something, and check what it stored." })
  .run(async () => {
    // Start the real server, and wait until it really answers.
    const shop = command("npx tsx server.ts", { cwd: "../../shop" }).tag("shop");
    await healthcheck({ url: "http://localhost:4000" }).result;

    // Use it as a customer would, and check what happened.
    await intent("Buy with a valid card", async ({ assert, snapshot }) => {
      const answer = await get("/checkout?card=valid");
      const stored = await get("/orders");
      await snapshot("orders", stored); // kept with the run, to look at later
      assert(answer.status === "paid", "the customer is told it is paid");
      assert(stored.length === 1, "the order is stored");
    });

    await intent("Buy with an expired card", async ({ assert }) => {
      const before = await get("/orders");
      const answer = await get("/checkout?card=expired");
      const after = await get("/orders");
      assert(answer.status === "declined", "the customer is told it is declined");
      assert(after.length === before.length, "no order is added");
    });

    shop.cancel(); // nothing is left running, so the run ends
  });
```

`intent` names a group of calls by what they are for, so the log and the report read as steps.

### 3. Run it

From inside `om/`:

```sh
npx omkit run checkout
```

Among the output are the four checks:

```
  main/Buy-with-a-valid-card_76d7b9b2 · ⊨ pass · the customer is told it is paid
  main/Buy-with-a-valid-card_76d7b9b2 · ⊨ pass · the order is stored
  main/Buy-with-an-expired-card_43c9c55d · ⊨ pass · the customer is told it is declined
  main/Buy-with-an-expired-card_43c9c55d · ⊨ pass · no order is added
```

### 4. Look at the record

The run left a folder of its own under `om/logs/`:

```
om/logs/checkout-a5784dd2/2026-12-29/16-10-26/
├── report.html    the run as one page, to read or to share
├── result.json    the verdict, every step and its timing, for scripts and assistants
├── snapshots/     the orders, as they were when the checks ran
├── main.log       what happened, in order
└── …              a log for each step, and one for each kind of entry
```

The last line of the output is the path of `report.html`. Open it in a browser to see the page at the top of this README. [The run folder](#the-run-folder) lists every file.

### 5. Break it, and run it again

Delete the `orders.push(…)` line from the shop and run the same command. The customer is still told "paid", but nothing is stored:

```
  main/Buy-with-a-valid-card_428991aa · ⊨ pass · the customer is told it is paid
  main/Buy-with-a-valid-card_428991aa · ⊭ FAIL · the order is stored
```

The command exits with code 1, and the report says which step failed and on which check:

![The same run, failed: "1 of 4 checks failed", with the step "Buy with a valid card" marked and its failed check, "the order is stored", in red](https://raw.githubusercontent.com/mitk0936/tskb/main/references/omkit/report-checkout-failed.png)

Put the line back and run it once more. Each run has its own folder, so the failed run is still there to compare with the one that passed.

From here:

- [Start a development stack](#start-a-development-stack) with the same building blocks, and open it in a browser.
- [Let an AI assistant run your oms](#using-omkit-with-ai-assistants) and read the results.
- [Describe the paths of a flow](#maps-trajectories-and-proofs-beta) and see which ones a run proved (beta).

## Project setup

- **Keep omkit in a folder of its own**, such as `om/`, next to your code. `omkit init` configures it so that imports resolve from the folder above.
- **An om starts in the folder its file is in**, from the terminal and over MCP, so relative paths start there, like `../../shop` in the quick start. The `root` constant in the [recipes](#recipes) says the same thing in a way that also works when you run the file directly with `npx tsx`.
- **In a CommonJS project**, leave its `package.json` as it is and add `om/package.json` with `{ "type": "module" }`.
- **Run `npx omkit` with no arguments** for an interactive shell where you can search for an om, run it, and follow its progress.

## Concepts

| Term           | What it is                                                                                                                                      |
| -------------- | ----------------------------------------------------------------------------------------------------------------------------------------------- |
| **om**         | One runnable workflow, `om(name).run(body)`. Its body is the root of a run.                                                                     |
| **action**     | A named, typed unit of work, `action(name).run(exec)`. Defining it doesn't run it.                                                              |
| **Activity**   | What you get by **calling** an action: the live, running instance you observe and configure.                                                    |
| **intent**     | `intent(name, fn)`: groups one-off calls under the purpose they serve, with no reusable definition.                                             |
| **assertion**  | `assert(cond, message)`: a check recorded in the run. One that fails, fails the run, and the steps after it still run.                          |
| **snapshot**   | `snapshot(name, value)`: a value kept as JSON in the run folder, such as the state a check was made on.                                         |
| **run folder** | The on-disk record of one run, keyed by the om's name and the file that defines it.                                                             |
| **ref**        | A value an action publishes with `attach(...)` (a port, a client, a page). Others receive it from `.ref`.                                       |
| **event**      | A typed signal an action emits (`healthy`, `ready`). Observe it with `.on` or wait for it with `.once`.                                         |
| **tag**        | A label on an activity (`api`, `web:ready`), shown in logs, the report and the skill file.                                                      |
| **trajectory** | A product flow, such as checkout, drawn on your system's map as named **paths** of numbered steps ([beta](#maps-trajectories-and-proofs-beta)). |
| **proof**      | Inside a run: ties one path to the asserts and snapshots that showed it works ([beta](#maps-trajectories-and-proofs-beta)).                     |

Activities run in parallel. The om body stays in flight while you `await`, so the run never idles shut between steps.

## What a passing run tells you

That in this run, on the real system, these checks held. Its limits are worth knowing:

- **It is as strong as its checks.** omkit doesn't judge whether you checked enough. The report shows every check, so that a reviewer can.
- **It covers one run**, on that machine, with that data. After a change, run it again.

### Relation to end-to-end tests

omkit overlaps with end-to-end tests and doesn't replace them. A test reports pass or fail to its author. An om also starts and stops everything the check needs, and leaves a record that someone who didn't write it can follow. Tests suit the many small cases; omkit suits the few critical flows. An om can run your tests too, with `command("npm test")`.

## The run report

Every run writes a `report.html`: one file that opens straight from disk, needs no server, and can be zipped or attached to a pull request. It is meant for everyone who has to understand the run, whether or not they read its code.

| Tab            | Answers                                                             |
| -------------- | ------------------------------------------------------------------- |
| **Flow**       | What was this run for, what did it do, and did it work?             |
| **Timeline**   | When did each action run, and what did it do to the others?         |
| **Map** (beta) | Which paths through the product did it prove, and on what evidence? |

The ⓘ beside the title explains the page to a new reader: what a run is, what this om checks, how to read the current tab, and the terms the report uses.

### Flow

The report opens here. The run is drawn as a line with numbered stops, one for each step, in the order they started. A **Readable / Code** switch changes what stands beside each stop; the stops themselves stay in place.

**Readable** is the default. It introduces the run to someone who has never seen it:

![The Flow tab in its readable view: the run's summary, verdict, needs and side effects at the top, then each step with a sentence on what it is for, the checks that passed and the path it proves](https://raw.githubusercontent.com/mitk0936/tskb/main/references/omkit/report-flow.png)

- **The run** comes first: the om's summary, its verdict, how many steps, checks and paths it covered, and its other `.describe()` properties, such as needs and side effects. When it failed, a link leads to the step that did.
- **Each step** has its description and what came of it: the checks that passed, the check or error that failed, or that it was skipped, stopped or left running. A step that proved a path links to it on the map.
- **Names are written as titles.** `proveBareRun` becomes "Prove Bare Run", with the action's own name under it and its tags as labels.

Everything here comes from what the run recorded. To improve it, add a `.describe({ summary })` to your oms and actions.

**Code** shows the same steps beside the source that ran them:

![The Flow tab in its code view: the om's code beside the line, each call level with the step it started](https://raw.githubusercontent.com/mitk0936/tskb/main/references/omkit/report-flow-code.png)

- **Each call stands level with the step it started.** `<>` on a card opens that action's code in the same way, and long stretches between calls fold to `⋯ N more lines`.
- **Cards are titled by the call that started them.** An action the code calls by another name, such as one passed as a parameter, is titled by its own name.
- **Thin lines** lead from each `.result`, `.ref`, `once(...)` or ref call back to the step it uses.
- **Open file** shows the whole source file, with a search box. The same window opens from `<>` in the Timeline, where it also has the action's call site and returned value.

![The source window over the Flow tab: the om's file with its definition highlighted, and a search box](https://raw.githubusercontent.com/mitk0936/tskb/main/references/omkit/report-code.png)

Both views share these conventions:

- **Nested steps** are folded at first. `+3` on a card opens the three steps inside it.
- **Dashed cards** are what an action did itself: calls on another action's `.ref` (consecutive calls share one card), waits with `once(...)`, cancels, and the events it emitted.
- **Marks on the line** are the snapshots, assertions and artifacts of the step they sit on. A step that kept running while later ones started is marked where it ended.
- **Grey cards** did no work: a call that returned at once without starting any step, while another call of the same action did start some, or one that `.withCache(...)` skipped. They still count as passed. In the code view, hover one for the last line it printed.

### Timeline

![The Timeline tab: each action as a bar, its call site, tags and duration at the left, and the selected action's details at the right](https://raw.githubusercontent.com/mitk0936/tskb/main/references/omkit/report-timeline.png)

Every action is a bar on a clock. Each row shows how the code called it (`shop = api(…)`), its tags, status and duration, and marks for its events, snapshots, assertions and errors.

- **Links between actions** show who waited on whose event (`once`), who cancelled whom, and the method calls made on another action's `.ref`: a mark on the caller's row, with a dashed line to the target.
- **Details** lists what the selected action did, in order: the arguments it started with, the actions it called, its events, its errors, and what it returned.
- **The bottom panel** holds Errors, Assertions, Logs, Events and Snapshots, each with a filter. Log files and artifacts open in a new tab.

### Map

The Map tab is in beta, and is there only when the run has a [map](#maps-trajectories-and-proofs-beta). It lists every trajectory and path as proven, failed or not proven, and opens on the first path. A **Map / Diagram** switch shows the picked path in two ways, and keeps the path and the step you are on.

**Map** shows where the path runs in the system:

![The Map tab: one step of a path traced from the developer to the command that handles it, with the path's steps and the checks that proved it listed below](https://raw.githubusercontent.com/mitk0936/tskb/main/references/omkit/report-map.png)

**Diagram** shows the path alone, as who hands what to whom, with its verdict:

![The same path as a diagram: "Run an om from the terminal", stamped Proven, with a column for each place its parts run in](https://raw.githubusercontent.com/mitk0936/tskb/main/references/omkit/report-diagram.png)

- **Walk a path** with **Start** and **Next**, or the arrow keys. Each step is shown with its two ends and what they are. **Choose a path** shows every path to pick another from.
- **Click a part** of the map to read what it is. `<>` opens a code part's declaration; ⓘ shows a concept's properties and the paths that pass through it.
- **Parts look like what they do.** A queue is drawn as a conveyor, a guard as a yes-or-no sign, a cache as a glass case, and there are 15 more. omkit goes by the names in your code (`orderQueue`, `isValid`, `handleSave`), or by the `pattern` you give a landmark.
- **Below the map** are the path's steps and its evidence. Click an assertion to see it in its code, or a snapshot to see the state it recorded. **Checked in "…"** opens the step that made the checks, in Flow.

[MAPS.md](https://github.com/mitk0936/tskb/blob/main/packages/omkit/MAPS.md#in-the-report) describes the map in full.

### File format and size

- **The page is compressed.** The run's data, the code and the styles are packed inside the file and unpacked by the browser when it opens. This needs Chrome or Edge 80, Safari 16.4, Firefox 113, or later.
- **It can't be searched as text.** For scripts, assistants and `grep`, use the other files in the [run folder](#the-run-folder): `result.json`, `raw.jsonl` and the logs hold the same run.
- **Large text files are shortened.** A file over 64 KB is included up to its first 64 KB, with a note pointing at the full file in the run folder.
- **Colours have fixed meanings.** Red, amber and green only ever mean failed, cancelled and passed.
- **It works on a phone.** The tabs become icons, the panels fold, and the drawings keep their layout, to zoom and pan.

## The run folder

Every run writes a folder under the project that owns the config: `logs/<name>-<hash8>/<date>/<time>/`. Everything in it is masked for secrets before it is written; see [Keeping secrets out of the record](#keeping-secrets-out-of-the-record).

| File                                                          | Contents                                                                                                                                                                                                                                               |
| ------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `report.html`                                                 | The whole run as one self-contained page; see [The run report](#the-run-report).                                                                                                                                                                       |
| `result.json`                                                 | The run tree: each node's status, timing, args, tags, returned `value`, the `links` it made (ref calls, waits, cancels) and the `events` it emitted, `calledAt` and `definedAt` sites, its `.describe()`/`.mcp()`/`.args()` metadata, and the verdict. |
| `raw.jsonl`                                                   | Every log entry, machine-readable, in order.                                                                                                                                                                                                           |
| `main.log`, `<action>_<id>.log`                               | Human-readable timelines, one per node.                                                                                                                                                                                                                |
| `events.log`, `asserts.log`, `snapshots.log`, `artifacts.log` | One log per kind of entry, across the whole run.                                                                                                                                                                                                       |
| `snapshots/`                                                  | The JSON written by `snapshot(...)`.                                                                                                                                                                                                                   |

Because the folder is keyed by the om's name and its defining file, a script or an assistant can always find the latest run of an om, compare two runs of the same workflow, and answer questions from the record: whether the server passed its health check, which process stopped first, or which arguments a build ran with.

## Supervision and teardown

A failure that **nobody is watching** tears the whole run down and marks it failed. An activity is "watched" if, before it fails, you awaited its `.result`, `.ref` or `.once`, attached `.result.catch(...)`, or added an `on("error")` listener.

```ts
// Awaited: a failure throws here. Catch it to branch; the run stays green.
try {
  await command("npm test").result;
} catch {
  return;
}

// Fire-and-forget: if the dev server crashes, the run tears down.
command("npm run dev", { cwd: path.join(root, "web") }).tag("web");

// Owned: note the failure and carry on. (`fn` also runs on cancel; check `isCancelled`.)
flakyJob().result.catch((err) => console.warn("job failed, carrying on", err));
```

- **Success keeps the stack alive.** When the om body returns, the daemons it started keep running until Ctrl+C or `ctx.cancel()`.
- **Teardown is graceful.** Ctrl+C or `cancel()` aborts every signal, kills processes, unblocks waits, and always writes the run record. Nodes get a 5-second grace period to settle.
- **Write abort-aware daemons.** A daemon should stop when `signal` fires. Check `signal.aborted` before adding the listener, or a cancel that lands earlier is missed.
- **Misplaced starts raise a warning.** An action started after the step that called it had finished (usually a missing `await`), or by something made before the run, such as a shared queue, gets a warning: in the terminal, in the report's Errors tab, and under `warnings` in `result.json`. The run still passes. To start something later on purpose, do it from an `.on(...)` handler.

## Recipes

### Start a development stack

This om starts two dev servers, waits until the app answers, then opens it in Chrome and hands the live page to the next step. It keeps running until you press Ctrl+C:

```ts
// om/oms/dev.ts
import path from "node:path";
import { om } from "omkit";
import { command, healthcheck, browser, chromePage, drivePage } from "omkit/actions";

const root = path.join(import.meta.dirname, "../.."); // the project's folder, above om/

om("dev")
  .describe({ summary: "Start the API and web app, then check the home page." })
  .run(async ({ assert }) => {
    // Daemons: they keep running until the run is torn down.
    command("npm run dev", { cwd: path.join(root, "api") }).tag("api");
    command("npm run dev", { cwd: path.join(root, "web") }).tag("web");

    // A gate: resolves when the app answers, rejects if it never does.
    await healthcheck({ url: "http://localhost:3000" }).tag("web:ready").result;

    // A typed handoff: `.ref` is the live Browser, then the live Page.
    const chrome = browser({ headless: false });
    const page = chromePage("app", await chrome.ref, { url: "http://localhost:3000" });

    const home = await drivePage({ target: await page.ref, js: "document.title", screenshot: true })
      .result;
    assert(home.title.length > 0, "the home page has a title");

    console.log("stack is up, press Ctrl+C to stop");
  });
```

The recipes below use the same `root`.

### Skip work that is already done

`withCache` fingerprints the inputs and skips the body when nothing changed since the last success:

```ts
const build = action("build").run(({ proc }) => proc("tsc", { cwd: root })`tsc -b`);

om("build").run(async () => {
  const out = await build().withCache(path.join(root, "src")).result;
  if (out === undefined) console.log("no changes, skipped the build");
});
```

### Wait for an event

`once` resolves when the event fires and rejects if the action fails first, so the wait never hangs:

```ts
const db = database().tag("db");
await db.once("ready");
await seed(db.ref).result;
```

### React to file changes

```ts
import { watchDir } from "omkit/actions";

om("watch").run(() => {
  watchDir(path.join(root, "src")).on("update", (file) => console.log(`changed: ${file}`));
  // the body returns; the watcher keeps the run alive until Ctrl+C
});
```

### Deploy only when the tests pass

```ts
om("ship").run(async () => {
  try {
    await command("npm test", { cwd: root }).result;
  } catch {
    return; // stop here; the run still passes, because the failure was observed
  }
  await command("./deploy.sh", { cwd: root }).result;
});
```

### Ask for confirmation

`prompt` falls back to its default when nobody answers, so it never blocks CI or an agent-driven run:

```ts
import { prompt } from "omkit/actions";

om("deploy").run(async () => {
  const answer = await prompt({
    kind: "choice",
    message: "Deploy to production?",
    choices: ["no", "yes"],
    default: "no",
    timeoutMs: 10_000,
  }).result;
  if (answer === "yes") await command("./deploy.sh", { cwd: root }).result;
});
```

### Read multi-line input

`kind: "multiline"` reads until `until` says stop: parseable JSON (the default), a sentinel line, or a predicate:

```ts
const blob = await prompt({
  kind: "multiline",
  message: "Paste the service config",
  hint: "{ host: string; port: number }",
  until: "json", // or "." to end on that line, or (text) => text.length > 500
}).result;
```

## Using omkit with AI assistants

A coding agent works in a loop: change something, run it, look at what happened, and repeat. The loop is only as good as the evidence it gets back. omkit gives the agent a structured record of a real run instead of terminal output to interpret.

```
        ┌──────────── change the code ◀────────────┐
        ▼                                           │
  run an om (run_om)  ──▶  read the record  ──▶  did every check pass?
                           result.json, logs,       no: fix what the evidence points at
                           snapshots                yes: done, with the run folder to show for it
```

- **Discovery.** The [skill file](#skill-file) lists every workflow you expose, its arguments and what it calls.
- **Execution.** The agent runs the same workflows as you do, through the [MCP server](#mcp-server) or the CLI. An unhandled failure ends the run, so an unattended loop doesn't get stuck.
- **Evidence.** Every run leaves the same files, and over MCP the newest is always at `omkit://runs/{run}/latest/{file}`.
- **Questions.** A `prompt` raised during a run reaches whoever is driving it, and its default keeps an unattended loop moving.

### MCP server

`omkit mcp` serves a project over the [Model Context Protocol](https://modelcontextprotocol.io). Claude and other clients can discover your oms, run one, and read what the run produced.

**Nothing is exposed by default.** Add `.mcp()` to an om or action; without it the server neither lists nor runs it.

```ts
om("smoke-test")
  .describe({ summary: "Boot the app and run the smoke suite" })
  .args(z.object({ headless: z.boolean().default(true) }))
  .mcp() // now an assistant can run it
  .run(async (ctx, { headless }) => {
    /* … */
  });
```

`mode` defaults to `"settling"`, for a run that finishes on its own. Declare `.mcp({ mode: "long-lived" })` for a server or a watcher; `run_om` refuses those and points to `start_om`.

Point your client at the project:

```json
{
  "mcpServers": {
    "omkit": { "command": "npx", "args": ["--no", "--", "omkit", "mcp"] }
  }
}
```

If the project sits in a subfolder, name its config: `["--no", "--", "omkit", "mcp", "--tsconfig", "om/tsconfig.omkit.json"]`. The server takes its project root from that config and resolves `logs/` under it, so runs started from the terminal and runs started by an assistant land in the same tree.

| Tool                    | What it does                                                                                                                                         |
| ----------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------- |
| `list_oms(match)`       | Exposed oms and actions: summary, mode, and the JSON Schema of their arguments. `match` keeps only the ones with that text in their name or summary. |
| `run_om(name, args)`    | Run a settling entry to completion; returns its verdict and assertion tally.                                                                         |
| `start_om(name, args)`  | Start anything and return a handle immediately.                                                                                                      |
| `get_run(run, waitMs)`  | Status and run folder; once settled, the verdict and links to the files the run produced. `waitMs` waits for the run to settle.                      |
| `tail_run(run, cursor)` | Log lines since `cursor`: live while running, from `raw.jsonl` once settled.                                                                         |
| `cancel_run(runId)`     | Tear a run down; it still writes its run folder.                                                                                                     |
| `prune_runs(...)`       | Delete old run folders, with the same choices as `omkit prune`.                                                                                      |

The tool list stays at seven however many oms you have, so call `list_oms` first to get each entry's argument schema.

To run several oms side by side, start each one, then wait for each. (A client may queue `run_om` calls, so those can end up running one after the other.)

```text
start_om({ name: "test:api" })               → { runId: "3f9c1a2b", … }
start_om({ name: "test:web" })               → { runId: "8d04e7c5", … }

get_run({ run: "3f9c1a2b", waitMs: 50000 })  → { status: "settled", ok: true, folder: "…", … }
get_run({ run: "8d04e7c5", waitMs: 50000 })  → { status: "running", folder: "…", … }  time is up: ask again
```

`get_run` answers as soon as the run settles, or `running` when the time is up. It never stops the run, not even when the client drops the call. Your client may have its own limit for one call, so make a long wait several calls.

- **Run folders are resources.** `omkit://runs/{run}/latest/{file}` reads from an om's newest run, and `omkit://runs/{run}/{date}/{time}/{file}` from a specific one. `{file}` can be in a subfolder, like `snapshots/1-state.json`. Reads are confined to the project's `logs/`, size-capped and read-only.
- **While a run is going,** milestones arrive as progress notifications, cancelling a `run_om` request tears its run down, and a `prompt` raised mid-run reaches the client as an elicitation.

To exercise the tools by hand, use the [MCP Inspector](https://github.com/modelcontextprotocol/inspector): `npx -y @modelcontextprotocol/inspector npx --no -- omkit mcp`. On Windows, if it can't spawn the `npx` shim, point it at `node node_modules/omkit/dist/cli/index.js mcp`. Closing the Inspector tears down anything it started.

### Skill file

`list_oms` tells an assistant what it can run, at the cost of a round trip. `omkit skill` writes the same answer to a file the assistant already has in context:

```sh
omkit skill          # writes .claude/skills/omkit-runs/SKILL.md
omkit skill --check  # exits non-zero when it no longer matches the project
```

Each exposed workflow gets its summary, argument shape, source path and an outline of what it calls, read statically with the `.tag(...)` names you wrote:

```
### `tskb:build` — settling

Rebuild the tskb knowledge graph from this repo's .tskb.tsx docs.

- **Defined in:** `om/oms/tskb-build.ts`
- **Args:** `{ verbose?: boolean, projectName?: string }`
- **Calls:** `watchDir` [watch:build:daemon] → `buildDocs` [build]
```

Generating it runs nothing. Commit it, and put `--check` in a pre-commit hook or CI. Its `registry-hash` covers your declarations rather than the rendered markdown, so reformatting doesn't trip the check. The one field to edit by hand is the frontmatter `description`, which decides when an assistant loads the file; regeneration keeps it.

## Maps, trajectories and proofs (beta)

> **Beta.** `omkit/maps` works on top of everything above, and no om needs it. Its API may change between minor releases.

A run's log says what happened. A **map** says where it happened, and a **trajectory** says how a product flow moves through your code. With both, a run can show which paths of a flow it proved, which broke, and which it didn't try.

### Prove a path

This adds a map to the om from the [quick start](#quick-start). It describes the two ways a checkout can go, and proves the first with the checks the om already made. The expired card is left out here, to show how the report treats a path that nothing proved:

```ts
// om/oms/checkout.ts
import { intent, om } from "omkit";
import { command, healthcheck } from "omkit/actions";
import { Boundary, Code, Concept, Map } from "omkit/maps";
import type { placeOrder } from "shop/server.js";

// Where things run, and what is there.
const Shop = Map(
  Boundary("browser", { type: "application" }),
  Boundary("api", { type: "service" })
);
const { customer } = Shop.at("browser", { customer: Concept("Customer", { type: "actor" }) });
const { checkout, orders } = Shop.at("api", {
  checkout: Code<typeof placeOrder>("Checkout"), // tied to the real function
  orders: Concept("Orders", { type: "storage" }),
});

// The ways a checkout can go.
const Checkout = Shop.trajectory("Checkout", { desc: "A customer pays for their cart." })
  .path("card accepted", (p) =>
    p
      .from(customer)
      .to(checkout, "pays by card")
      .to(orders, "stores the paid order")
      .from(checkout)
      .to(customer, "says it is paid")
  )
  .path("card declined", (p) =>
    p.from(customer).to(checkout, "pays by card").to(customer, "says it is declined")
  );

const get = (route: string) => fetch(`http://localhost:4000${route}`).then((r) => r.json());

om("checkout")
  .describe({ summary: "Start the shop, buy something, and check what it stored." })
  .trajectories(Checkout)
  .run(async () => {
    const shop = command("npx tsx server.ts", { cwd: "../../shop" }).tag("shop");
    await healthcheck({ url: "http://localhost:4000" }).result;

    await intent("Buy with a valid card", async ({ assert, snapshot }) => {
      const answer = await get("/checkout?card=valid");
      const stored = await get("/orders");
      Checkout.proof("card accepted", [
        assert(answer.status === "paid", "the customer is told it is paid"),
        assert(stored.length === 1, "the order is stored"),
        await snapshot("orders", stored),
      ]);
    });

    shop.cancel();
  });
```

The report now has a **Map** tab. Its **Diagram** view draws the path with its verdict:

![The path "Checkout: card accepted", stamped Proven, drawn as a customer paying by card, the checkout storing the paid order, and the customer being told it is paid](https://raw.githubusercontent.com/mitk0936/tskb/main/references/omkit/report-proven.png)

When a check behind a path fails, the path is stamped Broken, with that check below it:

![The same path stamped Broken, with the check that failed below it: "the order is stored"](https://raw.githubusercontent.com/mitk0936/tskb/main/references/omkit/report-broken.png)

The list beside the diagram also has "card declined", under **Not proven in this run**. To prove it, pay with `card=expired` as the quick start does, and pass those checks to `Checkout.proof("card declined", […])`.

### In a larger project

Give the map and each trajectory a file of its own:

- **The map** says once where things run, as nested boundaries.
- **Each use case is its own trajectory**, with a named path for each way it can go (where the code branches). A path is a list of numbered steps, anchored to your real code by type.
- **Runs prove the paths** with the asserts and snapshots they already make.

```ts
// om/map.ts
import { Boundary, Map } from "omkit/maps";

export const ShopMap = Map(
  Boundary("browser", { type: "application", desc: "The storefront web app" }),
  Boundary("cloud", { type: "environment" }, [
    Boundary("api", { type: "service", desc: "The shop's HTTP API" }),
    Boundary("database", { type: "database" }),
  ])
);
```

```ts
// om/actions/checkout/trajectory/checkout.trajectory.ts
import type { submitCheckout } from "web/src/checkout/submit.js";
import type { OrderService } from "api/src/orders/service.js";
import { Code, Concept } from "omkit/maps";
import { ShopMap } from "../../../map.js";

const browser = ShopMap.at("browser", {
  customer: Concept("Customer", { type: "actor" }),
  submit: Code<typeof submitCheckout>("Submit checkout"),
});
const api = ShopMap.at("api", { place: Code<OrderService["place"]>("Place order") });
const db = ShopMap.at("database", { orders: Concept("orders table", { type: "storage" }) });

// one trajectory per use case; its paths are where the code branches (accepted or declined)
export const Checkout = ShopMap.trajectory("Checkout", { desc: "A customer pays for their cart" })
  .path("card accepted", (p) =>
    p
      .from(browser.customer)
      .to(browser.submit)
      .to(api.place, "POST /api/checkout")
      .to(db.orders, "INSERT")
      .from(api.place)
      .to(browser.submit, "201 Created")
  )
  .path("card declined", (p) =>
    p
      .from(browser.customer)
      .to(browser.submit)
      .to(api.place, "POST /api/checkout")
      .to(browser.submit, "402 Payment Required")
  );
```

```ts
// in a run, where the evidence is
Checkout.proof("card accepted", [
  ctx.assert(row?.status === "paid", "the order was stored as paid"),
  await ctx.snapshot("order", row),
]);
```

Code is named by type only (`import type`), so it is never loaded, and omkit finds each declaration in your source when the run finishes. `omkit init` sets the tsconfig up so imports resolve from your repository root. Each proof is a node in the run's log and timeline, and the report's [Map tab](#map) lists every path as proven, failed or not proven.

The full guide covers the map, landmarks, trajectories, proofs, importing your code, the run record, the report, and how to write trajectories that explain: **[Maps, trajectories and proofs](https://github.com/mitk0936/tskb/blob/main/packages/omkit/MAPS.md)** (also shipped as `MAPS.md` in the package). For a real example, see how omkit [maps and proves its own runtime](https://github.com/mitk0936/tskb/tree/main/om/models/omkit-runtime).

### What a proof establishes

A proof states that in this run, these checks held for this path. The limits of [any run](#what-a-passing-run-tells-you) apply, and two more:

- **The steps are your description.** Code that a path names has to exist, or `omkit check` reports an error. omkit doesn't trace whether the code really makes those calls.
- **Gaps stay visible.** List a trajectory on an om with `.trajectories(…)`, and the paths the run didn't prove are shown as not proven.

## CLI

The `omkit` bin works on a project described by a `tsconfig.omkit.json` that includes your `oms/` and `actions/`. Pass `--tsconfig <path>` to use another config.

| Command               | What it does                                                                                                                                                                                                                                                                                                                                                                                                                                  |
| --------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `omkit` / `omkit run` | Full-screen interactive shell: fuzzy-search oms by name or summary in the field at the bottom, see the highlighted one's summary, file and the actions it calls, then run it, watch its milestones live, and answer its prompts in that same field. When it ends or you stop it, a result panel shows the outcome and last logs until you go back to the search. PgUp/PgDn scroll the session; the last run's recap is printed when you quit. |
| `omkit run <om>`      | Run one om by name or file path, with your terminal attached.                                                                                                                                                                                                                                                                                                                                                                                 |
| `omkit ls`            | List the discovered oms and actions. It reads only the syntax of the files your config lists: it never imports your code or type-checks it, so an om with a type error is still listed. `--describe` adds summaries and MCP exposure.                                                                                                                                                                                                         |
| `omkit check`         | Type-check the project (`tsc --noEmit`) and list the errors in its own files. It is the only command that reports type errors: `ls`, the picker, the skill file and MCP don't.                                                                                                                                                                                                                                                                |
| `omkit init`          | Scaffold `tsconfig.omkit.json` (resolving imports from the repo root), `oms/dev.ts` and `actions/hello.ts`. Never overwrites existing files.                                                                                                                                                                                                                                                                                                  |
| `omkit skill`         | Generate `.claude/skills/omkit-runs/SKILL.md`; see [Skill file](#skill-file). `--check` fails when it is out of date.                                                                                                                                                                                                                                                                                                                         |
| `omkit prune`         | Delete old run folders from `logs/`: older than a week by default, `--older-than 12h`/`2w` for another age, `--all` for every run, `--keep-latest` to spare each om's newest, `--dry-run` to only list. Runs still going are never touched.                                                                                                                                                                                                   |
| `omkit mcp`           | Serve the project over MCP on stdio.                                                                                                                                                                                                                                                                                                                                                                                                          |
| `omkit help`          | Print the command overview (also `--help` / `-h`).                                                                                                                                                                                                                                                                                                                                                                                            |

When `logs/` holds runs older than a week, the interactive shell first asks whether to prune them (or prune them but keep each om's newest run) before showing the picker.

Both run paths start the om in its own child process. The picker **supervises** it, piping its output into the live view and answering its prompts. `omkit run <om>` runs it **bare**, handing it your terminal.

`omkit check` keeps TypeScript's incremental state in `node_modules/.cache/omkit/`, so the next check only re-checks the files that changed and the files that import them. It checks your project's own files, the ones the config lists, and not the files they import. Set `OMKIT_CACHE_DIR` to keep it elsewhere, or `OMKIT_NO_CACHE=1` to turn it off.

## API reference

### `om(name)`

```ts
import { om } from "omkit";

om(name: string): OmBuilder
```

Returns a builder. Chain configuration, then finish with `.run(body)`, which launches the run.

| Method                      | Purpose                                                                                                                                                                                                      |
| --------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `.describe({ summary, … })` | A one-line summary, shown by `omkit ls --describe`, the skill file, MCP and the report. Any further props (`owner`, `docsUrl`, `needs: [...]`) are listed under it in the interactive picker and the report. |
| `.args(schema)`             | A zod schema for the run's inputs. **Resolved at runtime**; see below.                                                                                                                                       |
| `.mcp({ mode? })`           | Expose this om over MCP. `mode` is `"settling"` (default) or `"long-lived"`.                                                                                                                                 |
| `.run(body)`                | Launch the run. `body(ctx, args?)` receives an [`OmContext`](#contexts) and, after `.args()`, the typed args.                                                                                                |

`.run()` returns a promise that resolves once the run has torn down and written its record. It never rejects: failures are recorded in the run and set the process exit code. Whatever the body returns is recorded as the run's `value` in `result.json`.

The run's identity is its name plus the file that defines it. Logs land in `logs/<name>-<hash8>/…`, so same-named oms in different files never share a folder, and moving the call within its file doesn't change the hash.

#### Run arguments

```ts
import { z } from "zod";

om("seed")
  .args(z.object({ rows: z.number(), truncate: z.boolean().default(false) }))
  .run(async (ctx, { rows, truncate }) => {
    await command(`./seed.sh --rows ${rows}${truncate ? " --truncate" : ""}`).result;
  });
```

Each field is filled from the first source that can answer:

1. **Supplied:** `OMKIT_ARGS`, a JSON object in the environment. It is read once at run start and then cleared, so a subprocess doesn't inherit one om's args and resolve them against another's schema.
2. **Defaults:** anything the schema defaults is never asked about.
3. **Prompt:** whatever is still missing, one field at a time, with a one-line type sketch (`rows (number)`). Objects and arrays are asked for as a multiline JSON block; paste it, or answer with the path to a JSON file. A blank answer re-asks rather than coercing. Resolution gives up after three rounds.
4. **Fail:** if nobody can be asked (no supervising picker and no TTY), the run fails, naming every unresolved field.

Resolution happens inside the run, so prompts and answers land on the run's timeline, and the resolved values are recorded in `result.json` and the `main.log` header. A field marked with [`secret(...)`](#secretschema) is recorded as `‹secret:FIELD›` and asked for with a hidden prompt.

### `action(name)`

```ts
import { action } from "omkit";

action(name: string): ActionBuilder
```

| Method                      | Purpose                                                                                                     |
| --------------------------- | ----------------------------------------------------------------------------------------------------------- |
| `.describe({ summary, … })` | A one-line summary, plus any further props, carried onto every run of this action and listed in the report. |
| `.emits<Events>()`          | Declare the events this action emits, as a type: `{ ready: number; error: string }`.                        |
| `.ref<Handle>()`            | Declare the type of the value this action publishes with `attach`.                                          |
| `.args(schema)`             | Pin `.run`'s argument to a zod schema's type. **Type-level only** in code; see below.                       |
| `.mcp({ mode? })`           | Expose this action over MCP as a runnable tool.                                                             |
| `.run(exec)`                | Bind the implementation. Returns an **Action**: a function you call to launch it.                           |

`exec(ctx, ...args)` receives an [`ActionContext`](#contexts) and the arguments the action was called with. Its return value is the activity's result.

```ts
import { action } from "omkit";

export const server = action("server")
  .describe({ summary: "Serves the API and publishes its port." })
  .emits<{ listening: number }>()
  .ref<number>()
  .run(async ({ attach, emit, signal }, port: number) => {
    await listen(port); // start serving…
    emit("listening", port); // …announce it…
    attach(port); // …publish the port to whoever awaits `.ref`…
    await new Promise((r) => signal.addEventListener("abort", r)); // …and stay up until teardown
  });

const s = server(4000); // calling launches it and returns the live Activity
```

`.args(schema)` types the call site; launching an action in code neither validates nor prompts. When every field is optional the argument can be left out, and the body receives `{}`. A `.default()` field stays required in code, because defaults are only applied when args are parsed. The exception is an action run as an MCP tool: the JSON an assistant sends is parsed through the same schema, so `.default()`s are filled and bad values are refused before the body runs. Prompting for arguments is an om-level feature.

An Action also exposes `actionName`, `definedAt` (`file:line` of its `.run`), `description` and `mcp`, for tooling.

### Activity

Calling an action returns an `Activity<Result, Events, Handle>`:

| Member                | Type / behavior                                                                                                                                                       |
| --------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `id`                  | The node's id in the run, e.g. `server_9f3c1a2b`.                                                                                                                     |
| `result`              | `Promise<Result>`. Resolves with the return value; **rejects** with the error on failure, or `CancelledError` on cancel.                                              |
| `ref`                 | `Promise<Handle>`. Resolves when the action calls `attach`; **rejects** on failure or cancel. Resolves `undefined` on success if nothing was attached.                |
| `once(event)`         | `Promise<payload>`. The next emit of `event`. If the activity settles first, resolves `undefined` on success and **rejects** on failure. `once("done")` is `.result`. |
| `on(event, handler)`  | Subscribe to every emit, including the system events `done`, `error` and `attached`. What the handler starts or prints belongs to the step that subscribed.           |
| `tag(name)`           | Add a label. Chainable.                                                                                                                                               |
| `withCache(...paths)` | Skip the body when these input paths are unchanged since the last success (the result is then `undefined`). Chain it before the first `await` after launching.        |
| `cancel()`            | Abort this activity and everything it launched.                                                                                                                       |

The body starts one microtask after the call, so `.tag(...)` and `.withCache(...)` chained in the same expression apply before it runs.

**Events replay their latest value.** An event's most recent payload (like `healthy`) is replayed to a listener that subscribes late, so `await probe.once("healthy")` works even after the probe passed.

**About `.ref`.** The value `.ref` resolves to is a thin, shallow wrapper over what the action attached:

- Every reader gets the same wrapper.
- Methods run bound to the real object, so private fields keep working.
- Each public method call that another action makes on it is recorded in the run: who called, from which line, and how long it took.
- Return values are not wrapped, and recording stops after 500 calls per handle.

The wrapper is not `===` to the original object, so code that compares it against a reference obtained some other way will see two different objects.

### Contexts

The action `exec` receives an `ActionContext`; the om body receives an `OmContext`.

| Member                        | `ActionContext` | `OmContext` | Purpose                                                                                                                                                                                                             |
| ----------------------------- | :-------------: | :---------: | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `signal`                      |        ✓        |      ✓      | `AbortSignal` that fires on cancel or teardown. Honor it to stop early.                                                                                                                                             |
| `untilAborted()`              |        ✓        |      ✓      | Resolves when `signal` fires: `await ctx.untilAborted(); cleanup()`. Code after the await stays attributed to this node, unlike an `"abort"` listener. Also exported standalone as `untilAborted(signal)`.          |
| `logs`                        |        ✓        |      ✓      | The run's combined log, read-only: `logs.subscribe({ replay? })` is an async iterable of entries.                                                                                                                   |
| `tag(name)`                   |        ✓        |      ✓      | Tag this node.                                                                                                                                                                                                      |
| `assert(cond, message)`       |        ✓        |      ✓      | Record a pass or fail in the run's verdict and return its record. Never throws.                                                                                                                                     |
| `snapshot(name, value)`       |        ✓        |      ✓      | Write `value` as JSON into the run folder; resolves its record (`.file` is the path).                                                                                                                               |
| `artifact(name, file, opts?)` |        ✓        |      ✓      | Label a file you wrote (optional `description`, MIME inferred). It appears in `result.json` and the report.                                                                                                         |
| `artifactsFolder`             |        ✓        |      ✓      | Absolute path of the run's output folder. Write artifacts here.                                                                                                                                                     |
| `secret(value, label?)`       |        ✓        |      ✓      | Register a secret: from now on it is masked as `‹secret:LABEL›`, and lines already recorded are rewritten before the promise resolves. See [Keeping secrets out of the record](#keeping-secrets-out-of-the-record). |
| `emit(event, payload)`        |        ✓        |             | Emit one of the action's declared events.                                                                                                                                                                           |
| `attach(handle)`              |        ✓        |             | Publish the action's handle and resolve its `.ref`. The first call wins.                                                                                                                                            |
| `proc(name, opts?)`           |        ✓        |             | Spawn a child process: ``proc("tsc")`tsc -b` `` ([zx](https://github.com/google/zx) syntax). Its output goes to this action's log, and it is killed on teardown.                                                    |
| `cancel()`                    |                 |      ✓      | Tear the whole run down.                                                                                                                                                                                            |

`console.*` inside an action or the om body is captured and attributed to that node's log.

### `intent(name, fn)`

```ts
import { intent } from "omkit";

const rows = await intent("seed catalog", async (ctx) => {
  await db.reset();
  return db.seed(40);
});
```

Names the intent behind a group of calls that aren't worth a reusable `action(...)`, so the run's log, flow and timeline read as what the workflow meant to do, not as a flat list of calls. `fn(ctx)` runs as its own node, with its own log, tags and error boundary. It returns a promise of `fn`'s result that rejects on failure or cancel, and its source location is where you wrote it.

`step(name, fn)` is the earlier name. It is still exported as a deprecated alias with the same behavior.

### Errors

```ts
import { CancelledError, isCancelled } from "omkit";
```

A cancelled activity rejects `.result`, `.ref` and `.once` with `CancelledError`. `isCancelled(err)` tells an intentional stop apart from a real fault.

### `secret(schema)`

```ts
import { secret } from "omkit";

om("deploy").args(z.object({ deployKey: secret(z.string().describe("The deploy key")) }));
```

Marks a zod schema as secret and returns it, keeping any description it has. It works at any depth: a top-level field, a field of a nested object, the items of an array or the values of a record, and through `.optional()`, `.nullable()` and `.default()`. Each value is masked as `‹secret:PATH›`, where the path names where it sits: `deployKey`, `creds.deployKey`, `keys.*`.

- **In an om's args,** the values are registered before the run records its args. A field holding a secret, anywhere inside it, is asked for with a secret prompt, and the skill file lists it as one an assistant must not pass.
- **In an action's args,** the values are registered when the action launches, before anything about the launch is recorded. An action can't ask for them.

Only string values can be registered; for any other value the run logs a warning. The JSON schema carries `"x-omkit-secret": true` where it is marked.

### `defineConfig(config)`

```ts
import { defineConfig } from "omkit";

export default defineConfig({ redaction: { keys: ["sessionId"] }, plugins: [] });
```

Types the default export of `omkit.config.ts` (`OmkitProjectConfig`) and returns it unchanged. See [`omkit.config.ts`](#omkitconfigts) for what goes in it.

## Built-in actions (`omkit/actions`)

Ready-made actions built on the same engine, called _batteries_ in omkit's source and docs. For anything else, write your own with `action(...)`.

| Action                                                                            | Does                                                                                                                                                                                                                              | Events                                           | `.ref` / result                              |
| --------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------ | -------------------------------------------- |
| `command(cmd, { args?, cwd?, env? })`                                             | Runs a shell command, or an executable when `args` is given, as an action named after it. Output goes to its log; killed on teardown.                                                                                             | —                                                | Rejects on a non-zero exit.                  |
| `healthcheck({ url \| host+port+path, status?, body?, intervalMs?, timeoutMs? })` | Polls until the endpoint answers with a matching status (and body).                                                                                                                                                               | `healthy`                                        | Result `{ url, status, attempts }`.          |
| `portFree(port, { host?, intervalMs?, timeoutMs? })`                              | Polls until nothing listens on the port, so a restart can rebind.                                                                                                                                                                 | `free`                                           | Result `{ port, host, attempts }`.           |
| `pollUntil(description, predicate, { intervalMs?, timeoutMs? })`                  | Calls `predicate(signal)` until it returns something other than `false`, `null` or `undefined`. The node is named after `description`.                                                                                            | —                                                | Result: the predicate's value.               |
| `untilLog(matcher, { timeoutMs?, replay? })`                                      | Waits for the first run-log entry matching `matcher(entry)`.                                                                                                                                                                      | `match`                                          | The matching entry.                          |
| `tailLog(file, { fromStart?, encoding?, debounceMs?, pollMs?, diagnostics? })`    | Tails a file another process writes and folds its lines into the run log. Waits for the file and its folder, also after they are deleted.                                                                                         | —                                                | —                                            |
| `watch(file, { onCreate?, onUpdate?, onDelete?, onMissing? })`                    | Watches one file. Waits for it and its folder when missing, and survives either being deleted and recreated.                                                                                                                      | —                                                | —                                            |
| `watchDir(dir, { debounceMs? })`                                                  | Watches a directory tree and survives it being wiped and recreated.                                                                                                                                                               | `ready`, `create`, `update`, `delete`, `removed` | —                                            |
| `prompt({ kind?, message, choices?, default?, timeoutMs?, until?, secret? })`     | Asks in the terminal (or the picker, or the MCP client). `kind` is `"input"`, `"choice"` or `"multiline"`. Falls back to `default` on timeout. `secret: true` hides the answer and keeps it out of the record (not for `choice`). | —                                                | Result: the answer.                          |
| `browser({ headless?, channel?, executablePath?, args? })`                        | Launches Chromium with Playwright (defaults to the installed Chrome); closed on teardown.                                                                                                                                         | —                                                | `.ref`: the live `Browser`.                  |
| `chromePage(label, source, { url?, match? })`                                     | Opens or attaches to a page. `source` is a CDP address, a `Browser`, a `BrowserContext` or a `Page` (an Electron window works too).                                                                                               | `navigated`, `console`, `pageerror`              | `.ref`: the live `Page`.                     |
| `drivePage({ target \| match \| url, js, screenshot? })`                          | Evaluates `js` in a page and optionally saves a screenshot as an artifact.                                                                                                                                                        | —                                                | Result `{ value, title, url, screenshot? }`. |

Batteries tag their own runs with what tells one call from another, so that two of them can be told apart in the logs and the report: `healthcheck` and `chromePage` the address (`localhost:3000`), `portFree` the port, `watch`, `watchDir` and `tailLog` the path, `command` the folder it runs in (`in api`), `browser` the browser, `headless` and its CDP port. Your own `.tag(...)` comes first; theirs follows it.

## Keeping secrets out of the record

The run record is written to disk and often travels: a report attached to a pull request, a folder an assistant reads. So omkit masks secrets on their way in. Every log line, arg, return value, snapshot, failure, and file in the run folder goes through the same redactor before it is written, and a masked value shows as a placeholder that says why: `‹secret:NPM_TOKEN›`, `‹redacted:key›`, `‹redacted:pattern:github-token›`.

Runnable examples of everything below are in [`examples/redaction`](https://github.com/mitk0936/tskb/tree/main/packages/omkit/examples/redaction).

### What's automatic

- **Env vars with secret-looking names.** At run start, every env var whose name ends in `_TOKEN`, `_SECRET`, `_PASSWORD`, `_PASSWD`, `_SECRET_KEY`, `_ACCESS_KEY`, `_PRIVATE_KEY`, `_API_KEY`, `_APIKEY`, `_CREDENTIALS` or `_CONNECTION_STRING`, or is named `GITHUB_TOKEN`, `NPM_TOKEN`, `ANTHROPIC_API_KEY` or `OPENAI_API_KEY`, is a secret. Its value becomes `‹secret:NAME›` wherever it shows up.
- **Key names.** In snapshots, args, return values, and JSON and HAR files in the run folder, what sits under a key such as `authorization`, `cookie`, `set-cookie`, `password`, `secret`, `token`, `api_key`, `x-api-key`, `access_token` or `private_key` is masked as `‹redacted:key›`, at any depth: every string and number in it, while lists and objects keep their shape, so a HAR file stays valid. Case, `-` and `_` don't matter. A HAR file's `authorization` header and its cookies are covered.
- **Token formats.** A value nobody registered, but shaped like a GitHub, npm, Anthropic, OpenAI, AWS, Slack, Google or Stripe live key, a JWT, a PEM private key, or a password in a URL (`://user:pass@`), becomes `‹redacted:pattern:RULE›`. The report warns of it in its Errors tab, with a "1 warning" link beside the run's status: register the value instead, so it is masked by name.

A known value is masked in its base64, URL-encoded and JSON-escaped forms too. A value shorter than 6 characters is not registered, because it would mask ordinary text; the run logs a warning that names it, never the value.

### Marking your own secrets

```ts
import { z } from "zod";
import { action, om, secret } from "omkit";
import { prompt } from "omkit/actions";

const login = action("login").run(async (ctx, user: string) => {
  const { token } = await api.login(user);
  await ctx.secret(token, "session"); // masked from here on, and taken out of what came before
  return token;
});

om("deploy")
  .args(z.object({ deployKey: secret(z.string()), target: z.string() }))
  .run(async (ctx, { deployKey, target }) => {
    const password = await prompt({ message: "Database password?", secret: true }).result;
    const session = await login("ci").result;
    // …
  });
```

- **`secret(schema)`** marks an arg, at any depth, in an om's or an action's args. Its value is registered before the args are recorded, so the `main.log` header and `result.json` show `‹secret:deployKey›`. When an om has to ask for it, the prompt is a secret one, and the [skill file](#skill-file) tells an assistant not to pass it.
- **`prompt({ secret: true })`** registers the answer before anything is logged, and logs `‹secret:prompt› (input)` instead. A bare terminal doesn't echo what is typed, the interactive picker shows a dot per character, and the default isn't shown. An assistant is never asked: over MCP the prompt takes its default and the log says why.
- **`ctx.secret(value, label?)`**, on both the action and the om context, registers a value at runtime. It is for the common case where a value is printed before anyone knows it is secret, like a login step that logs its response. Before it resolves, the value is taken back out of everything already recorded: the run's history, `raw.jsonl` on disk, earlier snapshots, and the lines the terminal app and the MCP server already hold. Files the om wrote into the run folder are masked when the run ends. Call it inside the action that gets the value, before you log or return it, and await it.

### Files in the run folder

The run folder is the record, so every file in it is in scope, whether you registered it with `ctx.artifact` or not.

- **Text files** are redacted in place, line by line, so a big log doesn't have to fit in memory. JSON and HAR files also get the key-name layer.
- **Binary files** are searched for every registered value and its encoded forms. A hit is flagged in the summary and the report, and the file is not changed. Compressed archives (`.zip`, `.gz`, a Playwright `trace.zip`) and the report of another run are listed as unscanned, because a byte search can't see inside them.
- Files are scanned at the end of the run, after its processes have stopped. Never earlier: replacing a file that a process still writes to, such as a server's redirected output, would lose what it writes next.
- **Files outside the run folder** are never changed. When one is a registered artifact, its copy in the report is masked, and the summary lists it as outside.
- **omkit's own files** (`raw.jsonl`, the node logs, the rollups, `result.json`, `report.html`, snapshots) are written already masked, and searched once more at the end of every run; `report.html` is searched just before it is compressed. A hit means omkit missed a path: the run fails with `redaction missed a registered secret in FILE (LABEL)` and the value is taken out.

### `omkit.config.ts`

Put the file next to `tsconfig.omkit.json`. omkit looks for `omkit.config.ts`, `.mts`, `.js` or `.mjs` there (the project root, `OMKIT_ROOT`), or in the working directory for a bare run with no root. Without one, every built-in layer is on and there are no plugins.

```ts
import { defineConfig } from "omkit";

export default defineConfig({
  redaction: {
    env: { match: [/^ACME_/], allow: ["PUBLIC_KEY_ID"] }, // more env names, and exceptions
    keys: ["sessionId"], // more key names
    patterns: true, // false turns token formats off; a list of { name, pattern } replaces them
    strict: false,
  },
  plugins: [{ name: "acme-ids", redact: (text) => text.replace(/ACME-\d{6}/g, "‹acme-id›") }],
});
```

- **It fails closed.** A config that doesn't load, or has an unknown key, a wrong type, a plugin without a name, two plugins with one name, or an unknown hook, stops the run before its body starts, with a message naming the file and the problem.
- **Add it to `tsconfig.omkit.json`'s `include`** so `omkit check` type-checks it. The `include` only covers the folders it names.

### Plugins

A plugin is a name and a `redact(text, info)` function. It runs on every string after the built-in layers, in the order listed, and returns the text with anything it recognizes masked. `info.where` says what the string is part of (`log`, `args`, `value`, `snapshot`, `file`, `source` or `failure`), and `info.nodeId` which node it belongs to. For args, return values and snapshots it is called on every string inside; keys are not passed to it.

A plugin that throws, or returns something that isn't a string, fails closed: the whole string becomes `‹redaction-failed:NAME›`, and the run fails. The error is recorded without the input.

### Strict mode

With `strict: true` in the config, or `OMKIT_REDACT=strict` in the environment, a token format that matched or a binary file holding a secret fails the run. Use it in CI, so that a secret caught only by its format is registered by name instead. Any other value of `OMKIT_REDACT` stops the run before it starts, like a typo in the config file, so a CI job that meant strict mode can't pass without it.

### The `redactions` summary

`result.json` gets a summary of what was masked. It holds counts and places, never values:

```json
"redactions": {
  "known": 14, "keys": 2, "patterns": 1, "plugins": { "acme-ids": 3 },
  "patternHits": [{ "rule": "github-token", "node": "login_3f1a9c2e", "sequence": 88 }],
  "files": {
    "redacted": ["response.json"],
    "flagged": [{ "file": "screen.bin", "label": "GITHUB_TOKEN" }],
    "unscanned": ["trace.zip"],
    "outside": ["D:/project/out/report.txt"]
  }
}
```

### Limits

- A secret split across two chunks of output can be missed. Output is captured line by line, and a multi-line value registers each line.
- Hashed, sliced or otherwise transformed secrets can't be caught.
- Lines already sent live before a `ctx.secret` stay out there: MCP progress notifications, and a bare run's terminal. Everything on disk and in the terminal app is rewritten.
- A node started before its secret was registered keeps its id, and its log file is named after its id. A node named after a command line that held the secret can carry part of it in a file name.
- File and folder names are not masked. A file named after a secret keeps its name, on disk and in the paths the record lists.
- The end-of-run search skips a value that also appears in what omkit writes about the run itself: its paths, the om's name, node ids, descriptions and schemas. A common word such as `postgres` can be all of these; it is still masked in the run's data.
- Files outside the run folder are not changed; only the report's copy of a registered one is masked.
- Binary files are flagged, not redacted. Archives, and the compressed reports of other runs, are not looked inside.
- Until the run ends, files the om wrote hold what was written into them. A run killed before it ends leaves them that way, and a file written after the run ends is not scanned.
- The person at the terminal may see a secret in the raw output of a crash: the supervisor keeps a child's last 8 KB of output for crash messages. That text is shown, not recorded.

## Migrating from `om(name, body)`

`om(name, body)` was removed in 0.5.0. `om(name)` now returns a builder, and `.run(body)` takes the second argument:

```diff
-om("dev", async (ctx) => {
+om("dev").run(async (ctx) => {
   // ...
 });
```

Run folders are unaffected: a run's identity is its name plus its defining file, and line numbers are not part of the hash.

## License

MIT
