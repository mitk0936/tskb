import { type Module, Doc, H1, H2, P, List, Li, Relation, ref } from "tskb";

// ─── Registry ─────────────────────────────────────────────────────────────────

declare global {
  namespace tskb {
    interface Modules {
      "omkit.cli.commands.ui": Module<{
        desc: "launchUi: discovers first, then renders the interactive app on the alternate screen, and prints the last run's recap after you quit.";
        type: typeof import("packages/omkit/src/cli/commands/ui.js");
      }>;
      "omkit.cli.ui.searchable-list": Module<{
        desc: "The dock's searchable list: a title, a search field, and a fixed-height window of fuzzy matches under it; ↑↓ move, Enter picks.";
        type: typeof import("packages/omkit/src/cli/ui/views/SearchableList.js");
      }>;
      "omkit.cli.ui.prompt": Module<{
        desc: "A run's pending prompt, answered in the dock: the question over the input field, with the choices listed under it.";
        type: typeof import("packages/omkit/src/cli/ui/views/Prompt.js");
      }>;
      "omkit.cli.ui.input-box": Module<{
        desc: "The dock's parts: the one-row bordered input field, the title line above it, and the key line below.";
        type: typeof import("packages/omkit/src/cli/ui/views/InputBox.js");
      }>;
      "omkit.cli.ui.high-water": Module<{
        desc: "useHighWater: the tallest a box has been, as its minHeight, so a panel grows but never shrinks.";
        type: typeof import("packages/omkit/src/cli/ui/highWater.js");
      }>;
    }
  }
}

// ─── Refs ─────────────────────────────────────────────────────────────────────

const AppModule = ref as tskb.Modules["omkit.cli.ui.app"];
const LaunchModule = ref as tskb.Modules["omkit.cli.commands.ui"];
const ScrollbackModule = ref as tskb.Modules["omkit.cli.ui.scrollback"];
const ShellLinesModule = ref as tskb.Modules["omkit.cli.ui.shell-lines"];
const RunViewModule = ref as tskb.Modules["omkit.cli.ui.run-view"];
const RunResultModule = ref as tskb.Modules["omkit.cli.ui.run-result"];
const OmListModule = ref as tskb.Modules["omkit.cli.ui.om-list"];
const SearchableListModule = ref as tskb.Modules["omkit.cli.ui.searchable-list"];
const PromptModule = ref as tskb.Modules["omkit.cli.ui.prompt"];
const InputBoxModule = ref as tskb.Modules["omkit.cli.ui.input-box"];
const HighWaterModule = ref as tskb.Modules["omkit.cli.ui.high-water"];
const RunModelModule = ref as tskb.Modules["omkit.output.run-model"];

// ─── Documentation ────────────────────────────────────────────────────────────

export default (
  <Doc
    explains="How is the interactive app's screen laid out, and why does nothing on it move?"
    priority="supplementary"
  >
    <H1>The full-screen layout</H1>
    <P>
      {LaunchModule} renders {AppModule} on the terminal's alternate screen, so the app takes the
      whole terminal and gives the shell back as it was when you quit. It then prints the last run's
      recap, so the paths to its logs and report are still there after the app is gone.
    </P>
    <P>From top to bottom, the screen has four parts:</P>
    <List>
      <Li>
        A status bar: the om count, a rediscovery in flight, and how far back you have scrolled.
      </Li>
      <Li>
        {ScrollbackModule}, which fills whatever height is left. It is the session's record: each
        run's header, nodes that finished and how long they took, failures, errors, failed asserts,
        and the verdict with the paths to <code>main.log</code> and the report. {ShellLinesModule}{" "}
        decides which log entries go here. The newest line sits at the bottom, and PgUp/PgDn read
        back.
      </Li>
      <Li>
        The panel: {RunViewModule} while a run is live, {RunResultModule} once it ends, and
        otherwise the highlighted om's details from {OmListModule}.
      </Li>
      <Li>
        The dock, at the foot, built from {InputBoxModule}: one input field with a title line above
        it and the key line below. Between runs it is the picker's search, with a list of oms under
        it ({SearchableListModule}). While a run asks something, it is the question and the answer (
        {PromptModule}), with the choices listed under the field.
      </Li>
    </List>

    <H2>Why nothing jumps</H2>
    <P>
      Every part keeps its height while you use it. The list under the field has a fixed number of
      rows, and blank rows fill in when fewer oms or choices match. The field shows where the
      highlight is (<code>3/12</code>), so no "N more" rows come and go. The run panel and the om
      details use {HighWaterModule}: they keep the tallest they have been, so a node finishing or a
      shorter om getting the highlight doesn't move what is above them. The scrollback cuts long
      lines instead of wrapping them, so each line is one row and the view is a simple slice of the
      last lines.
    </P>

    <H2>Why it stays fast</H2>
    <P>
      A redraw costs time in proportion to what it draws. On the alternate screen every frame is the
      whole screen, but the screen is a fixed size: the scrollback draws only the lines that fit,
      however long the session has been running. Output, events, and launches are left out of the
      scrollback, but they are all in the run's logs and report. The session keeps its last few
      thousand lines.
    </P>
    <P>The scrollback and the run panel both read from one {RunModelModule} per run.</P>

    <Relation from={ShellLinesModule} to={ScrollbackModule} label="picks the lines for" />
    <Relation from={ShellLinesModule} to={RunModelModule} label="reads node status from" />
    <Relation from={RunViewModule} to={RunModelModule} label="draws running nodes from" />
    <Relation from={OmListModule} to={SearchableListModule} label="searches its oms with" />
    <Relation from={PromptModule} to={SearchableListModule} label="lists a prompt's choices with" />
    <Relation from={SearchableListModule} to={InputBoxModule} label="draws its field with" />
    <Relation from={RunViewModule} to={HighWaterModule} label="holds its height with" />
    <Relation from={AppModule} to={PromptModule} label="answers a run's prompts in" />
  </Doc>
);
