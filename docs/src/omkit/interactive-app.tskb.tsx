import {
  type Module,
  type Export,
  Doc,
  H1,
  H2,
  P,
  List,
  Li,
  Flow,
  Step,
  Relation,
  ref,
} from "tskb";

// ─── Registry ─────────────────────────────────────────────────────────────────

declare global {
  namespace tskb {
    interface Modules {
      "omkit.cli.ui.om-list": Module<{
        desc: "The picker: a searchable list of discovered oms, with details of the highlighted one.";
        type: typeof import("packages/omkit/src/cli/ui/views/OmList.js");
      }>;
      "omkit.cli.ui.run-view": Module<{
        desc: "The panel that shows a live run.";
        type: typeof import("packages/omkit/src/cli/ui/views/RunView.js");
      }>;
      "omkit.cli.ui.run-result": Module<{
        desc: "The panel that shows how a run ended.";
        type: typeof import("packages/omkit/src/cli/ui/views/RunResult.js");
      }>;
      "omkit.cli.ui.fuzzy": Module<{
        desc: "Fuzzy matching for the searchable lists, best match first.";
        type: typeof import("packages/omkit/src/cli/ui/fuzzy.js");
      }>;
      "omkit.cli.ui.scrollback": Module<{
        desc: "The session's record of outcomes, which you can scroll back through.";
        type: typeof import("packages/omkit/src/cli/ui/views/Scrollback.js");
      }>;
      "omkit.cli.ui.shell-lines": Module<{
        desc: "Decides which log entries become scrollback lines, and cuts the verdict recap down to what you need next.";
        type: typeof import("packages/omkit/src/cli/ui/views/shellLines.js");
      }>;
      "omkit.cli.ui.open-file": Module<{
        desc: "Opens a file with the system's default app, such as the run report in a browser.";
        type: typeof import("packages/omkit/src/cli/ui/openFile.js");
      }>;
      "omkit.client.order": Module<{
        desc: "The order a project's oms are listed in, shared by the picker and the generated skill: nearest the root first, then by name.";
        type: typeof import("packages/omkit/src/client/order.js");
      }>;
    }

    interface Exports {
      "omkit.byNesting": Export<{
        desc: "Comparator over named, located entries: fewer directories below the root first, then alphabetical, then by file; anything outside the root last.";
        type: typeof import("packages/omkit/src/client/order.js").byNesting;
      }>;
    }
  }
}

// ─── Refs ─────────────────────────────────────────────────────────────────────

const AppModule = ref as tskb.Modules["omkit.cli.ui.app"];
const OmListModule = ref as tskb.Modules["omkit.cli.ui.om-list"];
const RunResultModule = ref as tskb.Modules["omkit.cli.ui.run-result"];
const FuzzyModule = ref as tskb.Modules["omkit.cli.ui.fuzzy"];
const OpenFileModule = ref as tskb.Modules["omkit.cli.ui.open-file"];
const RunModelModule = ref as tskb.Modules["omkit.output.run-model"];
const ByNesting = ref as tskb.Exports["omkit.byNesting"];
const OutlineModule = ref as tskb.Modules["omkit.client.outline"];
const SkillModelModule = ref as tskb.Modules["omkit.skill.model"];
const LsCommand = ref as tskb.Modules["omkit.cli.commands.ls"];
const ClientExport = ref as tskb.Exports["omkit.OmkitClient"];
const SupervisedRun = ref as tskb.Terms["supervised-run"];
const DiscoveryModule = ref as tskb.Modules["omkit.client.discovery"];
const DetailsOf = ref as tskb.Exports["omkit.detailsOf"];

// ─── Documentation ────────────────────────────────────────────────────────────

export default (
  <Doc explains="How does the interactive app work?" priority="supplementary">
    <H1>The interactive app</H1>
    <P>
      {AppModule} is a shell that stays open across runs. You pick an om, watch it run, read how it
      ended, and go back to the picker. It runs one {SupervisedRun} at a time, through one{" "}
      {ClientExport}.
    </P>

    <H2>The result panel</H2>
    <P>
      When a run ends, whether on its own or because you stopped it, the picker's search comes back
      in the dock at once, with the om that just ran highlighted, so Enter runs it again. Above the
      dock, {RunResultModule} takes the place of the om details until the first key the picker acts
      on, or Ctrl+N, so the end of the run isn't hidden. The panel shows the outcome, the timing,
      the node tally, and the run's last log lines. A failed run also shows its first error, because
      later output is usually teardown. {RunModelModule} keeps these lines.
    </P>

    <H2>The picker</H2>
    <P>
      {OmListModule} sorts oms with {ByNesting}: oms near the project root first, then by name.{" "}
      {LsCommand} and {SkillModelModule} use the same order. Above the search it shows the
      highlighted om: its description, where it is defined, and its steps. {OutlineModule} reads all
      of this from the source without running it. The search is fuzzy: {FuzzyModule} matches letters
      in order, keeps them close together so a short search can't match across a whole summary, and
      puts the best match first.
    </P>

    <Flow
      name="omkit-picker-list"
      desc="The interactive app builds its om list from the project's source, without running any om"
    >
      <Step node={AppModule} label="asks the client to discover the project" />
      <Step node={ClientExport} label="scans the files of the project" />
      <Step node={DiscoveryModule} label="finds every om" />
      <Step node={OutlineModule} label="reads each om's summary and steps from the source" />
      <Step node={DetailsOf} label="reads what else each om says about itself" />
      <Step node={ByNesting} label="orders the oms, root first" />
      <Step node={OmListModule} label="shows the list and the highlighted om's details" />
    </Flow>

    <H2>Old runs</H2>
    <P>
      Every run leaves a folder in <code>logs/</code>, and they pile up. Before the picker, the app
      counts the runs older than a week, without deleting anything. If there are any, it first asks
      in the dock whether to prune them, prune them but keep each om's newest run, or leave them. A
      prune says what it removed in the scrollback; then the picker comes up.
    </P>

    <H2>Rerun</H2>
    <P>
      Each run is a new child process that loads the om from source, so a rerun always runs the
      current code. No build is needed. Only the om list can go out of date, so the app runs
      discovery again in the background after each run. If that scan fails, it keeps the old list.
      It will not rerun an om the new scan no longer finds.
    </P>

    <H2>Keys</H2>
    <List>
      <Li>Type, ↑↓ and Enter: search, pick and run an om, or answer a run's prompt.</Li>
      <Li>Esc: stop the run and show its result. In the dock, clear what you typed.</Li>
      <Li>Ctrl+C: stop the run and quit. Between runs, quit at once.</Li>
      <Li>PgUp/PgDn: scroll the session's scrollback.</Li>
      <Li>Ctrl+N: drop the result panel for the highlighted om's details.</Li>
      <Li>Ctrl+R: run the last om again.</Li>
      <Li>Ctrl+O: open the last run's report, through {OpenFileModule}.</Li>
    </List>

    <Relation from={OmListModule} to={OutlineModule} label="details the highlighted om from" />
  </Doc>
);
