import { type External, Doc, H1, H2, P, List, Li, Snippet, ref } from "tskb";
import { createLogger } from "packages/tskb/src/log/index.js";

declare global {
  namespace tskb {
    interface Externals {
      debug: External<{
        desc: "Tiny namespaced logging library. Off by default, enabled per-namespace via the DEBUG env var (Node) or localStorage.debug (browser).";
        url: "https://www.npmjs.com/package/debug";
        kind: "package";
      }>;
    }
  }
}

const LogModule = ref as tskb.Modules["log"];
const CreateLogger = ref as tskb.Exports["log.createLogger"];
const Configure = ref as tskb.Exports["log.configure"];
const OutputModule = ref as tskb.Modules["cli.utils.logger"];
const IndexModule = ref as tskb.Modules["cli.index"];
const BuildModule = ref as tskb.Modules["cli.commands.build"];
const DebugExternal = ref as tskb.Externals["debug"];

export default (
  <Doc explains="How does tskb route log output across verbosity levels and streams?">
    <H1>Logging</H1>
    <P>
      {LogModule} is the logger for the CLI and the core. {Configure} sets it up once, in{" "}
      {IndexModule}; after that each area makes its own logger with {CreateLogger}.
    </P>

    <H2>Two kinds of output</H2>
    <List>
      <Li>
        <strong>Always on:</strong> <code>info</code>, <code>warn</code> and <code>error</code>.{" "}
        <code>info</code> is what the user came for, such as the build progress of {BuildModule},
        and goes to stdout. The other two go to stderr.
      </Li>
      <Li>
        <strong>Off by default:</strong> <code>debug</code> and <code>trace</code>. They go through{" "}
        {DebugExternal} to stderr, marked with the area they come from.
      </Li>
    </List>
    <P>One logger in use, and where each line ends up:</P>
    <Snippet
      code={() => {
        const log = createLogger("cli:build");
        log.info("Found 3 documentation files"); // → stdout, always shown
        log.debug("resolved %d paths", 12); // → stderr, only when turned on
        const done = log.infoTime("Building graph"); // the label always, the time when turned on
        done();
      }}
    />

    <H2>Turning on the rest</H2>
    <P>
      <code>--verbose</code> turns on every area. The <code>DEBUG</code> environment variable turns
      on one, for example <code>DEBUG=tskb:cli:build</code>. The explorer has the same two kinds of
      output in the browser console, turned on with <code>?debug=</code> in its URL.
    </P>

    <H2>Keep stdout clean</H2>
    <P>
      A query command may put only its result on stdout, through {OutputModule}, and never calls{" "}
      <code>info</code>. People and assistants pipe that output into other tools, and one stray line
      breaks them.
    </P>
  </Doc>
);
