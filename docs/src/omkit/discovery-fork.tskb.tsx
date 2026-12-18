import { Doc, H1, P, Flow, Step, Relation, ref } from "tskb";

// ─── Refs ─────────────────────────────────────────────────────────────────────

const ActionExport = ref as tskb.Exports["omkit.action"];
const DiscoverChildModule = ref as tskb.Modules["omkit.client.discover-child"];
const DiscoverRegistrations = ref as tskb.Exports["omkit.discoverRegistrations"];
const DiscoveryForkTerm = ref as tskb.Terms["discovery-fork"];
const DiscoveryModeModule = ref as tskb.Modules["omkit.core.discovery-mode"];
const DiscoveryModule = ref as tskb.Modules["omkit.client.discovery"];
const OmExport = ref as tskb.Exports["omkit.om"];
const RegistrationSetExport = ref as tskb.Exports["omkit.RegistrationSet"];
// ─── Documentation ────────────────────────────────────────────────────────────

export default (
  <Doc explains="Why does reading what an om declares need a child process?">
    <H1>The discovery fork</H1>
    <P>
      {DiscoveryModule} scans a project statically and never imports anything, which is what keeps
      the terminal's listing instant. But a summary and an argument schema only exist once a module
      has been evaluated, and evaluating an om file <em>runs</em> it — {OmExport} launches at module
      load, by design. So reading that metadata takes a {DiscoveryForkTerm}: {DiscoverRegistrations}{" "}
      imports the candidate files in a throwaway child where {DiscoveryModeModule} has turned{" "}
      <code>.run</code> into a registration, and the child exits before anything it started can
      matter. The result is a {RegistrationSetExport}.
    </P>
    <P>
      Two properties of that fork must hold. The guard sits at the single point both{" "}
      <code>run</code> methods funnel through, ahead of both argument resolution and the run folder,
      so discovering an om with required arguments neither prompts nor litters the log directory.
      And registrations travel over the child's IPC channel rather than a shared variable, because a
      user's file resolves omkit through its own install while the child runs omkit's own module
      graph — two copies, each with its own module state. For the same reason an {ActionExport}{" "}
      converts its own schema and hands the result over, rather than letting {DiscoverChildModule}{" "}
      convert a schema built by a different copy.
    </P>
    <P>
      Failure stays soft throughout: a file that throws on import becomes a warning and every other
      entry still lists, and a schema that cannot be represented degrades that one entry to
      unavailable rather than emptying the list.
    </P>

    <Flow
      name="omkit-discovery-fork"
      desc="A frontend needs the summaries and arguments of a project: a short-lived child reads them without running any om"
    >
      <Step node={DiscoverRegistrations} label="picks the files to read and starts the child" />
      <Step node={DiscoverChildModule} label="imports those files" />
      <Step
        node={DiscoveryModeModule}
        label="turns each launch into a report of what it declares"
      />
      <Step
        node={RegistrationSetExport}
        label="carries the answers back, with a warning per file that failed"
      />
    </Flow>
    <Relation from={DiscoverRegistrations} to={DiscoverChildModule} label="forks" />
    <Relation from={DiscoveryModeModule} to={OmExport} label="reads the declarations of" />
  </Doc>
);
