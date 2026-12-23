import { Doc, H2, P, List, Li, Relation, ref, val, type DotPath } from "tskb";

type TskbPkg = typeof import("../../../packages/tskb/package.json");
type OmkitPkg = typeof import("../../../packages/omkit/package.json");
type RootPkg = typeof import("../../../package.json");

const TskbManifest = ref as tskb.Modules["package.json"];
const OmkitManifest = ref as tskb.Modules["omkit.package.json"];
const RootPackage = ref as tskb.Modules["repo.package.json"];
const ReleaseWorkflow = ref as tskb.Files["repo.release-workflow"];
const ReleasePlease = ref as tskb.Externals["release-please"];
const TrustedPublishing = ref as tskb.Terms["trusted-publishing"];

const TskbBin = val as keyof TskbPkg["bin"];
const OmkitBin = val as keyof OmkitPkg["bin"];
const BinField = val as Extract<keyof TskbPkg, "bin">;
const FilesField = val as Extract<keyof TskbPkg, "files">;
const VersionField = val as Extract<keyof TskbPkg, "version">;
const RepositoryUrl = val as DotPath<TskbPkg, ["repository", "url"]>;
const RepositoryDirectory = val as DotPath<OmkitPkg, ["repository", "directory"]>;
const BuildScript = val as Extract<keyof RootPkg["scripts"], "build">;

export default (
  <Doc
    explains="What must a package's package.json get right to publish cleanly?"
    priority="constraint"
  >
    <P>
      {TskbManifest} and {OmkitManifest} are what npm reads when {ReleaseWorkflow} publishes. npm
      fixes some mistakes in them silently, and the fix can remove something you need. The rules
      below each come from a real failure.
    </P>

    <H2>Rules</H2>
    <List>
      <Li>
        <b>
          Write <code>{BinField}</code> paths without a leading <code>./</code>.
        </b>{" "}
        npm 11 treats <code>./dist/cli/index.js</code> as invalid and drops the entry from the
        manifest it sends to the registry. The package then installs without its command. Both the{" "}
        <code>{TskbBin}</code> and <code>{OmkitBin}</code> commands use the plain{" "}
        <code>dist/cli/index.js</code> form.
      </Li>
      <Li>
        <b>
          Keep <code>{RepositoryUrl}</code> pointing at this GitHub repo, in the{" "}
          <code>git+https://github.com/mitk0936/tskb.git</code> form.
        </b>{" "}
        {TrustedPublishing} checks it against the repo the workflow ran in. If they don't match, npm
        rejects the publish with <code>E422</code>. Add <code>{RepositoryDirectory}</code> with the
        package's folder, so the npm page links to the right place.
      </Li>
      <Li>
        <b>
          List the build output in <code>{FilesField}</code>, and never the sources.
        </b>{" "}
        npm always adds <code>package.json</code>, the README and the license on its own.
      </Li>
      <Li>
        <b>
          Give the package a <code>build</code> script that produces everything in{" "}
          <code>{FilesField}</code>.
        </b>{" "}
        The release workflow doesn't run a separate build: the root <code>{BuildScript}</code>{" "}
        script in {RootPackage} builds each workspace during <code>npm ci</code>, and the pack job
        packs the folder as it is. A package without a <code>build</code> script would publish
        whatever its folder happens to contain.
      </Li>
      <Li>
        <b>Keep the package's folder name the same as its npm name.</b> The publish job finds each
        package's tarball by its folder name.
      </Li>
      <Li>
        <b>
          Don't change <code>{VersionField}</code> by hand.
        </b>{" "}
        {ReleasePlease} owns it and keeps it in step with the release manifest and the lockfile.
      </Li>
    </List>

    <H2>How to check</H2>
    <P>
      Run <code>npm publish --dry-run --workspace packages/NAME</code> before changing these fields.
      Any line saying npm "auto-corrected" the package.json is a bug to fix. An error that the
      version is already published is expected, because a dry run uses the current version.
    </P>

    <Relation from={ReleaseWorkflow} to={TskbManifest} label="publishes the package described by" />
    <Relation
      from={ReleaseWorkflow}
      to={OmkitManifest}
      label="publishes the package described by"
    />
  </Doc>
);
