import { chromium, type Browser } from "playwright-core";
import { afterEach, describe, expect, test, vi } from "vitest";
import { om } from "../../../src/index.ts";
import { browser } from "../../../src/actions/browser.ts";
import { chromePage } from "../../../src/actions/chrome-page.ts";
import { ExecutionTree } from "../../../src/core/ExecutionTree.ts";

afterEach(() => {
  vi.restoreAllMocks();
  ExecutionTree.reset();
  process.exitCode = 0;
});

/** A browser with one page open, which fails to load any other. Counts how often it is closed. */
function fakeBrowser(close: () => Promise<void> = async () => {}) {
  const page = {
    mainFrame: () => page,
    on: () => {},
    url: () => "http://localhost:3000/",
    goto: async () => {
      throw new Error("net::ERR_CONNECTION_REFUSED");
    },
    evaluate: async () => {},
    context: () => context,
  };
  const context = {
    addInitScript: async () => {},
    pages: () => [page],
    newPage: async () => page,
  };
  const closed = vi.fn(close);
  return { browser: { contexts: () => [context], close: closed } as unknown as Browser, closed };
}

/** Run `launch` as an om's only step and hand back how it failed, if it did. */
async function failureOf(launch: () => { result: Promise<unknown> }): Promise<string> {
  let failure = "none";
  await om("browser-cleanup").run(async () => {
    await launch().result.catch((error: Error) => (failure = error.message));
  });
  return failure;
}

describe("chromePage closes the CDP connection it opened", () => {
  const connects = (fake: Browser) =>
    vi.spyOn(chromium, "connectOverCDP").mockResolvedValue(fake as never);

  test("when no open page matches", async () => {
    const { browser, closed } = fakeBrowser();
    connects(browser);
    const failure = await failureOf(() => chromePage("x", "localhost:9222", { match: "nope" }));
    expect(failure).toContain("no open page matched nope");
    expect(closed).toHaveBeenCalledTimes(1);
  });

  test("when the page fails to load", async () => {
    const { browser, closed } = fakeBrowser();
    connects(browser);
    const failure = await failureOf(() => chromePage("x", "localhost:9222", { url: "http://a" }));
    expect(failure).toContain("ERR_CONNECTION_REFUSED");
    expect(closed).toHaveBeenCalledTimes(1);
  });

  test("when it is cancelled", async () => {
    const { browser, closed } = fakeBrowser();
    connects(browser);
    await om("browser-cleanup").run(async () => {
      const page = chromePage("x", "localhost:9222");
      await page.ref;
      expect(closed).not.toHaveBeenCalled();
      page.cancel();
      await page.result;
    });
    expect(closed).toHaveBeenCalledTimes(1);
  });

  test("but never a browser it was handed", async () => {
    const { browser, closed } = fakeBrowser();
    await failureOf(() => chromePage("x", browser, { match: "nope" }));
    await failureOf(() => chromePage("x", browser, { url: "http://a" }));
    expect(closed).not.toHaveBeenCalled();
  });
});

describe("browser closes what it launched", () => {
  const launches = (fake: Browser) => vi.spyOn(chromium, "launch").mockResolvedValue(fake as never);

  test('when an on("attached") listener throws', async () => {
    const { browser: fake, closed } = fakeBrowser();
    launches(fake);
    const failure = await failureOf(() => {
      const launched = browser();
      launched.on("attached", () => {
        throw new Error("listener threw");
      });
      return launched;
    });
    expect(failure).toBe("listener threw");
    expect(closed).toHaveBeenCalledTimes(1);
  });

  test("when it is cancelled, without waiting for a close that hangs", async () => {
    const { browser: fake, closed } = fakeBrowser(() => new Promise(() => {}));
    launches(fake);
    await om("browser-cleanup").run(async () => {
      const launched = browser();
      await launched.ref;
      launched.cancel();
      await launched.result; // settles though close() never does
    });
    expect(closed).toHaveBeenCalledTimes(1);
  });
});
