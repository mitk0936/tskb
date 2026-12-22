import path from "node:path";
import { render } from "ink";
import { App } from "../ui/app.tsx";
import { renderDiagnostics, withSpinner } from "../ui/Report.tsx";
import { reportNoOms } from "./run.ts";
import { pruneRuns, WEEK_MS } from "../../output/folder/prune.ts";
import type { OmkitClient, Verdict } from "../../client/index.ts";

/**
 * Render the interactive shell, which stays up across runs until the user quits. It takes the
 * whole terminal, on the alternate screen, so leaving it gives the shell back as it was; the last
 * run's recap block is printed after that, so where its logs and report went outlives the app.
 * Ink's own Ctrl+C handling is disabled so the app can tear a live run down gracefully first. The
 * exit code is the last run's verdict.
 *
 * Discovery runs first, before Ink takes the terminal: a fatal config problem throws here and the
 * bin's error boundary turns it into a clean crash rather than an empty list. With no oms to show,
 * it reports why (config + warnings) instead of dropping into a blank picker. Non-fatal warnings
 * are printed so they aren't lost behind the UI.
 */
export async function launchUi(client: OmkitClient): Promise<void> {
  const registry = await withSpinner("discovering…", () => client.discover());
  if (registry.oms.length === 0) {
    await reportNoOms(client.tsconfig, registry);
    return;
  }
  if (registry.warnings.length > 0) {
    await renderDiagnostics({
      kind: "warning",
      title: `${registry.warnings.length} warning${registry.warnings.length === 1 ? "" : "s"}`,
      items: registry.warnings.map((w) => ({ head: "", detail: w })),
    });
  }

  // Runs pile up in logs/: before the picker, offer to clear out the ones over a week old.
  // A dry run only counts them; nothing is deleted unless the user picks it.
  const root = path.dirname(path.resolve(client.tsconfig));
  const old = pruneRuns(root, { olderThanMs: WEEK_MS, dryRun: true });

  let finalVerdict: Verdict | undefined;
  const app = render(
    <App
      client={client}
      oms={registry.oms}
      warnings={registry.warnings}
      {...(old.removed.length
        ? { stale: { root, runs: old.removed.length, bytes: old.bytes } }
        : {})}
      onExit={(v) => (finalVerdict = v)}
    />,
    {
      exitOnCtrlC: false,
      alternateScreen: true,
    }
  );
  void app.waitUntilExit().then(() => {
    if (finalVerdict) {
      process.exitCode = finalVerdict.ok ? 0 : 1;
      if (finalVerdict.summary.length) process.stdout.write(`${finalVerdict.summary.join("\n")}\n`);
    }
    // Backstop: the runner disconnects the supervised child so both processes can exit, but if
    // anything (a wedged pipe, a lingering handle) keeps the event loop alive past the grace,
    // force the exit. Unref'd, so it only fires when the process is genuinely stuck — a clean
    // exit beats it to the punch and this never runs.
    setTimeout(() => process.exit(process.exitCode ?? 0), 2000).unref();
  });
}
