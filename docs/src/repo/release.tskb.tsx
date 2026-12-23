import {
  type File,
  type Module,
  type External,
  type Term,
  Doc,
  H2,
  P,
  List,
  Li,
  Flow,
  Step,
  Relation,
  ref,
  val,
} from "tskb";

type RootPkg = typeof import("../../../package.json");

declare global {
  namespace tskb {
    interface Files {
      "repo.release-workflow": File<{
        desc: "The release workflow. Keeps the release PR up to date and publishes to npm once it is merged.";
        path: ".github/workflows/release.yml";
      }>;
      "repo.release-please-config": File<{
        desc: "release-please settings: which packages are released, how they are tagged, and which extra files get the new version.";
        path: "release-please-config.json";
      }>;
      "repo.release-please-manifest": File<{
        desc: "The last released version of each package. release-please reads and updates it.";
        path: ".release-please-manifest.json";
      }>;
    }
    interface Modules {
      "repo.release-om": Module<{
        desc: "The om behind npm run release: a shortcut for the owner's part of a release. Finds the open release PR, asks for confirmation, merges it and follows the release workflow to the end.";
        type: typeof import("../../../om/oms/release.js");
      }>;
    }
    interface Externals {
      "release-please": External<{
        desc: "Google's release tool. Turns Conventional Commits on main into a release PR with version bumps and changelogs, and tags the release when that PR is merged.";
        url: "https://github.com/googleapis/release-please";
        kind: "github-action";
      }>;
    }
    interface Terms {
      "release-pr": Term<"The pull request release-please keeps open on main. It holds the next version bump and changelog for each package that has unreleased changes.">;
      "npm-environment": Term<"The GitHub environment named npm. The publish job runs in it, only from main, and only after the owner approves the run.">;
      "trusted-publishing": Term<"npm's tokenless publishing. npm trusts a named GitHub repo, workflow and environment, so no npm token is stored as a secret.">;
    }
  }
}

const ReleaseWorkflow = ref as tskb.Files["repo.release-workflow"];
const ReleaseConfig = ref as tskb.Files["repo.release-please-config"];
const ReleaseManifest = ref as tskb.Files["repo.release-please-manifest"];
const ReleaseOm = ref as tskb.Modules["repo.release-om"];
const ReleasePlease = ref as tskb.Externals["release-please"];
const Npm = ref as tskb.Externals["npm"];
const ReleasePr = ref as tskb.Terms["release-pr"];
const NpmEnvironment = ref as tskb.Terms["npm-environment"];
const TrustedPublishing = ref as tskb.Terms["trusted-publishing"];
const ConventionalCommits = ref as tskb.Terms["conventional-commits"];
const SquashMerge = ref as tskb.Terms["squash-merge"];
const TskbPackage = ref as tskb.Folders["TSKB.Package.Root"];
const OmkitPackage = ref as tskb.Folders["omkit"];

const ReleaseScript = val as Extract<keyof RootPkg["scripts"], "release">;
const PostinstallScript = val as Extract<keyof RootPkg["scripts"], "postinstall">;

export default (
  <Doc explains="How does a change become a published npm release?" priority="essential">
    <P>
      {TskbPackage} and {OmkitPackage} are released separately, each with its own version, tag and
      changelog. Nobody picks a version by hand: {ReleasePlease} works it out from the{" "}
      {ConventionalCommits} that landed on main since the last release. Nobody publishes from a
      laptop either: GitHub builds and publishes, and only after the owner approves.
    </P>

    <H2>Which package, and which version</H2>
    <List>
      <Li>
        A commit belongs to a package if it changes files inside that package's folder. A commit
        that changes both packages releases both. Commits that only touch the docs, the om scripts
        or the workflows release nothing.
      </Li>
      <Li>
        <code>fix</code> and <code>perf</code> bump the patch version. <code>feat</code> bumps the
        minor version.
      </Li>
      <Li>
        A breaking change (<code>!</code> after the type, or a <code>BREAKING CHANGE:</code> footer)
        bumps the minor version while a package is below 1.0, and the major version after.
      </Li>
      <Li>
        <code>docs</code>, <code>refactor</code>, <code>test</code>, <code>build</code>,{" "}
        <code>ci</code> and <code>chore</code> don't release on their own. To force a release, add a{" "}
        <code>Release-As: x.y.z</code> footer to a commit that changes the package. With{" "}
        {SquashMerge}, that footer goes at the end of the PR description.
      </Li>
      <Li>
        Each release gets a tag like <code>tskb-v1.2.3</code> and a GitHub Release with its
        changelog entry.
      </Li>
    </List>

    <H2>How it works</H2>
    <List>
      <Li>
        On every push to main, {ReleaseWorkflow} runs {ReleasePlease}. It opens or updates one{" "}
        {ReleasePr} that covers every package with unreleased changes.
      </Li>
      <Li>
        The release PR bumps the version in each package's <code>package.json</code>, in the root
        lockfile and in {ReleaseManifest}, and adds the changelog entry. {ReleaseConfig} lists the
        packages and the extra files to bump.
      </Li>
      <Li>
        The owner runs <code>npm run {ReleaseScript}</code>. {ReleaseOm} checks that the release PR
        changes only versions and changelogs, shows what it contains, asks for confirmation, merges
        it, and follows the workflow run until it finishes. It needs the GitHub CLI signed in as the
        owner, because it merges with the admin bypass. Everything happens on GitHub: the local
        branch and working tree don't matter, and nothing local is built or published. Pull main
        afterwards to get the version bumps.
      </Li>
      <Li>
        The merge starts {ReleaseWorkflow} again. This time {ReleasePlease} creates the tags and
        GitHub Releases and tells the next job which packages to publish.
      </Li>
      <Li>
        The pack job checks out the merge commit and installs with <code>npm ci</code>, and the root{" "}
        <code>{PostinstallScript}</code> script builds everything. Then it packs each released
        package into a tarball and keeps the tarballs on the run.
      </Li>
      <Li>
        The publish job waits in the {NpmEnvironment} until the owner approves it on the run's page.
        It runs once for each package, and publishes that package's tarball with {TrustedPublishing}
        . It installs and builds nothing, so no dependency's code runs where it could publish. What
        lands on npm is built from the tagged commit, never from a local folder, and npm shows a
        provenance badge that links it back to the run.
      </Li>
    </List>
    <P>
      To see what the open release PR would release without merging it, run{" "}
      <code>npm run {ReleaseScript} -- --dryRun true</code>.
    </P>

    <H2>What npm run release is for</H2>
    <P>
      {ReleaseOm} is a shortcut, not a requirement. The release itself is the merge of the{" "}
      {ReleasePr} and the workflow run that follows it, and both happen on GitHub. The script only
      does the owner's part from the terminal. By hand, the same steps are:
    </P>
    <List>
      <Li>
        Open the PR labelled <code>autorelease: pending</code> and read what it releases. Its Files
        tab must show only <code>package.json</code> and <code>CHANGELOG.md</code> files, the
        manifest and <code>package-lock.json</code>. Anything else means something else wrote to the
        release branch: don't merge it.
      </Li>
      <Li>
        Merge it, ticking the option to bypass the rules. Its required checks never run, so a normal
        merge is blocked.
      </Li>
      <Li>Find the release run in the Actions tab and approve the npm environment there.</Li>
      <Li>Watch the run to the end, then check the new tags and GitHub Releases.</Li>
    </List>
    <P>
      What the script saves is checking the files, the bypass, finding the right run, and watching
      it. It merges only the commit whose files it checked, waits for the run, shows the approval
      link, fails loudly if publishing failed, and lists the new releases at the end. It has no{" "}
      <code>.mcp()</code> on purpose, so an assistant can't release.
    </P>

    <H2>When something goes wrong</H2>
    <List>
      <Li>
        <b>No release PR appears.</b> No commit since the last release has a type that releases, or
        no commit changed a package folder. Check the commit titles on main.
      </Li>
      <Li>
        <b>The release PR shows no checks.</b> This is expected. A PR opened with a workflow's
        built-in token doesn't start other workflows, so CI and the title check never run there.{" "}
        {ReleaseOm} merges it with the admin bypass, after checking its files.
      </Li>
      <Li>
        <b>The script refuses to merge because the PR changes other files.</b> Something other than
        release-please pushed to the release branch. Don't merge it. Find out what wrote the extra
        files, then close the PR; release-please opens a fresh one on the next push to main.
      </Li>
      <Li>
        <b>
          Publishing fails with <code>E404 Not Found - PUT</code>.
        </b>{" "}
        npm has no trusted publisher set up for that package. The owner runs{" "}
        <code>
          npm trust github PACKAGE --file release.yml --repo mitk0936/tskb --env npm --allow-publish
        </code>{" "}
        and checks the result with <code>npm trust list PACKAGE</code>.
      </Li>
      <Li>
        <b>
          Publishing fails with <code>E422</code> about the repository.
        </b>{" "}
        The package's <code>repository.url</code> doesn't match the GitHub repo. See the package
        manifest rules.
      </Li>
      <Li>
        <b>After any failed publish</b>, the tags and GitHub Releases already exist, so don't make a
        new release. Fix the cause and use Re-run failed jobs on the run. The rerun waits for
        approval again and reuses the packed tarballs, which the run keeps for 7 days; after that,
        rerun all jobs. One package failing doesn't stop the other from publishing.
      </Li>
    </List>

    <H2>Adding a new package</H2>
    <P>
      Add it to {ReleaseConfig}, including the lockfile entry under <code>extra-files</code>, and
      add its current version to {ReleaseManifest}. npm only allows a trusted publisher on a package
      that already exists. So publish the first version by hand, then set up trusted publishing and
      turn off token publishing for it on npmjs.com.
    </P>

    <Flow
      name="repo-release"
      desc="A releasable commit lands on main; release-please prepares the release PR, the owner merges it, and GitHub publishes the packages to npm"
      priority="essential"
    >
      <Step node={ReleaseWorkflow} label="runs on every push to main" />
      <Step node={ReleasePlease} label="opens or updates the release PR" />
      <Step node={ReleasePr} label="holds the version bumps and changelogs" />
      <Step node={ReleaseOm} label="the owner confirms and merges the release PR" />
      <Step node={ReleasePlease} label="tags each package and creates its GitHub Release" />
      <Step node={NpmEnvironment} label="waits for the owner's approval" />
      <Step node={Npm} label="receives each package through trusted publishing" />
    </Flow>

    <Relation from={ReleasePlease} to={ReleaseConfig} label="is configured by" />
    <Relation from={ReleasePlease} to={ReleaseManifest} label="reads and updates" />
    <Relation from={ReleaseOm} to={ReleasePr} label="merges" />
  </Doc>
);
