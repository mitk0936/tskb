import {
  type Folder,
  type Module,
  type External,
  Doc,
  H1,
  P,
  List,
  Li,
  Flow,
  Step,
  Relation,
  ref,
} from "tskb";

declare global {
  namespace tskb {
    interface Folders {
      tests: Folder<{
        desc: "End-to-end tests for the tskb CLI.";
        path: "tests";
        boundary: "E2E tests";
      }>;
      "tests.e2e": Folder<{
        desc: "E2E test files that run the CLI and check its output.";
        path: "tests/e2e";
      }>;
      "tests.e2e.fixture": Folder<{
        desc: "A small sample project used as the test subject — like a real repo that adopted tskb.";
        path: "tests/e2e/fixture";
        boundary: "test-fixtures";
      }>;
      "tests.e2e.fixture.src": Folder<{
        desc: "Fixture source code (models, services, routes).";
        path: "tests/e2e/fixture/src";
      }>;
      "tests.e2e.fixture.docs": Folder<{
        desc: "Fixture .tskb.tsx docs covering all doc priorities.";
        path: "tests/e2e/fixture/docs";
      }>;
    }

    interface Externals {
      vitest: External<{
        desc: "The test runner.";
        url: "https://vitest.dev";
        kind: "npm-package";
      }>;
    }

    interface Modules {
      "vitest.config": Module<{
        desc: "Vitest configuration.";
        type: typeof import("../../../vitest.config.js");
      }>;
      "tests.global-setup": Module<{
        desc: "Builds the fixture graph once before tests run; cleans up after.";
        type: typeof import("tests/e2e/global-setup.js");
      }>;
      "tests.helpers": Module<{
        desc: "Shared helpers used by every test file.";
        type: typeof import("tests/e2e/helpers.js");
      }>;
      "tests.init": Module<{
        desc: "Tests for `tskb init`.";
        type: typeof import("tests/e2e/init.test.js");
      }>;
      "tests.build": Module<{
        desc: "Tests for `tskb build` output.";
        type: typeof import("tests/e2e/build.test.js");
      }>;
      "tests.commands": Module<{
        desc: "Tests for every query command.";
        type: typeof import("tests/e2e/commands.test.js");
      }>;
      "tests.disambiguation": Module<{
        desc: "Tests for resolving identifiers that match more than one node.";
        type: typeof import("tests/e2e/disambiguation.test.js");
      }>;
      "tests.explorer-serve": Module<{
        desc: "Tests for the served explorer.";
        type: typeof import("tests/e2e/explorer-serve.test.js");
      }>;

      "tests.explorer-export": Module<{
        desc: "Tests for the exported explorer.";
        type: typeof import("tests/e2e/explorer-export.test.js");
      }>;

      "tests.graph-integrity": Module<{
        desc: "Tests that the built graph is internally consistent.";
        type: typeof import("tests/e2e/graph-integrity.test.js");
      }>;
    }
  }
}

const VitestExternal = ref as tskb.Externals["vitest"];
const TestsFolder = ref as tskb.Folders["tests"];
const E2eFolder = ref as tskb.Folders["tests.e2e"];
const FixtureFolder = ref as tskb.Folders["tests.e2e.fixture"];
const VitestConfig = ref as tskb.Modules["vitest.config"];
const GlobalSetup = ref as tskb.Modules["tests.global-setup"];
const Helpers = ref as tskb.Modules["tests.helpers"];
const InitTest = ref as tskb.Modules["tests.init"];
const BuildTest = ref as tskb.Modules["tests.build"];
const CommandsTest = ref as tskb.Modules["tests.commands"];
const DisambiguationTest = ref as tskb.Modules["tests.disambiguation"];
const GraphIntegrityTest = ref as tskb.Modules["tests.graph-integrity"];
const ExplorerExportTest = ref as tskb.Modules["tests.explorer-export"];
const ExplorerServeTest = ref as tskb.Modules["tests.explorer-serve"];
const InitModule = ref as tskb.Modules["cli.commands.init"];

export default (
  <Doc explains="How is the tskb CLI validated end-to-end?">
    <H1>End-to-end tests</H1>
    <P>
      The tests in {E2eFolder} run the built CLI as a separate process, the way a user would, and
      check its output. So build the package before you run them.
    </P>
    <P>
      They run against {FixtureFolder}, a small task-management app with its own tskb docs. It uses
      every registry primitive and every doc priority. When a new feature needs data it does not
      have, add the data there first.
    </P>
    <List>
      <Li>{InitTest} — setting up a new docs folder, also when one is already there.</Li>
      <Li>{BuildTest} — what the build writes.</Li>
      <Li>{CommandsTest} — every query command, as plain text and as JSON.</Li>
      <Li>{DisambiguationTest} — names that match more than one node.</Li>
      <Li>{GraphIntegrityTest} — that every edge points at nodes that exist.</Li>
      <Li>
        {ExplorerServeTest} and {ExplorerExportTest} — the explorer, served and exported.
      </Li>
    </List>
    <Relation from={TestsFolder} to={VitestExternal} label="run by" />

    <Flow
      name="e2e-test-execution"
      desc="Developer runs the tests: the fixture graph is built once, every test file reads it, then it is removed"
    >
      <Step node={VitestConfig} label="finds the test files and starts the shared setup" />
      <Step node={GlobalSetup} label="builds the fixture graph once" />
      <Step
        node={CommandsTest}
        label="runs the CLI against that graph, like the other test files"
      />
      <Step node={Helpers} label="starts the CLI process and returns its output" />
      <Step node={GlobalSetup} label="removes the graph again" />
    </Flow>

    <Flow
      name="init-scaffolding-test"
      desc="The init test sets up tskb in an empty copy of the fixture and checks the files it creates"
    >
      <Step node={InitTest} label="asks for a fresh copy of the fixture" />
      <Step node={Helpers} label="copies the fixture source to a temporary folder" />
      <Step node={InitModule} label="creates the docs folder and its config there" />
      <Step node={InitTest} label="checks the created files, then runs it again" />
    </Flow>
  </Doc>
);
