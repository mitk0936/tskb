import path from "node:path";
import { existsSync, readFileSync } from "node:fs";
import { execSync } from "node:child_process";
import { z } from "zod";
import { action, om } from "omkit";
import { command, prompt, untilLog } from "omkit/actions";

// This file sits at om/oms, so two levels up is the repo root. `omkit run` sets the child cwd to
// the om file's directory, so resolve from the file's own location, not cwd.
const repoRoot = path.resolve(import.meta.dirname, "../../");

/** The packages this repo publishes, in the order they are offered. */
const PACKAGES = ["tskb", "omkit"] as const;

type Bump = "patch" | "minor" | "major";

/**
 * What a release run lets you vary from outside. Supply as JSON, e.g.
 * OMKIT_ARGS='{"dryRun":true}'.
 */
const releaseArgs = z.object({
  /** Go through every step but publish with `--dry-run`, and put the versions back after. */
  dryRun: z.boolean().default(false),
  /** Publish even when git has uncommitted changes. Pass false to require a clean tree. */
  allowDirty: z.boolean().default(true),
  /**
   * The release kind per package, e.g. {"tskb":"patch","omkit":"skip"}. A package listed here
   * is not asked about; one left out is.
   */
  bumps: z.partialRecord(z.enum(PACKAGES), z.enum(["patch", "minor", "major", "skip"])).default({}),
});

const versionOf = (pkg: string): string =>
  JSON.parse(readFileSync(path.join(repoRoot, "packages", pkg, "package.json"), "utf8")).version;

/** `1.2.3` bumped by `kind`. The packages use plain x.y.z versions, so no prerelease handling. */
function bump(version: string, kind: Bump): string {
  const [major, minor, patch] = version.split(".").map(Number);
  if (kind === "major") return `${major + 1}.0.0`;
  if (kind === "minor") return `${major}.${minor + 1}.0`;
  return `${major}.${minor}.${patch + 1}`;
}

/** A choice that waits for its answer (no timeout), where Enter picks the safe `fallback`. */
const ask = (message: string, choices: { label: string; value: string }[], fallback: string) =>
  prompt({ kind: "choice", message, choices, default: fallback, timeoutMs: 0 }).result;

/** Writes `version` into the package and the lockfile, without a git commit or tag. */
const setVersion = (pkg: string, version: string) =>
  command(
    `npm version ${version} --workspace packages/${pkg} --no-git-tag-version --allow-same-version`,
    {
      cwd: repoRoot,
    }
  ).tag(`Set ${pkg} to version ${version}`).result;

/** Who npm says is logged in; undefined when nobody is, or the session has run out. */
const whoami = action("npm whoami")
  .describe({ summary: "Asks npm who is logged in, if anyone." })
  .run((): string | undefined => {
    try {
      const user = execSync("npm whoami", {
        cwd: repoRoot,
        encoding: "utf8",
        stdio: ["ignore", "pipe", "ignore"],
      }).trim();
      console.log(`logged in to npm as ${user}`);
      return user || undefined;
    } catch {
      console.log("nobody is logged in to npm, or the session has run out");
      return undefined;
    }
  });

/**
 * Shows a link to open in the browser, as a prompt: a run's terminal shows its prompts but not
 * its log lines, so a link only printed would never be seen. npm needs no answer (it carries on
 * by itself once the browser is done), so the prompt goes away as soon as `done` settles, and
 * Enter only clears it sooner.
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

/**
 * Logs in to npm in the browser. `npm login --auth-type=web` prints a link and then waits until
 * that login is finished in the browser. With its output piped into the run it cannot offer to
 * open the browser itself, so the link is picked out of its log and shown in a prompt.
 */
async function logIn(): Promise<void> {
  const login = command("npm login --auth-type=web", { cwd: repoRoot }).tag(
    "Log in to npm in the browser"
  );
  const link = await untilLog((e) => /^https:\/\/\S*npmjs\.com\/login\S*$/.test(e.message.trim()), {
    replay: true,
    timeoutMs: 60_000,
  }).tag("Wait for the login link").result;
  await showLink("Log in to npm in the browser:", link.message.trim(), login.result);
  await login.result;
}

/** npm's own entry script: the npm running this release (`npm run release`), else the one beside node. */
function npmCli(): string {
  const nodeDir = path.dirname(process.execPath);
  const found = [
    process.env.npm_execpath,
    path.join(nodeDir, "node_modules", "npm", "bin", "npm-cli.js"),
    path.join(nodeDir, "..", "lib", "node_modules", "npm", "bin", "npm-cli.js"),
  ].find((p): p is string => !!p && p.endsWith("npm-cli.js") && existsSync(p));
  if (!found) throw new Error("could not find npm-cli.js to publish with");
  return found;
}

/**
 * Publishes one package. An account with two-factor checks makes npm ask for a one-time password
 * on publish, and npm can get it from the browser: it prints a link, waits until you approve
 * there, and retries with the token it gets back. npm only does that in a terminal, though, and
 * a run's output is piped, so it is preloaded with om/scripts/npm-as-tty.cjs to pass that check.
 * `--browser=false` keeps it from reading the terminal it does not have. The link is picked out
 * of its log and shown in a prompt.
 */
async function publish(pkg: string, dryRun: boolean): Promise<void> {
  // Listening before the publish starts, and only to lines from then on, so a link from the
  // package before this one is never shown again.
  const approval = dryRun
    ? undefined
    : untilLog((e) => /^https:\/\/\S*npmjs\.com\/auth\/cli\/\S+$/.test(e.message.trim())).tag(
        `Wait for the link to approve ${pkg}`
      );
  // prepublishOnly cleans and rebuilds the package, so what ships is built from this tree.
  const preload = path.join(repoRoot, "om", "scripts", "npm-as-tty.cjs");
  const args = ["--require", preload, npmCli(), "publish", "--browser=false", "--color=false"];
  const run = command(process.execPath, {
    args: dryRun ? [...args, "--dry-run"] : args,
    cwd: path.join(repoRoot, "packages", pkg),
  }).tag(dryRun ? `Try publishing ${pkg}, without sending it` : `Publish ${pkg} to npm`);
  const shown = approval?.result.then(
    (e) => showLink(`Approve publishing ${pkg} in the browser:`, e.message.trim(), run.result),
    () => {} // no link came: the account asks for no one-time password
  );
  try {
    await run.result;
  } finally {
    approval?.cancel();
    await shown;
  }
}

om("release:publish")
  .describe({
    summary:
      "Publishes a new version of this repo's packages (tskb and omkit) to npm, asking for each one whether it is a fix, a new feature or a breaking change.",
    needs:
      "Someone who may publish these packages to npm (the run asks you to log in, with a link, when nobody is).",
    sideEffects:
      "Raises the version number of each package you pick and publishes it to npm. Afterwards, commit and tag the new version in git yourself.",
  })
  // Deliberately no .mcp(): publishing is for a person at the terminal, not an assistant.
  .args(releaseArgs)
  .run(async ({ snapshot }, { dryRun, allowDirty, bumps }) => {
    const dirty = execSync("git status --porcelain", { cwd: repoRoot, encoding: "utf8" }).trimEnd();
    if (dirty && !allowDirty) {
      throw new Error(
        `git has uncommitted changes; commit them first, or pass {"allowDirty":true}:\n${dirty}`
      );
    }
    if (dirty) console.log(`publishing with uncommitted changes in git:\n${dirty}`);
    // Decide everything first, so the login (and its session) comes right before publishing.
    const planned: { pkg: (typeof PACKAGES)[number]; from: string; to: string }[] = [];
    for (const pkg of PACKAGES) {
      const from = versionOf(pkg);
      const kind =
        bumps[pkg] ??
        (await ask(
          `${pkg} is at ${from}. What kind of release?`,
          [
            { label: `patch  ${from} → ${bump(from, "patch")}  (fixes)`, value: "patch" },
            { label: `minor  ${from} → ${bump(from, "minor")}  (new features)`, value: "minor" },
            {
              label: `major  ${from} → ${bump(from, "major")}  (breaking changes)`,
              value: "major",
            },
            { label: "skip   don't publish this one", value: "skip" },
          ],
          "skip"
        ));
      if (kind === "skip") continue;

      const to = bump(from, kind as Bump);
      // A dry run publishes nothing, so it needs no confirmation.
      const go = dryRun
        ? "yes"
        : await ask(
            `Publish ${pkg}@${to} to npm?`,
            [
              { label: "yes, publish", value: "yes" },
              { label: "no, skip it", value: "no" },
            ],
            "no"
          );
      if (go === "yes") planned.push({ pkg, from, to });
    }

    // npm logins are sessions that run out, so check for one only once there is something to send.
    if (planned.length && !dryRun && !(await whoami().result)) {
      await logIn();
      if (!(await whoami().result)) throw new Error("still not logged in to npm after the login");
    }

    const released: { name: string; from: string; to: string; dryRun: boolean }[] = [];

    for (const { pkg, from, to } of planned) {
      await setVersion(pkg, to);
      try {
        await publish(pkg, dryRun);
      } catch (err) {
        // Nothing went out, so put the version back rather than leave a bump that was never published.
        await setVersion(pkg, from);
        throw err;
      }
      if (dryRun) await setVersion(pkg, from);

      released.push({ name: pkg, from, to, dryRun });
    }

    await snapshot("released", released);
    if (released.length && !dryRun) {
      const tags = released.map((r) => `${r.name}@${r.to}`).join(", ");
      console.log(`Published ${tags}. Commit the version bump and push it.`);
    } else if (!released.length) {
      console.log("Nothing published.");
    }
  });
