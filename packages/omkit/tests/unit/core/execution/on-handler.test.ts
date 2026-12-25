import { afterEach, describe, expect, test } from "vitest";
import { action, om } from "../../../../src/index.ts";
import { ExecutionTree } from "../../../../src/core/ExecutionTree.ts";
import type { ActionRun } from "../../../../src/core/ActionRun.ts";

afterEach(() => {
  ExecutionTree.reset();
  process.exitCode = 0;
});

const tick = (ms = 10) => new Promise<void>((r) => setTimeout(r, ms));

/** The one node called `name` in the last run, wherever it sits. */
const node = (name: string): ActionRun => {
  const all = (n: ActionRun): ActionRun[] => [n, ...n.children.flatMap(all)];
  const found = all(ExecutionTree.last!.root).filter((n) => n.name === name);
  expect(found).toHaveLength(1);
  return found[0]!;
};

// Emits `ready` from its own body, a tick after it was launched.
const server = action("server")
  .emits<{ ready: void }>()
  .run(async (ctx) => {
    await tick();
    ctx.emit("ready");
  });

describe("an on(...) handler runs as the node that subscribed", () => {
  test('an action started from an on("error") handler is not cancelled with the failed one', async () => {
    const cleanUp = action("cleanUp").run(async () => {
      await tick();
      return "cleaned";
    });
    let cleaned: unknown;
    await om("on-handler").run(async () => {
      const job = action("job").run(async () => {
        await tick();
        throw new Error("boom");
      })();
      cleaned = await new Promise((resolve) =>
        job.on("error", () => void cleanUp().result.then(resolve, resolve))
      );
    });
    expect(cleaned).toBe("cleaned");
    expect(node("cleanUp").status).toBe("ok");
  });

  test("an action started from a handler is a child of the listener, not of the emitter", async () => {
    const seed = action("seed").run(async () => {});
    const listener = action("listener").run(async () => {
      const s = server();
      s.on("ready", () => void seed());
      await s.result;
    });
    await om("on-handler").run(async () => {
      await listener().result;
    });
    expect(node("seed").parentId).toBe(node("listener").id);
  });

  test("a line a handler prints is the listener's", async () => {
    await om("on-handler").run(async () => {
      const s = server();
      s.on("ready", () => console.log("server is ready"));
      await s.result;
    });
    const printed = ExecutionTree.last!.store.entries().filter(
      (e) => e.source === "console" && e.message.includes("server is ready")
    );
    expect(printed.map((e) => e.nodeId)).toEqual(["main"]);
  });
});
