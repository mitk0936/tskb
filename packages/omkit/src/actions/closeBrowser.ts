import type { Browser } from "playwright-core";

/** How long a close may take before it is given up on. */
const CLOSE_WITHIN_MS = 2000;

/**
 * Close a browser, or a CDP connection to one. Never rejects — a failure is logged — and gives up
 * after a short wait: on a broken connection `close()` can hang, which would wedge teardown.
 */
export async function closeBrowser(browser: Browser): Promise<void> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  const gaveUp = new Promise<void>((resolve) => {
    timer = setTimeout(resolve, CLOSE_WITHIN_MS);
  });
  const closed = browser
    .close()
    .catch((error: unknown) => console.error(`could not close the browser: ${String(error)}`));
  await Promise.race([closed, gaveUp]);
  clearTimeout(timer);
}
