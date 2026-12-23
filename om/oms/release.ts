import path from "node:path";
import { execFileSync } from "node:child_process";
import { z } from "zod";
import { action, om } from "omkit";
import { command, pollUntil, prompt } from "omkit/actions";

// This file sits at om/oms, so two levels up is the repo root. `omkit run` sets the child cwd to
// the om file's directory, so resolve from the file's own location, not cwd.
const repoRoot = path.resolve(import.meta.dirname, "../../");

/**
 * Tell the person running the release what happened. omkit captures console output into the run
 * log and shows only milestones in the terminal, so write the message to both.
 */
function tell(message: string): void {
  console.log(message);
  process.stdout.write(`\n${message}\n\n`);
}

/**
 * What a release run lets you vary from outside. Supply as JSON, e.g.
 * OMKIT_ARGS='{"dryRun":true}'.
 */
const releaseArgs = z.object({
  /** Show what the open release PR would release, then stop without merging anything. */
  dryRun: z.boolean().default(false),
});

/** The release PR that release-please keeps open on GitHub. */
interface ReleasePr {
  number: number;
  title: string;
  body: string;
  url: string;
}

/** A run of the release workflow, as `gh run list/view` reports it. */
interface WorkflowRun {
  databaseId: number;
  url: string;
  status: string;
  conclusion: string;
}

/** Runs `gh` with `args` in the repo and parses what it prints as JSON. */
function gh<T>(args: string[]): T {
  const out = execFileSync("gh", args, {
    cwd: repoRoot,
    encoding: "utf8",
    stdio: ["ignore", "pipe", "pipe"],
  });
  return JSON.parse(out) as T;
}

const findReleasePr = action("find the release PR")
  .describe({ summary: "Asks GitHub for the release PR that release-please keeps open, if any." })
  .run((): ReleasePr | undefined => {
    const [pr] = gh<ReleasePr[]>([
      "pr",
      "list",
      "--label",
      "autorelease: pending",
      "--state",
      "open",
      "--json",
      "number,title,body,url",
      "--limit",
      "1",
    ]);
    return pr;
  });

/**
 * The only files a release PR may change: each package's package.json and CHANGELOG.md, the
 * release-please manifest, and the lockfile's copy of the versions.
 */
const RELEASE_FILES = [
  /^packages\/[^/]+\/(package\.json|CHANGELOG\.md)$/,
  /^\.release-please-manifest\.json$/,
  /^package-lock\.json$/,
];

const checkReleaseFiles = action("check the release PR's files")
  .describe({
    summary:
      "Fails if the release PR changes anything but versions and changelogs. The release PR is merged without checks, so this is what keeps code out of it.",
  })
  .run((_ctx, pr: number): string => {
    const { files, headRefOid } = gh<{ files: { path: string }[]; headRefOid: string }>([
      "pr",
      "view",
      String(pr),
      "--json",
      "files,headRefOid",
    ]);
    const unexpected = files
      .map((f) => f.path)
      .filter((p) => !RELEASE_FILES.some((r) => r.test(p)));
    if (unexpected.length) {
      throw new Error(
        `Release PR #${pr} changes files a release never touches, so it was not merged: ${unexpected.join(", ")}`
      );
    }
    return headRefOid;
  });

const mergeCommitOf = action("read the merge commit")
  .describe({ summary: "Asks GitHub which commit a merged PR became on main." })
  .run((_ctx, pr: number): string => {
    const { mergeCommit } = gh<{ mergeCommit: { oid: string } | null }>([
      "pr",
      "view",
      String(pr),
      "--json",
      "mergeCommit",
    ]);
    if (!mergeCommit) throw new Error(`PR #${pr} has no merge commit; was it merged?`);
    return mergeCommit.oid;
  });

const releasesSince = action("list the new GitHub Releases")
  .describe({ summary: "Lists the GitHub Releases published since a given time." })
  .run((_ctx, since: string) =>
    gh<{ tagName: string; publishedAt: string }[]>([
      "release",
      "list",
      "--limit",
      "10",
      "--json",
      "tagName,publishedAt",
    ])
      .filter((r) => r.publishedAt >= since)
      .map((r) => ({
        tag: r.tagName,
        url: `https://github.com/mitk0936/tskb/releases/tag/${r.tagName}`,
      }))
  );

/**
 * Shows a link to open in the browser, as a prompt: a run's terminal shows its prompts but not
 * its log lines, so a link only printed would never be seen. Nothing needs to be typed (the run
 * carries on by itself), so the prompt goes away as soon as `done` settles, and Enter only
 * clears it sooner.
 */
async function showLink(what: string, url: string, done: Promise<unknown>): Promise<void> {
  const shown = prompt({
    message: `${what}\n${url}\nThis carries on by itself once you are done there.`,
    default: "",
    timeoutMs: 0,
  });
  void done.then(
    () => shown.cancel(),
    () => shown.cancel()
  );
  await shown.result.catch(() => {});
}

om("release:publish")
  .describe({
    summary:
      "Ships the open release PR: shows what it releases, asks you to confirm, merges it, and follows the GitHub workflow that publishes tskb and omkit to npm. A shortcut for your part of a release; the release itself runs on GitHub.",
    needs: [
      "The GitHub CLI (gh), signed in as the repo owner. It merges with the admin bypass, because the release PR never gets the required checks.",
      "An open release PR. release-please opens one when a feat, fix or perf commit that changes a package lands on main; with none open, the run says so and stops.",
    ],
    sideEffects:
      "Merges the release PR. Its workflow then tags each package, creates the GitHub Releases and, once you approve the npm environment at the link the run shows, publishes to npm.",
    local:
      "Nothing local is used: any branch or working tree is fine, and nothing is built or published from your machine. Pull main afterwards to get the version bumps.",
    byHand:
      "Check that the PR labelled 'autorelease: pending' changes only package.json and CHANGELOG.md files, the manifest and package-lock.json, merge it on GitHub ticking bypass rules, then approve the npm environment on the release run in the Actions tab.",
    docs: "docs/src/repo/release.tskb.tsx",
  })
  // Deliberately no .mcp(): releasing is for a person at the terminal, not an assistant.
  .args(releaseArgs)
  .run(async ({ snapshot }, { dryRun }) => {
    const pr = await findReleasePr().tag("Find the open release PR").result;
    if (!pr) {
      tell(
        "Nothing to release: no release PR is open. release-please opens one when a feat, fix or perf commit that changes a package lands on main."
      );
      return;
    }

    const checkedHead = await checkReleaseFiles(pr.number).tag("Check the release PR's files")
      .result;

    const summary = `${pr.title} (#${pr.number})\n${pr.url}\n\n${pr.body}`;
    if (dryRun) {
      tell(`Would release:\n${summary}`);
      await snapshot("release-pr", pr);
      return;
    }

    const go = await prompt({
      kind: "choice",
      message: `Release this?\n\n${summary}`,
      choices: [
        { label: "yes, merge it and publish", value: "yes" },
        { label: "no, leave it open", value: "no" },
      ],
      default: "no",
      timeoutMs: 0,
    }).result;
    if (go !== "yes") {
      tell("Left the release PR open.");
      return;
    }

    const mergedAt = new Date().toISOString();
    await command("gh", {
      // Merge only the commit whose files were checked, in case the branch moved since.
      args: [
        "pr",
        "merge",
        String(pr.number),
        "--squash",
        "--admin",
        "--match-head-commit",
        checkedHead,
      ],
      cwd: repoRoot,
    }).tag(`Merge release PR #${pr.number}`).result;
    const sha = await mergeCommitOf(pr.number).tag("Read the merge commit").result;

    const run = await pollUntil(
      "the release workflow starts",
      () =>
        gh<WorkflowRun[]>([
          "run",
          "list",
          "--workflow",
          "release.yml",
          "--commit",
          sha,
          "--json",
          "databaseId,url,status,conclusion",
          "--limit",
          "1",
        ])[0],
      { intervalMs: 5_000, timeoutMs: 180_000 }
    ).tag("Wait for the release workflow to start").result;

    // The publish job waits on the npm environment's approval, so the link goes up while the
    // run is followed, and comes down when it finishes.
    const finished = pollUntil(
      "the release workflow finishes",
      () => {
        const now = gh<WorkflowRun>([
          "run",
          "view",
          String(run.databaseId),
          "--json",
          "databaseId,url,status,conclusion",
        ]);
        return now.status === "completed" ? now : undefined;
      },
      { intervalMs: 10_000, timeoutMs: 30 * 60_000 }
    ).tag("Follow the release workflow");
    await showLink("Approve the npm environment for the publish job:", run.url, finished.result);
    const done = await finished.result;
    if (done.conclusion !== "success") {
      throw new Error(`The release workflow ended as "${done.conclusion}": ${done.url}`);
    }

    const released = await releasesSince(mergedAt).tag("List the new releases").result;
    await snapshot("released", released);
    tell(
      released.length
        ? `Released ${released.map((r) => r.tag).join(", ")}.`
        : "The workflow succeeded, but no new GitHub Release was found."
    );
  });
