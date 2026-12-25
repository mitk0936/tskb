import { type Export, Doc, H1, H2, P, Snippet, Relation, ref } from "tskb";
import { existsSync } from "node:fs";
import { om } from "packages/omkit/src/index.js";
import { command, healthcheck, pollUntil } from "packages/omkit/src/actions/index.js";

// ─── Registry ─────────────────────────────────────────────────────────────────

declare global {
  namespace tskb {
    interface Exports {
      "omkit.command": Export<{
        desc: "Battery: run a shell command as an action, streaming its output into the run.";
        type: typeof import("packages/omkit/src/actions/index.js").command;
      }>;
      "omkit.watch": Export<{
        desc: "Battery: react to file changes as an action.";
        type: typeof import("packages/omkit/src/actions/index.js").watch;
      }>;
      "omkit.watchDir": Export<{
        desc: "Battery: note every file made, changed or deleted in a folder, through the folder being wiped and made again.";
        type: typeof import("packages/omkit/src/actions/index.js").watchDir;
      }>;
      "omkit.healthcheck": Export<{
        desc: "Battery: wait until a service reports healthy before moving on.";
        type: typeof import("packages/omkit/src/actions/index.js").healthcheck;
      }>;
      "omkit.portFree": Export<{
        desc: "Battery: wait until nothing is listening on a TCP port, so a restart can rebind without racing the old process.";
        type: typeof import("packages/omkit/src/actions/index.js").portFree;
      }>;
      "omkit.pollUntil": Export<{
        desc: "Battery: poll a predicate until it yields a value, resolving with that value.";
        type: typeof import("packages/omkit/src/actions/index.js").pollUntil;
      }>;
      "omkit.tailLog": Export<{
        desc: "Battery: follow a log file another process writes and fold its lines into the run log.";
        type: typeof import("packages/omkit/src/actions/index.js").tailLog;
      }>;
      "omkit.prompt": Export<{
        desc: "Battery: ask the user a question mid-run (answered in-terminal, or over the channel when supervised).";
        type: typeof import("packages/omkit/src/actions/index.js").prompt;
      }>;
      // omkit.chromePage is declared in capability-handoff.tskb.tsx — referenced here, not redeclared.
    }
  }
}

// ─── Refs ─────────────────────────────────────────────────────────────────────

const ActionsFolder = ref as tskb.Folders["omkit.actions"];
const ActionsIndex = ref as tskb.Modules["omkit.actions.index"];
const ActionExport = ref as tskb.Exports["omkit.action"];
const CapabilityTerm = ref as tskb.Terms["capability"];

const Command = ref as tskb.Exports["omkit.command"];
const Watch = ref as tskb.Exports["omkit.watch"];
const WatchDir = ref as tskb.Exports["omkit.watchDir"];
const Healthcheck = ref as tskb.Exports["omkit.healthcheck"];
const PortFree = ref as tskb.Exports["omkit.portFree"];
const PollUntil = ref as tskb.Exports["omkit.pollUntil"];
const TailLog = ref as tskb.Exports["omkit.tailLog"];
const Prompt = ref as tskb.Exports["omkit.prompt"];
const ChromePage = ref as tskb.Exports["omkit.chromePage"];

const PlaywrightExternal = ref as tskb.Externals["playwright-core"];
const ZxExternal = ref as tskb.Externals["zx"];

// ─── Documentation ────────────────────────────────────────────────────────────

export default (
  <Doc explains="What are batteries (the actions in omkit/actions)?" priority="supplementary">
    <H1>Batteries</H1>
    <P>
      Batteries are ready-made {ActionExport}s that ship with omkit for the workflow steps almost
      every run needs, so you wire them together instead of writing them from scratch.{" "}
      {ActionsIndex} re-exports them from {ActionsFolder}: {Command} runs a shell command, {Watch}{" "}
      reacts to file changes, {Healthcheck} waits until a service is up, {Prompt} asks the user a
      question, and {ChromePage} drives a browser. They are ordinary actions — same
      launch-and-observe shape, same {CapabilityTerm} handoff — just written once and shared.
    </P>
    <P>
      Gates come in pairs, because a dev stack has to both start and stop. {Healthcheck} waits for a
      service to answer; {PortFree} waits for one to let go of its TCP port — the check a restart
      needs before it rebinds, since a killed process can hold its socket well after the run has
      moved on. It probes by connecting: only a refused connection proves nobody is listening, so a
      filtered or unreachable port reads as still busy rather than falsely free.
    </P>
    <P>
      For a condition no dedicated gate covers, {PollUntil} is the general form: it calls a
      predicate until it returns something other than false, null or undefined, and resolves with
      that value, so the same call can wait for a thing and hand it over. Its node is named after
      the description it is given, the way {Command} is named after its command line.
    </P>
    <P>
      {TailLog} cannot trust file-watch events alone. On Windows, when the writing process keeps the
      log file open (as servers and loggers do), the operating system often sends one change event
      and then nothing until the file is closed, so a watcher-only tail goes silent while the file
      keeps growing. {TailLog} therefore also checks the file size on a timer (its{" "}
      <code>pollMs</code> option). Do not remove that fallback to save work: the regression tests
      with a separate writer process fail without it.
    </P>
    <P>
      {TailLog} and {Watch} watch the file's folder, so they can start before the program that
      writes the file has ever run. When the folder is missing too, they wait for it and log{" "}
      <code>waiting for folder …</code>, so a mistyped path shows up in the log instead of as
      silence. They do not create it: a folder that belongs to another program is that program's to
      make, and creating it would hide the typo.
    </P>
    <P>
      They wait in the same way when the folder is deleted or renamed while they follow the file,
      and then watch the new one. {WatchDir} does so too, also when the folders above it go. A
      watcher does not do that by itself: it stays on the folder that is gone. On Windows it then
      repeats one event without end, or fails on older Node versions, so close it at the first sign
      of that.
    </P>
    <P>
      {TailLog} also has to notice that the file is another one, or it would go on reading at its
      old position and lose the start of the new file; {WatchDir} has to notice the same of its
      folder. Size does not tell, as a new file can be longer than the old one. The file's id does,
      but not alone: Linux often gives the id of a deleted file to the next one. So once an event
      says that something was made, deleted or renamed there, the creation time has to match as
      well. The creation time alone will not do either: Windows gives a new file the one of the old.
    </P>

    <P>
      A battery tags its own run with what tells one call from another, because its name alone does
      not: two {Healthcheck} boxes in the report would otherwise both read "Healthcheck".{" "}
      {Healthcheck} and {ChromePage} tag the address, {PortFree} the port, {Watch} and {TailLog} the
      path, {Command} the folder it runs in. It tags from inside its body, which starts a microtask
      after the call, so the author's own <code>.tag(…)</code> stays first. Text that already names
      the node ({Command}'s command line, {PollUntil}'s description, {Prompt}'s question) is not
      repeated as a tag. A new battery should do the same.
    </P>

    <H2>In code</H2>
    <P>A typical dev om: start a server, wait for it, then wait for a file it builds.</P>
    <Snippet
      code={() => {
        om("dev").run(async () => {
          // Start the dev server. It keeps running after the body returns.
          command("npm run dev");

          // Wait until the server answers on its port.
          await healthcheck({ port: 5173 }).result;

          // Wait for a value and get it back: the predicate returns false until the file exists.
          const entry = await pollUntil(
            "build output",
            () => existsSync("dist/index.html") && "dist/index.html"
          ).result;
          console.log(`built ${entry}`);
        });
      }}
    />

    <P>
      {Command} and {PollUntil} build a new action on every call. That puts a rule on them, and on
      any battery built the same way: see the doc on batteries built per call.
    </P>

    <Relation from={Command} to={ZxExternal} label="runs shell commands through" />
    <Relation from={ChromePage} to={PlaywrightExternal} label="drives a browser through" />
  </Doc>
);
