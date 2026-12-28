import type { RunEvents, RunSession, Verdict } from "../../src/client/types.ts";

/** A run session with no child behind it: the test fires its events and settles it by hand. */
export function fakeSession() {
  const handlers: { [K in keyof RunEvents]?: RunEvents[K][] } = {};
  let settle!: (verdict: Verdict) => void;
  const session: RunSession = {
    on: (event, handler) => void (handlers[event] ??= [] as never[]).push(handler as never),
    answer: () => {},
    cancel: () => {},
    result: new Promise<Verdict>((resolve) => (settle = resolve)),
  };
  const fire = <K extends keyof RunEvents>(event: K, ...args: Parameters<RunEvents[K]>): void => {
    for (const h of handlers[event] ?? []) (h as (...a: unknown[]) => void)(...args);
  };
  return { session, fire, settle };
}
