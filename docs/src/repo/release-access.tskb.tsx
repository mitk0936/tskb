import { type File, Doc, H2, H3, P, List, Li, Adr, Relation, ref } from "tskb";

declare global {
  namespace tskb {
    interface Files {
      "repo.codeowners": File<{
        desc: "Names the owner as the reviewer for every file, so every pull request asks for their review.";
        path: ".github/CODEOWNERS";
      }>;
      "repo.security-policy": File<{
        desc: "How to report a vulnerability privately.";
        path: "SECURITY.md";
      }>;
    }
  }
}

const Codeowners = ref as tskb.Files["repo.codeowners"];
const SecurityPolicy = ref as tskb.Files["repo.security-policy"];
const CiWorkflow = ref as tskb.Files["repo.ci-workflow"];
const PrTitleWorkflow = ref as tskb.Files["repo.pr-title-workflow"];
const ReleaseWorkflow = ref as tskb.Files["repo.release-workflow"];
const ReleaseOm = ref as tskb.Modules["repo.release-om"];
const ProtectMain = ref as tskb.Terms["protect-main-ruleset"];
const NpmEnvironment = ref as tskb.Terms["npm-environment"];
const TrustedPublishing = ref as tskb.Terms["trusted-publishing"];
const ReleasePlease = ref as tskb.Externals["release-please"];
const Npm = ref as tskb.Externals["npm"];

export default (
  <Doc
    explains="Why can only the owner publish, and why does the repo hold no npm token?"
    priority="constraint"
  >
    <P>
      Publishing is guarded at three points: what reaches main, which workflow run may publish, and
      what npm accepts. Each one only lets the owner through, and none of them depends on a stored
      secret.
    </P>

    <H2>The three gates</H2>
    <List>
      <Li>
        <b>Reaching main.</b> {ProtectMain} only accepts changes through a pull request with passing
        checks, and only accounts with write access can merge. The owner is the only one, and the
        only admin, so only the owner can bypass the ruleset. {Codeowners} asks for the owner's
        review on every PR.
      </Li>
      <Li>
        <b>Running the publish job.</b> The publish job in {ReleaseWorkflow} runs in the{" "}
        {NpmEnvironment}. That environment only accepts runs from main and waits until the owner
        approves each one. A run from another branch or a fork can't use it.
      </Li>
      <Li>
        <b>Being accepted by npm.</b> With {TrustedPublishing}, {Npm} accepts a package only from
        this repo, from {ReleaseWorkflow}, inside the {NpmEnvironment}. On npmjs.com, each package's
        publishing access is set to require two-factor authentication and refuse tokens, so a leaked
        token couldn't publish either.
      </Li>
    </List>

    <H2>Why there are no secrets</H2>
    <P>
      The repo stores no secrets at all. Each workflow run gets a short-lived GitHub token that
      expires when the run ends. For publishing, GitHub gives the job a signed identity token, which
      npm exchanges for a one-time publish token. There is no npm token to leak, rotate or forget
      about.
    </P>
    <P>
      The default token is read-only, and each workflow asks for only what it needs. {CiWorkflow}{" "}
      reads the code, and {PrTitleWorkflow} reads the PR. The release-please job writes tags,
      releases and the release PR. The pack job installs, builds and packs the packages with a
      read-only token. The publish job gets only the identity token and runs nothing but npm on the
      packed tarballs, so no dependency's install script runs where it could publish. No workflow
      uses <code>pull_request_target</code>, so code from a fork never runs with a token that can
      write.
    </P>

    <H2>Rules</H2>
    <List>
      <Li>
        Never add an npm token as a repo or environment secret. Fix trusted publishing instead.
      </Li>
      <Li>
        Keep the identity-token permission (<code>id-token: write</code>) on the publish job only,
        and keep installs and builds out of that job.
      </Li>
      <Li>
        Pin every action to a full commit SHA, with its version in a comment. A tag can be moved to
        other code, and the release-please job can write to the release PR, which is merged without
        checks. Dependabot updates the pins.
      </Li>
      <Li>
        Don't remove the required reviewer or the main-only rule from the {NpmEnvironment}, and
        don't rename the environment or {ReleaseWorkflow}: npm's trusted publisher names both.
      </Li>
      <Li>
        A new collaborator with write access can merge PRs but can't publish, because the
        environment still waits for the owner. An admin collaborator could bypass {ProtectMain}, so
        only give admin to someone who may also release.
      </Li>
      <Li>
        Security reports go through GitHub's private vulnerability reporting, as {SecurityPolicy}{" "}
        explains, never through public issues.
      </Li>
    </List>

    <Adr
      id="repo-001"
      title="Publish from GitHub with release-please and trusted publishing"
      status="accepted"
      date="2026-12-22"
    >
      <H3>Context</H3>
      <P>
        Releases used to run from the owner's machine. The release om asked which version to bump
        to, ran <code>npm version</code>, and ran <code>npm publish</code> in a fake terminal so the
        owner could type a one-time password. Versions were picked by hand, changelogs were written
        by hand, and nothing tied a package on npm to a commit.
      </P>
      <H3>Decision</H3>
      <P>
        {ReleasePlease} works out versions and changelogs from the commit titles and keeps them in a
        release PR. Merging that PR tags the release, and GitHub publishes it with{" "}
        {TrustedPublishing}, after the owner approves the run. {ReleaseOm} stays as the one command
        the owner runs: it now merges the release PR and follows the run instead of publishing.
      </P>
      <H3>Consequences</H3>
      <List>
        <Li>No npm token exists anywhere, and every package on npm has provenance.</Li>
        <Li>Versions and changelogs follow the commits, with no manual step.</Li>
        <Li>PR titles must follow the convention, so a check enforces it.</Li>
        <Li>
          The release PR runs no checks, and is merged with the admin bypass. {ReleaseOm} checks its
          files first.
        </Li>
        <Li>
          A brand-new package needs one publish by hand before trusted publishing can be set up.
        </Li>
        <Li>Publishing now depends on GitHub Actions being available.</Li>
      </List>
    </Adr>

    <Relation from={NpmEnvironment} to={ReleaseWorkflow} label="gates the publish job of" />
    <Relation from={TrustedPublishing} to={ReleaseWorkflow} label="trusts only" />
  </Doc>
);
