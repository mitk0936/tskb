import path from "node:path";
import { readFileSync } from "node:fs";
import { execSync } from "node:child_process";
import { z } from "zod";
import { om } from "omkit";
import { command, prompt } from "omkit/actions";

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
  /** Publish even when git has uncommitted changes. Off: a release should be a commit. */
  allowDirty: z.boolean().default(false),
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

om("release:publish")
  .describe({
    summary:
      "Publishes a new version of this repo's packages (tskb and omkit) to npm, asking for each one whether it is a fix, a new feature or a breaking change.",
    needs:
      "Someone logged in to npm who may publish these packages (npm login), and no unsaved changes in git.",
    sideEffects:
      "Raises the version number of each package you pick and publishes it to npm. Afterwards, commit and tag the new version in git yourself.",
  })
  // Deliberately no .mcp(): publishing is for a person at the terminal, not an assistant.
  .args(releaseArgs)
  .run(async ({ snapshot }, { dryRun, allowDirty, bumps }) => {
    const dirty = execSync("git status --porcelain", { cwd: repoRoot, encoding: "utf8" }).trim();
    if (dirty && !allowDirty) {
      throw new Error(
        `git has uncommitted changes; commit them first, or pass {"allowDirty":true}:\n${dirty}`
      );
    }
    if (!dryRun)
      await command("npm whoami", { cwd: repoRoot }).tag("Check who is logged in to npm").result;

    const released: { name: string; from: string; to: string; dryRun: boolean }[] = [];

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
      if (go !== "yes") continue;

      await setVersion(pkg, to);

      const otp = dryRun
        ? ""
        : (
            await prompt({
              message: `npm one-time password for ${pkg} (Enter if you don't use one)`,
              default: "",
              timeoutMs: 0,
            }).result
          ).trim();

      // prepublishOnly cleans and rebuilds the package, so what ships is built from this tree.
      // The one-time password goes in through the environment, so it never lands in the
      // command line the run log and the report record.
      try {
        await command(dryRun ? "npm publish --dry-run" : "npm publish", {
          cwd: path.join(repoRoot, "packages", pkg),
          env: otp ? { ...process.env, NPM_CONFIG_OTP: otp } : undefined,
        }).tag(dryRun ? `Try publishing ${pkg}, without sending it` : `Publish ${pkg} to npm`)
          .result;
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
