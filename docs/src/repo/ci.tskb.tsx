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
    interface Modules {
      "repo.package.json": Module<{
        desc: "The workspace root package.json: the npm workspaces and the scripts the hook, CI and releases call.";
        type: typeof import("../../../package.json");
      }>;
    }
    interface Files {
      "repo.pre-commit-hook": File<{
        desc: "The git pre-commit hook. Runs the same checks as CI before each local commit.";
        path: ".husky/pre-commit";
      }>;
      "repo.commit-msg-hook": File<{
        desc: "The git commit-msg hook. Checks the commit message follows Conventional Commits, with the types and scopes the PR title check allows.";
        path: ".husky/commit-msg";
      }>;
      "repo.ci-workflow": File<{
        desc: "The CI workflow. Checks every pull request and every push to main.";
        path: ".github/workflows/ci.yml";
      }>;
      "repo.pr-title-workflow": File<{
        desc: "The workflow that checks a pull request's title follows Conventional Commits. Lists the allowed types and scopes.";
        path: ".github/workflows/pr-title.yml";
      }>;
      "repo.dependabot-config": File<{
        desc: "Dependabot settings. Opens grouped update PRs for npm packages and GitHub Actions.";
        path: ".github/dependabot.yml";
      }>;
      "repo.contributing": File<{
        desc: "The contributor guide: local setup, the checks, and the commit message format.";
        path: "CONTRIBUTING.md";
      }>;
    }
    interface Externals {
      "github-actions": External<{
        desc: "GitHub's CI service. Runs this repo's workflows on pull requests and pushes.";
        url: "https://docs.github.com/actions";
        kind: "ci-service";
      }>;
    }
    interface Terms {
      "conventional-commits": Term<"The commit message format this repo uses: type(scope): summary. The type decides whether a change is released and how the version moves.">;
      "protect-main-ruleset": Term<"The GitHub ruleset on main: no force-push or deletion, changes land through a pull request, and the ci and pr-title checks must pass. The owner can bypass it.">;
      "squash-merge": Term<"The only merge method the repo allows. A PR lands on main as one commit whose message is the PR title, with the PR body as the commit body.">;
    }
  }
}

const RootPackage = ref as tskb.Modules["repo.package.json"];
const PreCommitHook = ref as tskb.Files["repo.pre-commit-hook"];
const CommitMsgHook = ref as tskb.Files["repo.commit-msg-hook"];
const CiWorkflow = ref as tskb.Files["repo.ci-workflow"];
const PrTitleWorkflow = ref as tskb.Files["repo.pr-title-workflow"];
const DependabotConfig = ref as tskb.Files["repo.dependabot-config"];
const Contributing = ref as tskb.Files["repo.contributing"];
const ReleaseWorkflow = ref as tskb.Files["repo.release-workflow"];
const GithubActions = ref as tskb.Externals["github-actions"];
const ConventionalCommits = ref as tskb.Terms["conventional-commits"];
const ProtectMain = ref as tskb.Terms["protect-main-ruleset"];
const SquashMerge = ref as tskb.Terms["squash-merge"];
const BuildDocs = ref as tskb.Exports["cli.build"];

const PostinstallScript = val as Extract<keyof RootPkg["scripts"], "postinstall">;
const BuildDocsScript = val as Extract<keyof RootPkg["scripts"], "build:docs">;
const BuildScript = val as Extract<keyof RootPkg["scripts"], "build">;
const FormatScript = val as Extract<keyof RootPkg["scripts"], "format">;
const FormatCheckScript = val as Extract<keyof RootPkg["scripts"], "format:check">;
const LintScript = val as Extract<keyof RootPkg["scripts"], "lint">;
const TestScript = val as Extract<keyof RootPkg["scripts"], "test">;

export default (
  <Doc explains="What has to pass before a change lands on main?" priority="constraint">
    <P>
      Every change is checked twice: on the developer's machine by {PreCommitHook}, and on{" "}
      {GithubActions} when it reaches a pull request. {ProtectMain} makes the GitHub checks required
      before merging. All the commands come from {RootPackage}, so a check that fails in CI can be
      run the same way locally. {Contributing} is the short version for outside contributors.
    </P>

    <H2>Locally, on every commit</H2>
    <P>
      {PreCommitHook} runs what CI runs, in this order: <code>npm run {FormatScript}</code>,{" "}
      <code>npm run {LintScript}</code>, <code>npm run {BuildScript}</code> and{" "}
      <code>npm run {TestScript}</code>. A commit that passes it passes CI. It takes a minute or
      two.
    </P>
    <List>
      <Li>
        It formats instead of only checking, so formatting never fails a commit; it is just fixed.
      </Li>
      <Li>
        It runs the full build, not only <code>npm run {BuildDocsScript}</code>. The build
        type-checks both packages, and the docs map and skills are then generated by the fresh code.
        Rebuilding only the docs would use whatever is in <code>dist/</code>, and CI, which builds
        fresh, could then find the generated files out of date.
      </Li>
      <Li>
        It then stages again only the files the developer had staged, plus the generated skill and
        Copilot instruction folders, so other edits in the working tree stay out of the commit. One
        catch: a file that was only partly staged is staged whole.
      </Li>
    </List>
    <P>
      {CommitMsgHook} checks the commit message against {ConventionalCommits}. It reads the allowed
      types and scopes from {PrTitleWorkflow}, so the local check and the PR title check always
      agree. This matters most for commits pushed straight to main, which never get a PR title
      check. <code>git commit --no-verify</code> skips both hooks in an emergency; CI still checks
      the pull request.
    </P>

    <H2>On GitHub, on every pull request and push to main</H2>
    <List>
      <Li>
        {CiWorkflow} installs with <code>npm ci</code>. The root <code>{PostinstallScript}</code>{" "}
        script then builds every package and runs the docs build ({BuildDocs}), so CI never tests
        stale build output.
      </Li>
      <Li>
        It runs <code>npm run {LintScript}</code>, <code>npm run {FormatCheckScript}</code> and{" "}
        <code>npm run {TestScript}</code>.
      </Li>
      <Li>
        Its last step fails if the build changed any tracked file. That means the generated files in
        the commit (the graph, the skills, the Copilot instructions) are out of date. To fix it, run{" "}
        <code>npm run {BuildDocsScript}</code> and commit the result.
      </Li>
      <Li>
        {PrTitleWorkflow} checks that the PR title follows {ConventionalCommits}. Because of{" "}
        {SquashMerge}, the title becomes the commit message on main, and that message is what the
        release tooling reads.
      </Li>
      <Li>
        GitHub's code scanning (CodeQL, in its default setup) also scans the code and the workflows.
        It isn't a required check; its findings show up in the Security tab.
      </Li>
    </List>

    <H2>Rules</H2>
    <List>
      <Li>
        Write PR titles as <code>type(scope): summary</code>, using a type and scope listed in{" "}
        {PrTitleWorkflow}. The type is not cosmetic: <code>feat</code>, <code>fix</code> and{" "}
        <code>perf</code> cause a release, and other types don't.
      </Li>
      <Li>Commit generated files together with the change that caused them.</Li>
      <Li>
        To change the allowed types or scopes, edit {PrTitleWorkflow} only. {CommitMsgHook} reads
        the lists from there.
      </Li>
      <Li>
        Each package's <code>CHANGELOG.md</code> is written by release-please in its own style, so
        Prettier ignores it. Formatting it would fail the format check on the next release merge.
        Don't edit it by hand either; release-please rewrites it.
      </Li>
      <Li>
        Keep the PR title check on the <code>pull_request</code> event. GitHub blocks{" "}
        <code>pull_request_target</code> by default in public repos, and the check only needs to
        read the PR.
      </Li>
      <Li>
        A PR's workflows run from its merge commit with main, as it was when the PR was last
        updated. After a workflow changes on main, older PRs keep running the old version until
        their branch is updated.
      </Li>
      <Li>
        Updating a branch that changes a workflow file needs a GitHub token with the{" "}
        <code>workflow</code> scope. Without it, use the Update branch button on GitHub.
      </Li>
    </List>

    <H2>Dependency updates</H2>
    <P>
      {DependabotConfig} opens one grouped PR a month for npm packages and one for GitHub Actions.
      They go through the same checks. A failing <code>npm ci</code> on such a PR usually means two
      of the updated packages disagree on a peer dependency, and that PR needs a manual fix before
      it can merge. Don't close a Dependabot PR to retrigger it, because Dependabot then skips that
      update. Comment <code>@dependabot rebase</code> instead.
    </P>
    <P>
      Dependabot alerts and security updates are on too. When a dependency has a known
      vulnerability, Dependabot opens a PR for it straight away, outside the monthly schedule.
    </P>

    <Flow
      name="repo-pull-request"
      desc="A developer commits a change and opens a pull request; it is checked locally and on GitHub, then lands on main as one commit"
    >
      <Step node={PreCommitHook} label="formats, lints, builds and tests on commit" />
      <Step node={CommitMsgHook} label="checks the commit message" />
      <Step node={CiWorkflow} label="builds, lints, tests and checks generated files on the PR" />
      <Step node={PrTitleWorkflow} label="checks the PR title" />
      <Step node={ProtectMain} label="allows the merge once both checks pass" />
      <Step node={SquashMerge} label="lands the PR on main as one commit named by its title" />
      <Step node={ReleaseWorkflow} label="reads the new commit to plan the next release" />
    </Flow>

    <Relation from={ProtectMain} to={CiWorkflow} label="requires a passing run of" />
    <Relation from={ProtectMain} to={PrTitleWorkflow} label="requires a passing run of" />
    <Relation from={CiWorkflow} to={BuildDocs} label="re-runs and checks for drift" />
    <Relation
      from={CommitMsgHook}
      to={PrTitleWorkflow}
      label="reads the allowed types and scopes from"
    />
  </Doc>
);
