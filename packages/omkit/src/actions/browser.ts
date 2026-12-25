import { chromium, type Browser, type LaunchOptions } from "playwright-core";
import { basename } from "node:path";
import { action } from "../core/action.ts";
import { untilAborted } from "../foundation/untilAborted.ts";
import { closeBrowser } from "./closeBrowser.ts";

// Re-export so consumers can name the handle without importing playwright-core directly.
export type { Browser } from "playwright-core";

export interface BrowserOptions {
  /** Run without a visible window. Default false — the browser is visible. */
  headless?: boolean;
  /**
   * Which Chromium to launch. Defaults to the installed Google Chrome (`"chrome"`):
   * playwright-core ships no bundled browser, so a channel (or {@link executablePath})
   * is what lets `launch` succeed without a separate `playwright install`. Pass an
   * empty string to use a bundled Chromium instead.
   */
  channel?: string;
  /** Absolute path to a browser executable, overriding {@link channel}. */
  executablePath?: string;
  /** Extra flags for the browser process (e.g. `"--start-maximized"`). */
  args?: string[];
}

/**
 * Launches a Chromium browser with Playwright and publishes the live {@link Browser}
 * as this action's handle, so a driver — e.g. `chromePage("Explorer", await browser.ref,
 * { url })` — can await `instance.ref` and open pages in it. This owns the browser it
 * launches (unlike a CDP endpoint handed to `chromePage`, which belongs to its opener),
 * so teardown closes it. Replaces the external chromedriver/WebDriver dance.
 *
 * Daemon-shaped: launch + attach, stay alive until the run's `signal` aborts, then close
 * the browser (bounded by a short race, so a wedged `close()` can't stall teardown).
 */
export const browser = action("browser")
  .describe({
    summary: "Opens a Chrome browser for this run, and closes it again when the run ends.",
  })
  .ref<Browser>()
  .run(async ({ signal, attach, tag }, opts: BrowserOptions = {}) => {
    const { headless = false, channel = "chrome", executablePath, args } = opts;
    // Which browser, how it shows, and where it can be driven from, so two read apart.
    tag(executablePath ? basename(executablePath) : channel || "chromium");
    if (headless) tag("headless");
    const cdp = args?.map((a) => /^--remote-debugging-port=(\d+)$/.exec(a)?.[1]).find(Boolean);
    if (cdp) tag(`CDP :${cdp}`);

    const launchOpts: LaunchOptions = { headless, args };
    if (executablePath) launchOpts.executablePath = executablePath;
    else if (channel) launchOpts.channel = channel;

    const launched = await chromium.launch(launchOpts);
    // It's ours to close from here on, however this ends — attach runs the caller's listeners.
    try {
      console.log(
        `launched ${executablePath || channel || "chromium"}${headless ? " (headless)" : ""}`
      );
      attach(launched); // resolves instance.ref → the live Browser
      await untilAborted(signal); // daemon: hold the browser open until teardown
    } finally {
      await closeBrowser(launched);
    }
  });
