import { readFileSync } from "node:fs";
import path from "node:path";
import vm from "node:vm";
import { describe, expect, test } from "vitest";
import { PATTERNS } from "../../../src/foundation/pattern.ts";
import { classPattern, patternOf } from "../../../src/output/writers/pattern.ts";

const fn = (symbol: string) => patternOf({ symbol, symbolKind: "function" });
const method = (symbol: string) => patternOf({ symbol, symbolKind: "method" });

describe("the pattern a name says", () => {
  test.each([
    ["isValid", "guard"],
    ["hasItem", "guard"],
    ["canRetry", "guard"],
    ["shouldSkip", "guard"],
    ["containsAll", "guard"],
    ["handleSave", "subscriber"],
    ["onChange", "subscriber"],
    ["publishEvent", "publisher"],
    ["emit", "publisher"],
    ["raiseAlarm", "publisher"],
    ["notifyAll", "publisher"],
    ["broadcast", "publisher"],
    // else the last word
    ["orderQueue", "queue"],
    ["readCache", "cache"],
    ["scheduleReconnect", "retry"],
    ["acquireLock", "mutex"],
    ["createProxy", "proxy"],
    ["order_queue", "queue"],
    ["ORDER_CACHE", "cache"],
    ["orderQueue2", "queue"],
    ["filter", "filter"],
  ])("%s → %s", (name, pattern) => {
    expect(fn(name)).toBe(pattern);
    expect(method(name)).toBe(pattern);
  });

  test.each([
    // they only begin or end with the letters
    ...["island", "issue", "hash", "canvas", "only", "once", "online", "handler2x", "restore"],
    ...["unlock", "emitted", "publication", "notification", "raised", "container"],
    // the word is in the name, but isn't what it ends on
    ...["queueLength", "cacheKey", "storeOrder", "filterOptions"],
    ...["save", "x", "$", "_", "default"],
  ])("%s says none", (name) => {
    expect(fn(name)).toBeUndefined();
  });

  test("a flag is not a guard, nor a value a subscriber: only what is called is", () => {
    expect(patternOf({ symbol: "isOpen", symbolKind: "property" })).toBeUndefined();
    expect(patternOf({ symbol: "onHold", symbolKind: "const" })).toBeUndefined();
    expect(patternOf({ symbol: "isOpen", symbolKind: "getter" })).toBe("guard");
  });

  test("what holds a collection is a store, unless its name says more", () => {
    const held = (symbol: string) =>
      patternOf({ symbol, symbolKind: "property", collection: true });
    expect(held("subscriptions")).toBe("store");
    expect(held("pendingQueue")).toBe("queue");
    expect(held("userCache")).toBe("cache");
  });
});

describe("the pattern a class's name says", () => {
  test.each([
    ["OrderQueue", "queue"],
    ["OrderFacadeV2", "facade"],
    ["EventEmitter", "publisher"],
    ["RestStore", "store"],
    ["RESTStore", "store"],
    ["DefaultStoreFactory", "factory"], // the last one: a factory of stores
    ["FacadeInterception", "middleware"],
    ["OrderQueueImpl", "queue"],
    ["OrderRepository", "database"],
  ])("%s → %s", (name, pattern) => {
    expect(classPattern(name)).toBe(pattern);
    expect(patternOf({ symbol: name, symbolKind: "class" })).toBe(pattern);
  });

  test.each(["OrderService", "Order", "Restored", "Locksmith", "Caches"])(
    "%s says none",
    (name) => {
      expect(classPattern(name)).toBeUndefined();
    }
  );
});

test("every pattern has a shape, and every pattern shape a name", () => {
  const file = path.resolve(import.meta.dirname, "../../../src/output/writers/report/shapes.js");
  const shapes = vm.runInNewContext(`${readFileSync(file, "utf8")}; globalThis.omkitShapes`, {});
  expect([...shapes.PATTERNS, "plain"].sort()).toEqual([...PATTERNS].sort());
});
