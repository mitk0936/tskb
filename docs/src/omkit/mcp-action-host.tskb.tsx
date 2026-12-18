import { Doc, H1, P, Flow, Step, Relation, ref } from "tskb";

// ─── Refs ─────────────────────────────────────────────────────────────────────

const ActionExport = ref as tskb.Exports["omkit.action"];
const ActionHostModule = ref as tskb.Modules["omkit.mcp.action-host"];
const ActionIdentityModule = ref as tskb.Modules["omkit.mcp.action-identity"];
const ToolsModule = ref as tskb.Modules["omkit.mcp.tools"];
const ValidateModule = ref as tskb.Modules["omkit.mcp.validate"];
const VerdictModule = ref as tskb.Modules["omkit.mcp.verdict"];
// ─── Documentation ────────────────────────────────────────────────────────────

export default (
  <Doc explains="How does a single action run as an MCP tool?">
    <H1>Actions need a host</H1>
    <P>
      An {ActionExport} cannot run on its own — it requires an active run to attach to. So an
      action-backed tool forks {ActionHostModule}, a real om that omkit ships, which imports the
      action's module and launches it. Nothing about the run's identity is forged: the host file
      genuinely is where that run is defined, and the action's own identity rides in the run's{" "}
      <em>name</em>, so two same-named actions in different files still get separate folders.
    </P>
    <P>
      Before launching, the host resolves the JSON it was sent through the action's own schema — the
      action's <code>parseArgs</code>, run by the copy of omkit that built the schema — so defaults
      are filled and every field validated. That is the same zod object <code>list_oms</code>{" "}
      projects to advertise the arguments, so the default a caller was shown is the value the body
      receives; {ValidateModule}'s pre-fork look is only shallow. Unlike an om, a hosted action
      never prompts for what is missing.
    </P>
    <P>
      {ActionIdentityModule} owns that naming rule, and both sides of the fork use it — the host to
      name its run, the server to answer where the run will land before the child has created
      anything. One function, so the prediction and the reality cannot drift apart.
    </P>
    <P>
      One sharp edge is documented rather than prevented: an action that publishes a capability for
      downstream steps hands it to nobody when run alone, so such actions make poor tools.
    </P>

    <Flow
      name="omkit-mcp-action"
      desc="An assistant calls a tool backed by an action: a small om runs it and returns its result"
    >
      <Step node={ToolsModule} label="receives the call for an action" />
      <Step node={ActionIdentityModule} label="names the run after the action" />
      <Step node={ActionHostModule} label="checks the arguments and launches the action" />
      <Step node={VerdictModule} label="returns the action's own result" />
    </Flow>
    <Relation from={ToolsModule} to={ActionHostModule} label="runs actions inside" />
  </Doc>
);
