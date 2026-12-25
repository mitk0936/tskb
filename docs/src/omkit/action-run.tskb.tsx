import { type Module, type Export, Doc, H1, H2, P, Snippet, Flow, Step, Relation, ref } from "tskb";
import { action, om } from "packages/omkit/src/index.js";

// ─── Registry ─────────────────────────────────────────────────────────────────

type ActionRunClass = typeof import("packages/omkit/src/core/ActionRun.js").ActionRun;

declare global {
  namespace tskb {
    interface Modules {
      "omkit.core.action-run": Module<{
        desc: "ActionRun — one node in the ExecutionTree: identity, lifecycle, the run handle, and the error boundary that settles it.";
        type: typeof import("packages/omkit/src/core/ActionRun.js");
      }>;
    }

    interface Exports {
      "omkit.ActionRun": Export<{
        desc: "The concrete node behind a launched action — the class that implements Activity.";
        type: ActionRunClass;
      }>;

      "omkit.ActionRun.commit": Export<{
        desc: "Starts the body of a launched action, just after the launching call.";
        type: InstanceType<ActionRunClass>["commit"];
      }>;

      "omkit.ActionRun.run": Export<{
        desc: "Executes the body inside the error boundary and settles the node. Never rejects.";
        type: InstanceType<ActionRunClass>["run"];
      }>;
    }
  }
}

// ─── Refs ─────────────────────────────────────────────────────────────────────

const ActionRunModule = ref as tskb.Modules["omkit.core.action-run"];
const ActionRunExport = ref as tskb.Exports["omkit.ActionRun"];
const CommitExport = ref as tskb.Exports["omkit.ActionRun.commit"];
const RunExport = ref as tskb.Exports["omkit.ActionRun.run"];

const ActivityExport = ref as tskb.Exports["omkit.Activity"];
const ActionExport = ref as tskb.Exports["omkit.action"];
const ExecutionTreeModule = ref as tskb.Modules["omkit.core.execution-tree"];
const SupervisionTerm = ref as tskb.Terms["structured-supervision"];

// ─── Documentation ────────────────────────────────────────────────────────────

export default (
  <Doc explains="How does an ActionRun run a launched action and settle it?">
    <H1>ActionRun</H1>
    <P>
      {ActionRunExport} in {ActionRunModule} is one node in the ExecutionTree — the concrete{" "}
      {ActivityExport} you get back from launching an action. It owns the node's identity and tags,
      its lifecycle status (running → ok, failed, or cancelled), its timing, and the run handle (
      <code>result</code>, <code>ref</code>, <code>on</code>, <code>once</code>, <code>tag</code>,{" "}
      <code>cancel</code>).
    </P>

    <H2>The body runs a microtask late</H2>
    <P>
      Launching an action does not run its body right away. {CommitExport} runs the armed body one
      microtask after the launching call, and {RunExport} executes it inside the error boundary.
      That one-microtask gap is deliberate: it is the window in which pre-body config like{" "}
      <code>withCache</code> can still wrap the body. Chain <code>withCache</code> after the body
      has started and it throws — the window has closed.
    </P>

    <H2>The error boundary</H2>
    <P>
      {RunExport} wraps the body in a try/catch: a normal return settles the node ok, a throw
      settles it failed — the internal method itself never rejects. The failure is then delivered to
      callers through <code>result</code>, <code>ref</code>, and <code>once</code>, which{" "}
      <strong>reject</strong> with the error. Settling also classifies the ending: if the node's
      signal was already aborted (a teardown in progress), it settles <em>cancelled</em> with a{" "}
      <code>CancelledError</code> rather than failed, so an intentional stop is never recorded as a
      fault.
    </P>

    <H2>Did anyone watch it fail?</H2>
    <P>
      This node is where {SupervisionTerm} is enforced. When it fails, it flips no global switch;
      instead, one microtask later, it asks whether anyone was watching. Reading <code>result</code>{" "}
      or <code>ref</code>, awaiting <code>once</code>, or adding an <code>on("error")</code>{" "}
      listener each mark the node observed. If nothing did — and the failure was this node's own,
      not an ancestor tearing its subtree down — the node reports the fault upward and the whole run
      tears down.
    </P>
    <P>
      The one-microtask delay before that check is what makes it usable: a same-tick{" "}
      <code>await task().result</code> or a <code>.result.catch(…)</code> marks the node observed
      before the check runs, so ordinary code never trips the guard. One wrinkle the overview
      glosses: reading <code>ref</code> counts as watching only if the handle never attached — once
      an action has published its capability, a later failure is a separate event.
    </P>

    <H2>Who started it?</H2>
    <P>
      A launched action belongs to the node whose code launched it, read from the async context. An{" "}
      <code>on</code> handler runs as the node that subscribed, not the one that emitted, so a
      recovery started from <code>on("error")</code> is not cancelled along with the node that
      failed. When the context names no node, or one that already finished ok, the launch still goes
      ahead, and {ExecutionTreeModule} records a warning: the action's place in the tree may
      mislead, often because of a missing <code>await</code>. Two late starts are on purpose and get
      no warning: from the om after its body returned, and from the node's own <code>on</code>{" "}
      handler.
    </P>

    <H2>In code</H2>
    <P>The same failing action, watched and not watched:</P>
    <Snippet
      code={() => {
        const lint = action("lint").run(async () => {
          throw new Error("lint failed");
        });

        om("check").run(async () => {
          // Watched: .result is read, so the failure is handled here and the run goes on.
          await lint().result.catch(() => console.log("lint failed, going on"));

          // Not watched: nothing reads the result, so this failure tears the whole run down.
          lint();
        });
      }}
    />

    <Flow
      name="omkit-action-settle"
      desc="A launched action runs its body, settles, and a failure nobody watched tears the run down"
    >
      <Step node={ActionExport} label="a call launches the action and returns its handle" />
      <Step node={CommitExport} label="runs the body one microtask later" />
      <Step node={RunExport} label="runs the body inside the error boundary" />
      <Step
        node={ActionRunExport}
        label="settles ok, failed, or cancelled; checks if anyone watched"
      />
      <Step node={ExecutionTreeModule} label="tears the run down if a failure went unwatched" />
    </Flow>

    <Relation
      from={ActionRunExport}
      to={ExecutionTreeModule}
      label="reports unobserved failures to"
    />
  </Doc>
);
