# Maps, trajectories and proofs

> **Beta.** `omkit/maps` is experimental. Its API may change between minor releases.

A run's log says what happened. A **map** says where it happened, and a **trajectory** says how a
product flow moves through your code. Together they give a team one picture of the system that
stays the same from run to run:

- **One map per project** describes where things run: hosts, processes, services, databases.
  It is drawn the same way every time.
- **A trajectory per use case** (checkout, sign-up, a nightly import) lays its flow on that map
  as numbered steps. Each step is anchored to the real code that runs it.
- **Proofs** tie a run to a trajectory. They mark a path as shown to hold by the asserts and
  snapshots the run already makes.

The run's report draws the map, lists every trajectory with its paths, and switches between them.
Every code landmark links to its declaration.

![The Map tab of a run report: the map drawn isometrically, nested boundaries raised inside their parents, one path traced step by step. At the right, the trajectories and their paths, each proven or not; below, the picked path's steps and the proofs behind it.](https://raw.githubusercontent.com/mitk0936/tskb/main/references/omkit/report-map.png)

## Contents

- [The pieces](#the-pieces)
- [The map](#the-map)
- [Landmarks](#landmarks)
- [Trajectories](#trajectories)
- [Proofs](#proofs)
- [Importing your code](#importing-your-code)
- [What the run records](#what-the-run-records)
- [In the report](#in-the-report)
- [Laying out the files](#laying-out-the-files)
- [Writing good trajectories](#writing-good-trajectories)
- [Limits](#limits)
- [A full example](#a-full-example)

## The pieces

| Piece                               | What it is                                                                                    |
| ----------------------------------- | --------------------------------------------------------------------------------------------- |
| `Map(...boundaries)`                | The project's map: nested boundaries, each with an id unique across the map.                  |
| `Boundary(id, options?, children?)` | A place things run: a host, a process, a service. `type`, `desc` and `meta` say what it is.   |
| `Code<T>(label)`                    | A piece of code, named by its **type only**. It is never loaded.                              |
| `Concept(label, { type })`          | Anything that isn't code: a person, a table, a third-party service, an event.                 |
| `map.at(id, { ... })`               | Places landmarks in a boundary.                                                               |
| `map.trajectory(name)`              | A use case, as one or more named **paths**. Each path is a flow of numbered steps.            |
| `trajectory.proof(path, records)`   | Inside a run: proves one path with the run's records.                                         |
| `om(name).trajectories(...)`        | Lists the trajectories an om exercises, so the report draws them even when nothing is proven. |

Everything comes from `omkit/maps`, and every id is checked at compile time.

## The map

```ts
// om/map.ts
import { Boundary, Map } from "omkit/maps";

export const ShopMap = Map(
  Boundary("customer-device", { type: "host", desc: "The shopper's phone or laptop" }, [
    Boundary("browser", { type: "application", desc: "The storefront web app" }),
  ]),
  Boundary("cloud", { type: "environment" }, [
    Boundary("api", { type: "service", desc: "The shop's HTTP API", meta: { runs: "node 22" } }),
    Boundary("database", { type: "database", desc: "Postgres: orders, carts, customers" }),
  ]),
  Boundary("payment-provider", { type: "service", desc: "The card processor (third party)" })
);
```

- `Boundary(id, options?, children?)` also takes `Boundary(id, children)` when there are no options.
- **Options.**
  - `type` is open-ended. Suggested values are `host`, `environment`, `process`, `application`, `service`, `database`, `container`, `runtime`, `worker` and `module`.
  - `desc` is one sentence saying what the place is for.
  - `meta` holds facts a reader orients by, such as `{ runs: "node 22", port: "3000" }`.
- **Ids are unique across the whole map**, nested ones included. A duplicate is a compile error where the types can see it, and always a runtime error that names both definition sites.
- **Nesting only affects drawing.** A child is drawn raised inside its parent. A reference is always just the id: `"api"`, never `"cloud/api"`.
- **One map per project**, defined once and imported everywhere. Some projects have two, for example one per deployment. A single run draws through one map.

Importing `Map` hides JavaScript's built-in `Map` in that one file. If the file needs the built-in, write `globalThis.Map`.

## Landmarks

A landmark is something a trajectory passes through. Place landmarks with `map.at`, at the top of the trajectory file, or in a shared `landmarks.ts` once several trajectories use them:

```ts
import type { submitCheckout } from "web/src/checkout/submit.js";
import type { OrderService } from "api/src/orders/service.js";
import { Code, Concept } from "omkit/maps";
import { ShopMap } from "../../../map.js";

const browser = ShopMap.at("browser", {
  customer: Concept("Customer", { type: "actor" }),
  checkout: Code<typeof submitCheckout>("Checkout form", {
    desc: "Sends the cart and card details, then shows the outcome.",
  }),
});
const api = ShopMap.at("api", {
  orders: Code<OrderService["place"]>("Order service", {
    desc: "Charges the card, and stores the order only if the charge went through.",
  }),
});
const db = ShopMap.at("database", {
  ordersTable: Concept("Orders table", { type: "storage" }),
});
const payments = ShopMap.at("payment-provider", {
  gateway: Concept("Card processor", { type: "external" }),
});
```

**`Code<T>(label, { desc?, meta? })`** names code by its type, and the code is never loaded. When a run finishes, omkit reads `T` from the `Code<…>(…)` line in your source and finds the declaration it names. That means `import type` is all you need, even for code that runs in another process or in the browser. `T` can be any of these:

| Form                           | Example                                                         |
| ------------------------------ | --------------------------------------------------------------- |
| a function                     | `Code<typeof submitCheckout>`                                   |
| a class                        | `Code<typeof OrderService>` or `Code<OrderService>`             |
| a method, getter or property   | `Code<OrderService["place"]>`                                   |
| a static member                | `Code<typeof OrderService.create>`                              |
| a namespace member or a module | `Code<typeof orders.place>`, `Code<typeof orders>`              |
| an inline import               | `Code<typeof import("api/src/orders/service.js").OrderService>` |
| a same-file alias of the above | `type Place = OrderService["place"]; Code<Place>(…)`            |

`T` must be a function, a class or an object, so `Code<string>` is a compile error. A member that may be unset is fine: `Code<Tracker["record"]>` works for `private record: Seen | undefined`. Call `Code` directly: wrapped in a helper, the type argument omkit reads is the helper's, not yours.

**`Concept(label, { type?, desc?, meta? })`** is everything else. `type` is open-ended. Suggested values are `actor`, `storage`, `external`, `event`, `message` and `ui`; the default is `concept`.

### Patterns

A landmark that plays a classic pattern is drawn as one, so a reader knows what a part does before reading its label. omkit goes by the names you already use:

| Pattern     | Recognised by                                                                                |
| ----------- | -------------------------------------------------------------------------------------------- |
| Guard       | a function starting with `is`, `has`, `can`, `should` or `contains`                          |
| Subscriber  | a function starting with `handle` or `on`                                                    |
| Publisher   | a function starting with `publish`, `emit`, `raise`, `notify` or `broadcast`                 |
| Any of them | the last word of its name: `orderQueue`, `readCache`, `scheduleReconnect`, `class RestStore` |
| Store       | a property or constant that holds a `Map`, a `Set`, an array or a `Record`                   |

Anything else is a plain box. Say it yourself with `pattern`, which also corrects a name that misleads:

```ts
Code<typeof chargeCard>("Card charger", { pattern: "retry" }); // its name doesn't say so
Code<OrderFilter["isOpen"]>("Open flag", { pattern: "plain" }); // a name that says it wrongly
Concept("Orders to ship", { pattern: "queue" }); // concepts take one too
```

- **Data:** `store`, `database`, `cache`, `queue`.
- **Messages:** `publisher`, `subscriber`, `router`.
- **Flow control:** `guard`, `filter`, `mutex`, `barrier`, `timer`, `retry`.
- **Structure:** `facade`, `factory`, `adapter`, `proxy`, `middleware`.
- **None of them:** `plain`.

A misspelled one is a compile error, and an error that lists them when the file runs.

### Identity

A code landmark is identified by the declaration it resolves to, and a concept by its label. Each is drawn once per boundary it is placed in. If two trajectory files declare the same function in the same boundary, it is one dot on the map. If their labels differ, the first is kept and the run prints a warning. Code that really runs in two places, such as a shared formatter, is placed in both boundaries and drawn in both.

## Trajectories

A trajectory is **one use case**: checkout, sign-up, a nightly import. Its **paths** are the ways that one use case can go, each written as a self-contained chain:

- **A branch in the code.** The card is accepted or declined, the cache hits or misses, the user is new or returning.
- **Another route to the same outcome.** Paying by card or by voucher, or signing up by email or with a provider.

A path is not a stage of the flow (keep "submit", "charge" and "store" as steps of one path), and a second use case is not a path either. A refund is its own trajectory, `Refund`, in its own file, even though it passes through the same code as `Checkout`.

```ts
// om/actions/checkout/trajectory/checkout.trajectory.ts  (landmarks as above)
export const Checkout = ShopMap.trajectory("Checkout", {
  desc: "A customer pays for their cart. The order is stored only once the card is charged.",
})
  .path(
    "card accepted",
    (p) =>
      p
        .from(browser.customer)
        .to(browser.checkout, "presses Pay") //          1
        .to(api.orders, "POST /api/checkout") //         2
        .to(payments.gateway, "charges the card") //     3
        .from(api.orders)
        .to(db.ordersTable, "stores the paid order") //  4
        .from(api.orders)
        .to(browser.checkout, "201: order placed") //    5
  )
  .path("card declined", (p) =>
    p
      .from(browser.customer)
      .to(browser.checkout, "presses Pay")
      .to(api.orders, "POST /api/checkout")
      .to(payments.gateway, "tries the card")
      .from(api.orders)
      .to(browser.checkout, "402: card declined")
  );
```

- **Steps.** `.from(x)` starts the flow, and each `.to(x, via?)` after it is the next step. The optional `via` says what happens on the way: an act (`"charges the card"`), a call (`"POST /api/checkout"`), a response (`"201: order placed"`) or an event (`"order.created"`).
- **Branches.** After any step, `.from(x)` restarts the flow at a landmark already in the path. Above, the order service charges the card, and then a new `.from(api.orders)` has it store the order. The compiler only offers landmarks the path has already reached, and an unknown one is also a runtime error that names the trajectory, path and step.
- **Numbering.** Paths are numbered 1, 2, … in the order written. Steps are numbered in reading order within their path, and the report labels a step as `path · step`, for example `1 · 4`.
- **Names.** Path names are unique within a trajectory, and `.proof` autocompletes them.
- **Values.** A trajectory is a plain, frozen value: `.path` returns a new one. It does nothing until an om lists it or a run proves it.
- **Shared openings.** Paths that open the same way can share a function. The other option is to make the shared part a path of its own.

## Proofs

Inside an om or an action, at the point where the run has seen the path hold, prove it:

```ts
import { Checkout } from "./trajectory/checkout.trajectory.js";

const row = await db.query("select status from orders where id = $1", [orderId]);
Checkout.proof("card accepted", [
  ctx.assert(row?.status === "paid", "the order was stored as paid"),
  await ctx.snapshot("order", row),
]);
```

- **What it takes.** The records are what `ctx.assert(...)` returns and what `ctx.snapshot(...)` resolves to, all from the current run. Records you build by hand, or records from two different runs, are refused.
- **It doesn't change the verdict.** A failed assert already counted when it was asserted, and the proof only marks itself as not held.
- **It becomes a node.** Each proof is a node of its own, named `Checkout · card accepted`, under the node that proved it. It shows in the timeline and the flow diagram, green when it held and red when an assert in it failed. Its details list the evidence.
- **One path at a time.** A path can be proven more than once, and the report counts the proofs.

List the trajectories an om exercises, so the report draws every path, including those this run didn't prove:

```ts
om("checkout").trajectories(Checkout, Refund).run(async (ctx) => { … });
```

## Importing your code

`omkit init` writes a `tsconfig.omkit.json` that resolves bare imports from the repository root, so a trajectory imports the codebase by its own paths:

```json
{
  "compilerOptions": {
    "paths": { "*": ["../*"] }
  },
  "include": ["oms/**/*.ts", "actions/**/*.ts", "map.ts", "**/*.trajectory.ts"]
}
```

With the omkit project in `om/`, `import type { OrderService } from "api/src/orders/service.js"` resolves to `<repo>/api/src/orders/service.ts`. Anything that isn't a repository path still resolves from `node_modules`. Code compiled to CommonJS exposes its default export as `module.default`, so name it as `Code<typeof service.default>`. When your types need `typeof service.default.default`, omkit reads that as the same default export. If the default export is an instance (`export default new OrderService()`), its members are found on its class.

## What the run records

| File          | What's added                                                                                                                                                                                                                                                                                                                                                                       |
| ------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `result.json` | `map`: the boundaries (`id`, `type`, `desc`, `meta`, `definedAt`, `parent`, `children`) and every landmark once (`id`, `label`, `kind`, `pattern`, `desc`, `placements`, and `code` for code). `trajectories`: each with its `paths` and their `steps` (`no`, `from`, `to`, `via`). `proofs`: `trajectory`, `path`, `ok`, the proof's node, where it was proven, and its evidence. |
| `proofs.log`  | One line per proof: `✓ Checkout · card accepted · 5 steps · 2 records`.                                                                                                                                                                                                                                                                                                            |
| `report.html` | A **Map** tab, and proof nodes in the Flow and Timeline tabs.                                                                                                                                                                                                                                                                                                                      |

**Finding the code.** When the run finishes, omkit reads each `Code<T>(…)` line without type-checking it. It follows `T` through imports, re-exports, barrels and package `exports`, and maps built `dist/` files back to `src/`. A resolved landmark gets an id from its qualified symbol plus a hash of its declaring file, such as `OrderService.place-1a2b3c4d`, which is stable across runs of one checkout. If a landmark has no `desc`, it takes the first sentence of the declaration's JSDoc. When a lookup fails, the landmark keeps its label and omkit prints `omkit: map code not resolved — <id>: <reason>`. The run is still written.

## In the report

The **Map** tab draws the whole map:

- **Boundaries are platforms**, and a nested one is raised inside its parent. Hover a boundary's name to read its type, `desc` and `meta`; click it to light up what it holds.
- **Colour means a path.** Boundaries and parts are neutral, so a colour on the map is always a path; pick one and the parts it passes through take a tint of it. With every path drawn, hover one to see its step numbers.
- **Code keeps the shape of the codebase.** Folders become areas and files become plates, each named on a sign raised above it: the more parts it holds, the bigger the sign. Each landmark shows what it is: `ƒ placeOrder()`, `class OrderService`, `OrderService.place()`, or a concept's type. Its `<>` button opens the declaration.
- **A part looks like what it does.** Each [pattern](#patterns) has a shape of its own: a queue is a conveyor, a guard a yes-or-no sign, a cache a glass case with a bolt. Hover it to read which it is.
- **A class is a base its members stand on**, with its name along the edge and, when the class plays a pattern, a small model of it at the corner.
- **Only what you picked moves.** A packet walks the picked path, or the step you are on, and each part reacts as it arrives: the queue shifts along, the guard lights its answer. On a phone it plays once, then rests. Nothing moves when your system asks for reduced motion.
- **Names never lie on top of each other.** From far off, one with no room is left out until you zoom in; hover a part or a sign to read its name.
- **A concept's ⓘ** opens an info box instead: its type, `desc` and `meta` as a list, and the paths that pass through it (click one to pick it).
- **The trajectory list** sits at the right of the map: each trajectory with its `desc`, and its paths beneath it. Each path shows its number and its status (✓ proven, ✗ failed, ○ not proven in this run). Clicking a path shows **only that path** on the map; **Choose a path**, below the map, overlays every path, and so does clicking the picked one again. Paths this run didn't prove come last, greyed out in the list and on the map; you can still pick one to read its steps.
- **The picked path** is below the map: its numbered steps, and the records that proved it.
  - Hovering a step, in the panel or on the map, lights it up and shows what it goes **from** and **to**, each with its `desc`. The signs of the folders and modules both ends live in stay lit with it.
  - On the step you are on, click a card's name to go to that part on the map: the other end is often off the screen.
  - An assert or snapshot in a proof opens the node that recorded it.
- **Walking a path.** The tab opens on the first path. **Start**, then **Next** (or the arrow keys), goes through it a step at a time, zoomed in on each step's two ends; **Back** returns, and the walk stops at both ends of the path. **Choose a path**, beside the arrows, shows every path to pick the next one from (on a phone, in the panel below the map, which opens if it was folded).

For readers who don't need the map, the **Map / Diagram** switch in the corner draws the picked path alone: who hands what to whom, grouped by boundary, with its verdict (✓ Proven or ✗ Broken) stamped on it. Switching keeps the path and the step you are on, and **Start**, **Next** and **Back** work the same way in both.

The **Flow** tab leads here too. In its readable view, a step that proved a path says so and links to that path on the map. **Checked in "…"**, beside a path's evidence, goes the other way: to the step that made the checks.

## Laying out the files

```
om/
├── tsconfig.omkit.json
├── map.ts                       # the map: where things run
├── landmarks.ts                 # the parts several trajectories pass through, each named once
├── oms/
│   └── shop.ts                  # .trajectories(Checkout, Refund)
└── actions/
    ├── checkout/                # one use case: its actions and its trajectory
    │   ├── place-order.ts           # an action that proves Checkout's paths
    │   └── trajectory/
    │       └── checkout.trajectory.ts   # Checkout: card accepted, card declined
    └── refund/                  # another use case: its own folder and trajectory
        ├── refund-order.ts
        └── trajectory/
            └── refund.trajectory.ts     # Refund: refunded, refund refused
```

Each trajectory lives in its own file, in a `trajectory/` folder beside the actions for its use case, so it sits next to the code that runs and proves it without mixing with it. A second use case gets its own folder of actions and its own trajectory file, even when both share one map. Landmarks only that use case needs sit at the top of its file. Once a second trajectory needs one, move it to `landmarks.ts`, so a part has one name and one `desc` everywhere; the trajectory files are then just the flows. `map.ts` imports only `omkit/maps`.

## Writing good trajectories

Write for a reviewer who hasn't read the code. After one path they should be able to say which parts of the system the flow touches, what each part is responsible for, and where to open the code. A trajectory is a summary of behavior, not a call trace.

**Choose the steps**

- **Make each step a handoff.** Work, data or control passes from one part to another: into another process, to a service, to disk, back to the person. Leave out the glue in between (parsing, routing, factories, wrappers).
- **Aim for 4 to 7 steps.** With more, you are probably tracing calls. Merge steps that stay inside one part, or check whether you have two use cases.
- **Start with who wants something, and end where they get it.** Open with the click, the command or the request. Close on the effect: the response, the stored row, the file.
- **Show every boundary crossing.** A fork, an HTTP call or a message between processes is always a step, with the mechanism in its `via`. That's where most "why didn't it run" questions live.

**Name things in plain words**

- **Label a part by its job, not its symbol.** The report already shows the symbol under the label, so `Code<typeof spawnBare>("Terminal starter")` tells a reader more than `("spawnBare")`.
- **Give each part a `desc`:** one sentence on what it is responsible for. It is what a reader sees when they hover a step. Without one, the report falls back to the JSDoc, which is written for someone already in the file.
- **Make `via` finish the sentence.** Read each step aloud as "_from_ … _via_ … _to_": "Order service _charges the card_: Card processor". If it doesn't make sense to someone new, reword it.

| Instead of                                                                              | Write                                                                     |
| --------------------------------------------------------------------------------------- | ------------------------------------------------------------------------- |
| `parseCli` → `runCommand` → `createOmkitClient` → `discoverRegistrations` → `spawnBare` | Developer → Run command → Terminal starter                                |
| `"resolve + run"`, `"its lines"`, `"sweeps"`                                            | `"passes the om's file"`, `"logs a line"`, `"kills it, freeing the port"` |

**Keep it true**

- **Check each step against the code.** Open both ends and find the handoff. omkit checks that the code exists, not that the flow really goes that way, and a wrong step misleads more than a missing one.
- **Prove what you observe, not what you did.** Assert on what a step left behind: a row, a log line, a file, a response. A snapshot of the observed state makes the proof reviewable later.

**Split it well**

- **One trajectory, one use case.** If its name needs an "and" ("checkout and refund"), it is two trajectories, each in its own file.
- **Paths are branches, not stages.** Use them for the ways the use case can go, such as accepted versus declined. Say in the `desc` or the path names what differs.
- **Draw where things run.** Boundaries are hosts, processes, containers and browsers, not layers or folders. The report already shows each boundary's code as its folder tree.

## Limits

- **Beta.** Names and shapes in `omkit/maps`, in `result.json`'s `map`, `trajectories` and `proofs`, and in the report's Map tab may change.
- **A trajectory is a claim.** omkit checks that every `Code<T>` names real code (it fails to compile otherwise), but not that the code really makes the calls a path describes. A proof shows that a run observed the outcome.
- **Code is found by reading source, best effort.** A computed type, or a package shipped without sources, can't be followed. The landmark is then drawn without a location.
- **One map per run.** Proving or listing trajectories on a second map in the same run is refused.
- **Maps aren't listed** by `omkit ls`, the MCP server or the skill file. They live in the run record and the report.

## A full example

omkit maps its own runtime in its repository: [`om/models/omkit-runtime`](https://github.com/mitk0936/tskb/tree/main/om/models/omkit-runtime).

- **The map:** one `machine` holding three processes: the `assistant app`, the `omkit process` that starts oms, and the `om process` that runs one.
- **The parts:** `landmarks.ts` names 21 of them, such as "Run engine" and "Run folder", each with one sentence on its job.
- **Six trajectories, one use case each, 7 paths of 5 to 7 steps:**
  - **Run an om from the terminal:** you type `omkit run`, and the om shows its progress and leaves a run folder.
  - **Run an om from a tool:** a tool starts an om and follows its log and result live.
  - **Ask the user a question:** the question goes out to the tool, and the om waits for the answer.
  - **Run an om from an AI assistant:** an assistant finds an om, runs it, and gets the result back.
  - **Start and stop a server:** a server answers, then goes away with the run.
  - **Record a run:** how a printed line reaches the run folder. It has two paths because a line gets into the log two ways: from an action, or from a command's output.

  Each trajectory file sits in a `trajectory/` folder beside the action that proves its paths.
