# omkit

[![npm version](https://badge.fury.io/js/omkit.svg)](https://www.npmjs.com/package/omkit)
[![License: MIT](https://img.shields.io/badge/License-MIT-blue.svg)](https://opensource.org/licenses/MIT)

**Prove that your software works, with a real run.** omkit starts your app, uses it the way a customer would, and leaves a report of which flows worked and how it knows.

![An omkit run report: the path "Checkout: card accepted", stamped Proven, drawn as a customer paying by card, the checkout storing the paid order, and the customer being told it is paid](https://raw.githubusercontent.com/mitk0936/tskb/main/references/omkit/report-proven.png)

## What is it?

Someone says the checkout works: a teammate, a coding agent, you last Friday. To be sure, you start the API, wait until it answers, seed some data, click through, look at what got stored, and shut it all down. After the next change, you do it again.

With omkit you write that down once, in TypeScript:

1. **Describe the flow.** A checkout involves a customer, an API and the stored orders, and it can go two ways: the card is accepted, or it is declined. Each way is a **path**.
2. **Run the real thing.** A script, called an **om**, starts your app, uses it, and stops it again.
3. **Prove the path.** The checks the script makes are tied to the path they are evidence for.

Every run leaves a folder with a report you open in a browser. It says which paths were proven, which broke, and what was checked, so a reviewer can read it without reading the code. An AI assistant can read the same run as plain files.

You don't have to start with proofs. An om is also a good way to run a dev stack, a release or any other chore made of several steps, and you can add paths to it later.

## Install

```sh
npm install omkit
```

Requires Node ≥ 20.11. ESM only. The parts that drive a browser use `playwright-core` and need a local Chrome or Chromium.

## Quick start

Prove that a small shop takes an order, then break the shop and see what omkit says. Start in an empty folder:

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

**1. The product.** A shop with a checkout, and a list of the orders it stored:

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

**2. The om.** It describes how a checkout can go, runs the shop, and proves one path:

```ts
// om/oms/checkout.ts
import path from "node:path";
import { om } from "omkit";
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

const root = path.join(import.meta.dirname, "../.."); // the project's folder, above om/

// Run the real thing, and prove a path with what you saw.
om("checkout")
  .describe({ summary: "Start the shop, buy something, and check what it stored." })
  .trajectories(Checkout)
  .run(async ({ assert, snapshot }) => {
    const shop = command("npx tsx shop/server.ts", { cwd: root }).tag("shop");
    await healthcheck({ url: "http://localhost:4000" }).result; // waits until it really answers

    const get = (path: string) => fetch(`http://localhost:4000${path}`).then((r) => r.json());
    const answer = await get("/checkout?card=valid");
    const stored = await get("/orders");

    Checkout.proof("card accepted", [
      assert(answer.status === "paid", "the customer is told it is paid"),
      assert(stored.length === 1, "the order is stored"),
      await snapshot("orders", stored),
    ]);
    shop.cancel(); // nothing is left running, so the run ends
  });
```

**3. Run it**, still inside `om/`:

```sh
npx omkit run checkout
```

```
  main · ⊨ pass · the customer is told it is paid
  main · ⊨ pass · the order is stored
```

The last line it prints is the path of `report.html`. Open it and click **Paths it proved** to get the picture at the top of this page.

**4. Now break it.** Delete the `orders.push(…)` line from the shop and run the om again. The customer still hears "paid", but nothing was stored:

```
  main · ⊨ pass · the customer is told it is paid
  main · ⊭ FAIL · the order is stored
```

The command exits with 1, and the report shows which path broke and why:

![The same path stamped Broken, with the check that failed below it: "The order is stored"](https://raw.githubusercontent.com/mitk0936/tskb/main/references/omkit/report-broken.png)

The report's **Map** tab also lists "card declined" under **Not proven in this run**. To prove it, pay with `card=expired` and check that no order was added.

**In your own project**

- **Keep omkit in a folder of its own**, such as `om/`, next to your code. `omkit init` sets it up so that imports resolve from the folder above.
- **An om starts in the folder its file is in**, from the terminal and over MCP, so relative paths start there. `root` above says the same thing in a way that also works if you run the file yourself, with `npx tsx`.
- **If your project is CommonJS**, leave its `package.json` alone and add `om/package.json` with `{ "type": "module" }`.
- **Run `npx omkit` with no arguments** for an interactive shell: pick an om, run it, watch it, run it again.

## What a proof tells you

A proof says: in this run, these checks held for this path. It is worth knowing where that stops.

- **It is as strong as its checks.** omkit doesn't judge whether you checked enough. The report shows the evidence beside each path, so a reviewer can.
- **The steps are your description.** Code that a path names has to exist, or `omkit check` reports an error. omkit doesn't trace whether the code really makes those calls.
- **It speaks for one run**, on that machine, with that data. After a change, run it again.
- **Gaps stay visible.** List a trajectory on an om with `.trajectories(…)`, and the paths the run didn't prove show up as not proven.

**Isn't this an end-to-end test?** They overlap, and omkit doesn't replace your tests: an om can run them, with `command("npm test")`. A test tells its author pass or fail. An om also starts and stops everything the check needs, and leaves a record that someone who didn't write it can follow. Keep tests for the many small cases, and use omkit for the few flows you would otherwise check by hand.

For a larger example, omkit [maps and proves its own runtime](https://github.com/mitk0936/tskb/tree/main/om/models/omkit-runtime).

## What you get

**To prove it works**

- **Paths and proofs** (beta): describe a product flow once, then let runs prove it with the checks they already make. See [Maps, trajectories and proofs](#maps-trajectories-and-proofs-beta).
- **A report anyone can read.** It opens on the run told as a story, step by step. Timeline, Flow and Map tabs hold the detail.
- **A record of every run:** logs, a machine-readable result, snapshots and screenshots, in one folder, with [secrets masked](#keeping-secrets-out-of-the-record).

**To run the real thing**

- **Plain TypeScript.** Define an action once and launch it by calling it. No YAML, no DSL.
- **Typed handoffs.** A step can publish a live value (a port, a client, a Playwright `Page`), and the next step receives it, typed. Nothing is scraped from stdout.
- **Waits that fail instead of hanging.** Waiting on a step throws when that step fails or is cancelled.
- **Supervision.** A failure nobody is watching stops the whole run, so a crashed server fails it instead of leaving it stuck.

**To hand it to an assistant**

- **An MCP server**, so Claude or any other MCP client can find your oms, run them and read the results.
- **A generated skill file**, so the assistant knows what it can run before it starts.

omkit is the sister of [tskb](https://www.npmjs.com/package/tskb): tskb records what your system **is**, and omkit shows whether it **works**. Each is useful without the other.

## Why it fits agentic development

Coding agents work in a loop: change something, run it, look at what happened, and go again until it holds. The loop depends on the "look at what happened" step. Given a wall of terminal output, an agent guesses. Given a structured record of a real run, it can check.

```
        ┌──────────── change the code ◀────────────┐
        ▼                                           │
  run an om (run_om)  ──▶  read the record  ──▶  checks pass and paths proven?
                           result.json, logs,       no: fix what the evidence points at
                           snapshots, report        yes: done, with the run folder as proof
```

- **Know what exists.** The [skill file](#skill-file) lists every workflow you expose, its arguments and what it calls.
- **Run the same workflows you do**, through the [MCP server](#mcp-let-an-assistant-drive-your-oms) or the CLI. A failure nobody handles ends the run, so an unattended loop doesn't get stuck.
- **Read what happened.** Every run leaves the same files, and over MCP the newest is always at `omkit://runs/{run}/latest/{file}`.
- **Ask when it matters.** A `prompt` raised mid-run reaches whoever is driving, and its default keeps an unattended loop moving.
- **Hand over proof.** "Done" becomes a claim you can open and check: _these paths, proven by this run._

## Contents

- [What is it?](#what-is-it)
- [Install](#install)
- [Quick start](#quick-start)
- [What a proof tells you](#what-a-proof-tells-you)
- [What you get](#what-you-get)
- [Why it fits agentic development](#why-it-fits-agentic-development)
- [Concepts](#concepts)
- [Maps, trajectories and proofs (beta)](#maps-trajectories-and-proofs-beta)
- [API reference](#api-reference): [`om`](#omname) · [`action`](#actionname) · [Activity](#activity) · [contexts](#contexts) · [`intent`](#intentname-fn) · [errors](#errors) · [`secret`](#secretschema) · [`defineConfig`](#defineconfigconfig)
- [Supervision and teardown](#supervision-and-teardown)
- [The run record](#the-run-record)
- [Keeping secrets out of the record](#keeping-secrets-out-of-the-record)
- [Batteries (`omkit/actions`)](#batteries-omkitactions)
- [Recipes](#recipes)
- [CLI](#cli)
- [MCP: let an assistant drive your oms](#mcp-let-an-assistant-drive-your-oms)
- [Skill file](#skill-file)
- [Migrating from `om(name, body)`](#migrating-from-omname-body)

## Concepts

| Term           | What it is                                                                                                                     |
| -------------- | ------------------------------------------------------------------------------------------------------------------------------ |
| **om**         | One runnable workflow, `om(name).run(body)`. Its body is the root of a run.                                                    |
| **action**     | A named, typed unit of work, `action(name).run(exec)`. Defining it doesn't run it.                                             |
| **Activity**   | What you get by **calling** an action: the live, running instance you observe and configure.                                   |
| **intent**     | `intent(name, fn)`: groups one-off calls under the purpose they serve, with no reusable definition.                            |
| **ref**        | A value an action publishes with `attach(...)` (a port, a client, a page). Others receive it from `.ref`.                      |
| **event**      | A typed signal an action emits (`healthy`, `ready`). Observe it with `.on` or wait for it with `.once`.                        |
| **tag**        | A label on an activity (`api`, `web:ready`), shown in logs, the report and the skill file.                                     |
| **run folder** | The on-disk record of one run, keyed by the om's name and the file that defines it.                                            |
| **trajectory** | A product flow, such as checkout, drawn on your system's map as named **paths** of numbered steps (beta).                      |
| **proof**      | Inside a run: ties one path to the asserts and snapshots that showed it works. See [Maps](#maps-trajectories-and-proofs-beta). |

Activities run in parallel. The om body stays in flight while you `await`, so the run never idles shut between steps.

## Maps, trajectories and proofs (beta)

A run's log says what happened. A **map** says where it happened, and a **trajectory** says how a product flow moves through your code. The [quick start](#quick-start) keeps them in the om's own file. In a real project, give each its own:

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

Code is named by type only (`import type`), so it is never loaded, and omkit finds each declaration in your source when the run finishes. `omkit init` sets the tsconfig up so imports resolve from your repository root. Each proof is a node in the timeline and the flow diagram, and the Story tab lists the paths the run proved under **Paths it proved**.

The report's **Map** tab draws the map and lists every trajectory and path as proven, failed or not proven. It opens on the first path:

- **Walk a path:** press **Start**, then **Next** (or the arrow keys). Each step zooms in on its two ends and says what they are. The walk stays inside the path; **Choose a path**, beside the arrows, lists the others to pick from.
- **Parts look like what they do.** A queue is a conveyor, a guard a yes-or-no sign, a cache a glass case, and 15 more. omkit goes by the names in your code (`orderQueue`, `isValid`, `handleSave`), or by the `pattern` you give a landmark. A packet walks the picked path, and each part reacts as it arrives.
- **Click a part** on the map to read what it is. A code part's `<>` opens its declaration; a concept's ⓘ shows an info box with its props and the paths that pass through it.
- **Below the map**, the picked path's numbered steps and the asserts and snapshots that proved it. Click an assert to see it in its code: its line marked, the `intent(…)` or action around it shaded. Click a snapshot to see the state it recorded, with the code that took it a tab away.

![The Map tab: one path picked, its numbered steps traced across the processes on the map, with the steps and their proofs listed below](https://raw.githubusercontent.com/mitk0936/tskb/main/references/omkit/report-map.png)

The full guide covers the map, landmarks, trajectories, proofs, importing your code, the run record, the report, and how to write trajectories that explain: **[Maps, trajectories and proofs](https://github.com/mitk0936/tskb/blob/main/packages/omkit/MAPS.md)** (also shipped as `MAPS.md` in the package).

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

## Supervision and teardown

A failure that **nobody is watching** tears the whole run down and marks it failed. An activity is "watched" if, before it fails, you awaited its `.result`, `.ref` or `.once`, attached `.result.catch(...)`, or added an `on("error")` listener.

```ts
// Awaited: a failure throws here. Catch it to branch; the run stays green.
try {
  await command("npm test").result;
} catch {
  return;
}

// Fire-and-forget: if the dev server crashes, the run tears down. That's the guardrail.
command("npm run dev", { cwd: path.join(root, "web") }).tag("web");

// Owned: note the failure and carry on. (`fn` also runs on cancel; check `isCancelled`.)
flakyJob().result.catch((err) => console.warn("job failed, carrying on", err));
```

- **Success keeps the stack alive.** When the om body returns, the daemons it started keep running until Ctrl+C or `ctx.cancel()`.
- **Teardown is graceful.** Ctrl+C or `cancel()` aborts every signal, kills processes, unblocks waits, and always writes the run record. Nodes get a 5-second grace period to settle.
- **Write abort-aware daemons.** A daemon should stop when `signal` fires. Check `signal.aborted` before adding the listener, or a cancel that lands earlier is missed.
- **Misplaced starts are warned of.** An action started after the step that called it had finished (usually a missing `await`), or by something made before the run, such as a shared queue, gets a warning: in the terminal, in the report's Errors tab, and under `warnings` in `result.json`. The run still passes. To start something later on purpose, do it from an `.on(...)` handler.

## The run record

Every run writes a folder under the project that owns the config: `logs/<name>-<hash8>/<date>/<time>/`. Everything in it is masked for secrets before it is written; see [Keeping secrets out of the record](#keeping-secrets-out-of-the-record).

| File                                                          | Contents                                                                                                                                                                                                                                               |
| ------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `report.html`                                                 | The whole run as one self-contained page; see below.                                                                                                                                                                                                   |
| `result.json`                                                 | The run tree: each node's status, timing, args, tags, returned `value`, the `links` it made (ref calls, waits, cancels) and the `events` it emitted, `calledAt` and `definedAt` sites, its `.describe()`/`.mcp()`/`.args()` metadata, and the verdict. |
| `raw.jsonl`                                                   | Every log entry, machine-readable, in order.                                                                                                                                                                                                           |
| `main.log`, `<action>_<id>.log`                               | Human-readable timelines, one per node.                                                                                                                                                                                                                |
| `events.log`, `asserts.log`, `snapshots.log`, `artifacts.log` | Cross-cutting rollups.                                                                                                                                                                                                                                 |
| `snapshots/`                                                  | The JSON written by `snapshot(...)`.                                                                                                                                                                                                                   |

Because the folder is keyed by the om's name and its defining file, a script or an assistant can always find "the latest `dev` run", diff two runs of the same workflow, and answer questions with evidence: _did the server pass its healthcheck? which process died first? what config did the build run with?_

### `report.html`

The report needs no server: the data, images and viewer are all inlined, so it opens straight from disk and survives being zipped or attached. It is written for two readers at once. The **Story** tab is for anyone, including people who don't read code. **Timeline** and **Flow** are for the developer debugging the run, and **Map** is where both meet.

New readers aren't left guessing. The line over the title says what the page is ("Local automation run · omkit", linking here), and the ⓘ beside the title opens **What is this page?**: what a run record is, what this om checks, how to read the tab you're on, the other tabs, and the few words the report uses (om, task, check, path, proven). The first time someone opens a tab, a short card says what it shows; "Got it" puts it away for good.

**Story** opens first. It tells the run step by step:

![The Story tab: the run's tasks as boxes in the order they ran, one step lit, with a "Paths it proved 7/7" button above and Start/Next below](https://raw.githubusercontent.com/mitk0936/tskb/main/references/omkit/report-story.png)

- **The run** is a card with the om's summary and its `.describe()` props (Needs, Side effects, any you add), then each task as a box, in the order it ran. Tasks that ran at the same time sit side by side.
- **Boxes read as titles, not code.** A box is titled from the variable or function its action is bound to (`proveBareRun` becomes "Prove Bare Run"), with its string name under it in brackets and its tags as chips, exactly as written. Under that are its summary, its other `.describe()` props, its duration and how many checks it made.
- **Start** and **Next** (or the arrow keys) go through it a task at a time, and the bar below says what happened. A box with "steps inside" opens in place to show the tasks it ran itself. A step links to the paths it proves and to its row in the timeline.
- **Paths it proved**, at the top, opens the product paths this run checked (see [Maps](#maps-trajectories-and-proofs-beta)); the ones it didn't check are on the Map only. Each path is drawn as who hands what to whom, grouped by where it runs, with its verdict (✓ Proven or ✗ Broken) stamped on it. Step through it the same way, move to the previous or next path, go back to **The run**, or open it **On the map**.

![A path in the Story tab: "Run an om from the terminal", stamped Proven, drawn as the person and the parts it passes through, in columns for where each runs](https://raw.githubusercontent.com/mitk0936/tskb/main/references/omkit/report-story-path.png)

**Timeline** shows every action as a bar on a clock. Each row shows how your code called it (`shop = api(…)`), its tags, status and duration, and points for its events, snapshots, assertions and errors.

- **Links between actions:** who waited on whose event (`once`), who cancelled whom, and the method calls made on another action's `.ref`. These show as points on the caller's row, with a dashed line to the target.
- **Details:** the selected action as a timeline of what it did: the arguments it started with, the actions it called (click one to jump to it), its events, errors and what it returned. On a small screen it slides over the graph when you pick an action.
- **Bottom panel:** Errors, Assertions, Logs, Events and Snapshots, each with a filter. Log files and artifacts open in a new tab.

![The Timeline tab: each action as a bar, its call site, tags and duration at the left, and the selected action's details at the right](https://raw.githubusercontent.com/mitk0936/tskb/main/references/omkit/report-timeline.png)

**Flow** shows the run as metro lines, with the code beside them.

- **Stops:** each action's steps are numbered stops in start order. A step that kept running while later ones started is marked on the line where it ended. What an action did itself is a stop too, with a dashed border: calls on another action's `.ref` (calls in a row share one card), waits with `once(...)`, cancels, and the events it emitted. Only the run's own steps are open at first; unfold any card to see its steps. Snapshots, assertions and artifacts sit on the line of the step that made them.
- **Titles:** a card is titled by the call that started it. An action the code calls by another name, such as one passed as a parameter, is titled by its own name instead (`buildDocs()`, not `task()`).
- **Ran no steps:** a card is grey when its action returned at once without starting any step, while another call of the same action in the run did start some: a case that wasn't selected, say. Hover it for the last line it printed. A task that `.withCache(...)` skipped is grey too, and says "skipped". Either still counts as ok.
- **Code in the flow:** the om's own code runs down beside its line, each call level with the step it started. `<>` on any other card with steps opens its code the same way. Long stretches between calls fold to `⋯ N more lines` (click to open them), so an `intent` with a lot of inline code doesn't bury the steps around it. **Open file** above the code shows the whole file. Thin lines lead from each `.result`, `.ref`, `once(...)` or ref call back to the step it uses.
- **Source:** the `<>` button next to an action opens its call site, its definition and its returned value, editor-style. Every code window has a find box that scrolls to the match.

![The flow view of a run: the om's code beside its line, each call level with the step it started, and the steps as cards](https://raw.githubusercontent.com/mitk0936/tskb/main/references/omkit/report-flow.png)

![The source window on an action: its definition, with a find box and a tab for the value it returned](https://raw.githubusercontent.com/mitk0936/tskb/main/references/omkit/report-code.png)

**Map** draws your system and the paths the run proved through it; see [Maps, trajectories and proofs](#maps-trajectories-and-proofs-beta).

It works on a phone too. The tabs shrink to icons, the panels fold, and the Story and Map keep their Back and Next buttons along the bottom edge. Colours tell actions apart and stay in cool hues, so red, amber and green only ever mean failed, cancelled and ok. The report stays small: the viewer is minified, and text files over 64 KB are included up to their first 64 KB, with a note pointing at the full file in the run folder.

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
- **Binary files** are searched for every registered value and its encoded forms. A hit is flagged in the summary and the report, and the file is not changed. Compressed archives (`.zip`, `.gz`, a Playwright `trace.zip`) are listed as unscanned, because a byte search can't see inside them.
- Files are scanned at the end of the run, after its processes have stopped. Never earlier: replacing a file that a process still writes to, such as a server's redirected output, would lose what it writes next.
- **Files outside the run folder** are never changed. When one is a registered artifact, its copy in the report is masked, and the summary lists it as outside.
- **omkit's own files** (`raw.jsonl`, the node logs, the rollups, `result.json`, `report.html`, snapshots) are written already masked, and searched once more at the end of every run. A hit means omkit missed a path: the run fails with `redaction missed a registered secret in FILE (LABEL)` and the value is taken out.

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

With `strict: true` in the config, or `OMKIT_REDACT=strict` in the environment, a token format that matched or a binary file holding a secret fails the run. Use it in CI: it turns "masked by luck" into "fix it". Any other value of `OMKIT_REDACT` stops the run before it starts, like a typo in the config file, so a CI job that meant strict mode can't pass without it.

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
- Binary files are flagged, not redacted, and archives are not looked inside.
- Until the run ends, files the om wrote hold what was written into them. A run killed before it ends leaves them that way, and a file written after the run ends is not scanned.
- The person at the terminal may see a secret in the raw output of a crash: the supervisor keeps a child's last 8 KB of output for crash messages. That text is shown, not recorded.

## Batteries (`omkit/actions`)

Ready-made actions built on the same engine. For anything else, write your own with `action(...)`.

| Battery                                                                           | Does                                                                                                                                                                                                                              | Events                                           | `.ref` / result                              |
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

Batteries tag their own runs with what tells one call from another, so two of them never look alike in the logs and the report: `healthcheck` and `chromePage` the address (`localhost:3000`), `portFree` the port, `watch`, `watchDir` and `tailLog` the path, `command` the folder it runs in (`in api`), `browser` the browser, `headless` and its CDP port. Your own `.tag(...)` comes first; theirs follows it.

## Recipes

**Start a whole dev stack.** This one starts two dev servers, waits until the app really answers, then opens it in Chrome and hands the live page to the next step. It keeps running until you press Ctrl+C:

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

**Skip work that's already done.** `withCache` fingerprints the inputs and skips the body when nothing changed since the last success:

```ts
const build = action("build").run(({ proc }) => proc("tsc", { cwd: root })`tsc -b`);

om("build").run(async () => {
  const out = await build().withCache(path.join(root, "src")).result;
  if (out === undefined) console.log("no changes, skipped the build");
});
```

**Gate on an event.** `once` resolves when the event fires and rejects if the action fails first, so a gate never hangs:

```ts
const db = database().tag("db");
await db.once("ready");
await seed(db.ref).result;
```

**Watch and react.**

```ts
import { watchDir } from "omkit/actions";

om("watch").run(() => {
  watchDir(path.join(root, "src")).on("update", (file) => console.log(`changed: ${file}`));
  // the body returns; the watcher keeps the run alive until Ctrl+C
});
```

**Gate a deploy on green tests.**

```ts
om("ship").run(async () => {
  try {
    await command("npm test", { cwd: root }).result;
  } catch {
    return; // red: stop here; the run stays green because the failure was observed
  }
  await command("./deploy.sh", { cwd: root }).result;
});
```

**Keep a human in the loop.** `prompt` falls back to its default when nobody answers, so it never blocks CI or an agent-driven run:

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

**Take a block of text.** `kind: "multiline"` reads until `until` says stop: parseable JSON (the default), a sentinel line, or a predicate:

```ts
const blob = await prompt({
  kind: "multiline",
  message: "Paste the service config",
  hint: "{ host: string; port: number }",
  until: "json", // or "." to end on that line, or (text) => text.length > 500
}).result;
```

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

## MCP: let an assistant drive your oms

`omkit mcp` serves a project over the [Model Context Protocol](https://modelcontextprotocol.io). Claude and other clients can discover your oms, run one, and read what the run produced.

**Nothing is exposed unless you say so.** Add `.mcp()` to an om or action; without it the server neither lists nor runs it.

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

| Tool                    | What it does                                                                    |
| ----------------------- | ------------------------------------------------------------------------------- |
| `list_oms`              | Exposed oms and actions: summary, mode, and the JSON Schema of their arguments. |
| `run_om(name, args)`    | Run a settling entry to completion; returns its verdict and assertion tally.    |
| `start_om(name, args)`  | Start anything and return a handle immediately.                                 |
| `get_run(run)`          | Status, verdict once settled, and links to the files the run produced.          |
| `tail_run(run, cursor)` | Log lines since `cursor`: live while running, from `raw.jsonl` once settled.    |
| `cancel_run(runId)`     | Tear a run down; it still writes its run folder.                                |
| `prune_runs(...)`       | Delete old run folders, with the same choices as `omkit prune`.                 |

The tool list stays at seven however many oms you have, so call `list_oms` first to get each entry's argument schema.

- **Run folders are resources.** `omkit://runs/{run}/latest/{file}` reads from an om's newest run, and `omkit://runs/{run}/{date}/{time}/{file}` from a specific one. Reads are confined to the project's `logs/`, size-capped and read-only.
- **While a run is going,** milestones arrive as progress notifications, cancelling the request tears the run down, and a `prompt` raised mid-run reaches the client as an elicitation.

To exercise the tools by hand, use the [MCP Inspector](https://github.com/modelcontextprotocol/inspector): `npx -y @modelcontextprotocol/inspector npx --no -- omkit mcp`. On Windows, if it can't spawn the `npx` shim, point it at `node node_modules/omkit/dist/cli/index.js mcp`. Closing the Inspector tears down anything it started.

## Skill file

`list_oms` answers "what can I run here?" at runtime, at the cost of a round trip. `omkit skill` writes the same answer to a file an assistant already has in context:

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
