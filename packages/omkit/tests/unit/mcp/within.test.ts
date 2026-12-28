import { afterEach, describe, expect, test, vi } from "vitest";
import { getEventListeners } from "node:events";
import { within } from "../../../src/mcp/tools.ts";

afterEach(() => void vi.useRealTimers());

const never = new Promise<string>(() => {});

/** What a finished wait must leave behind: no timer, no listener. */
function expectCleanedUp(signal: AbortSignal): void {
  expect(vi.getTimerCount()).toBe(0);
  expect(getEventListeners(signal, "abort")).toHaveLength(0);
}

describe("within", () => {
  test("gives the value that arrives in time, and cleans up", async () => {
    vi.useFakeTimers();
    const { signal } = new AbortController();
    expect(await within(Promise.resolve("done"), 1000, signal)).toBe("done");
    expectCleanedUp(signal);
  });

  test("gives undefined once the time is up, and cleans up", async () => {
    vi.useFakeTimers();
    const { signal } = new AbortController();
    const waiting = within(never, 1000, signal);
    await vi.advanceTimersByTimeAsync(1000);
    expect(await waiting).toBeUndefined();
    expectCleanedUp(signal);
  });

  test("gives undefined as soon as the signal aborts, and cleans up", async () => {
    vi.useFakeTimers();
    const call = new AbortController();
    const waiting = within(never, 1000, call.signal);
    call.abort();
    expect(await waiting).toBeUndefined();
    expectCleanedUp(call.signal);
  });

  test("does not wait at all on a signal that is already aborted", async () => {
    vi.useFakeTimers();
    expect(await within(never, 1000, AbortSignal.abort())).toBeUndefined();
    expect(vi.getTimerCount()).toBe(0);
  });
});
