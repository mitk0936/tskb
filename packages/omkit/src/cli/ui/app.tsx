import fs from "node:fs";
import path from "node:path";
import { useEffect, useRef, useState, type ReactElement } from "react";
import { Box, Text, useApp, useInput, useStdout } from "ink";
import { RunModel, type RunLine, type RunNode, type RunSummary } from "../../output/RunModel.ts";
import { OmList } from "./views/OmList.tsx";
import { RunView, formatDuration, nodeLabel, type RunPhase } from "./views/RunView.tsx";
import { PromptView } from "./views/Prompt.tsx";
import { DockHint, DockTitle, InputBox } from "./views/InputBox.tsx";
import { RunResult, type FinishedRun, type ResultLine } from "./views/RunResult.tsx";
import { recapLines, shellLine } from "./views/shellLines.ts";
import { Scrollback, appendLines, type ScrollLine } from "./views/Scrollback.tsx";
import { Spinner } from "./Spinner.tsx";
import { redrawLoop } from "./redrawLoop.ts";
import { openFile } from "./openFile.ts";
import type { OmkitClient, RunSession, PromptRequest, Verdict } from "../../client/types.ts";
import type { DiscoveredOm } from "../../client/registry.ts";
import { describePrune, formatBytes, pruneRuns, WEEK_MS } from "../../output/folder/prune.ts";

/** Old runs found in `logs/` at startup, which the app offers to prune before the picker. */
export interface StaleRuns {
  /** The project root whose `logs/` they are in. */
  readonly root: string;
  readonly runs: number;
  readonly bytes: number;
}

/** The question the app opens with when {@link StaleRuns} were found. */
function pruneOffer(stale: StaleRuns): PromptRequest {
  const runs = `${stale.runs} run${stale.runs === 1 ? "" : "s"}`;
  return {
    id: "prune-offer",
    spec: {
      kind: "choice",
      message: `${runs} in logs/ ${stale.runs === 1 ? "is" : "are"} older than a week (${formatBytes(stale.bytes)}). Prune them?`,
      default: "old",
      choices: [
        { label: "Prune them", value: "old" },
        { label: "Prune them, but keep each om's latest run", value: "keep" },
        { label: "Not now", value: "no" },
      ],
    },
  };
}

/**
 * How often the run screen redraws while the log streams in.
 *
 * An Ink frame costs ~25ms at minimum and grows with what it draws, so redrawing per log entry
 * caps the app at roughly 40 entries/second — far under what a build, a test suite, or a dev
 * server emits. The app then falls permanently behind: the verdict is the *last* message on the
 * channel, so it only arrives once every backlogged entry has been drawn, and the run looks hung
 * long after the child has finished. Folding into the model is cheap; drawing is not, so the two
 * run at different rates — and the gap is kept *after* each frame (see {@link redrawLoop}),
 * since a frame slower than this would otherwise leave no time between frames for the log at all.
 */
const REDRAW_MS = 80;

/** The run on screen. One at a time: the shell is a foreground runner, not a process manager. */
interface Current {
  readonly om: DiscoveredOm;
  readonly session: RunSession;
  readonly model: RunModel;
  readonly startedAt: number;
}

/** The last run that settled — what `ctrl+r` reruns and `ctrl+o` opens. */
interface Last {
  readonly om: DiscoveredOm;
  readonly verdict: Verdict;
}

const sameOm = (a: DiscoveredOm, b: DiscoveredOm): boolean =>
  a.file === b.file && a.name === b.name;

const clock = (at: number): string => new Date(at).toTimeString().slice(0, 8);

/** Screen height when the terminal doesn't say (a test's fake stdout, a pipe). */
const FALLBACK_ROWS = 40;

/** The terminal's size, kept current as it is resized. */
function useScreen(): { rows: number; columns: number } {
  const { stdout } = useStdout();
  const read = (): { rows: number; columns: number } => ({
    rows: stdout.rows || FALLBACK_ROWS,
    columns: stdout.columns || 100,
  });
  const [size, setSize] = useState(read);
  useEffect(() => {
    const onResize = (): void => setSize(read());
    stdout.on("resize", onResize);
    return () => {
      stdout.off("resize", onResize);
    };
  }, [stdout]);
  return size;
}

/** The key line between runs: on the result of the last one, or in the picker. */
function idleHint(last: Last | undefined, onResult: boolean): string {
  return [
    onResult ? "ctrl+n new run" : "↑↓ move · enter run",
    last ? "ctrl+r rerun · ctrl+o report" : "",
    "pgup/pgdn scroll · ctrl+c quit",
  ]
    .filter(Boolean)
    .join(" · ");
}

const resultLine = ({ node, text }: RunLine): ResultLine => ({
  from: node.path.includes("/") ? nodeLabel(node) : "om",
  text,
});

/** What the result panel says about a finished run. */
function finishedRun(cur: Current, v: Verdict, took: string, stopped: boolean): FinishedRun {
  const error = v.ok ? undefined : cur.model.firstError();
  return {
    name: cur.om.name,
    outcome: !v.ok ? "failed" : stopped ? "stopped" : "ok",
    took,
    finishedAt: clock(Date.now()),
    summary: cur.model.summary(),
    ...(error && { error: resultLine(error) }),
    // the error has its own row
    recent: cur.model
      .recent()
      .filter((l) => l.text !== error?.text)
      .map(resultLine),
  };
}

/**
 * The interactive shell: pick an om, watch it run, read how it ended, and go back to the picker
 * for the next — the process stays up until you quit. Every run is a fresh supervised child, so a rerun
 * always executes the current code of the om and its actions; only the picker's list comes from
 * discovery, which is redone in the background each time a run ends.
 *
 * The app takes the whole terminal (it renders on the alternate screen), laid out top to bottom
 * in parts that each keep their height, so nothing shifts as a run streams or a search narrows:
 *
 * - a status bar: the om count, discovery, and whether the view is scrolled back;
 * - the scrollback ({@link Scrollback}), filling what is left: each run's header, its
 *   milestones, and its verdict with the recap block a bare run prints, newest at the bottom,
 *   PgUp/PgDn to read back;
 * - the panel: the run box ({@link RunView}) while a run is live, the result
 *   ({@link RunResult}) once it ends — until `ctrl+n` — or the highlighted om;
 * - the dock, at the foot: an input field — the picker's search over its list of oms between
 *   runs, a prompt's question and answer while a run asks one, idle on a result — and the key
 *   line. The picker's list stays away while a result is up, so `ctrl+n` is what brings it back.
 *
 * Stopping is always a graceful teardown — the child reaps its process tree and reports a verdict
 * — and nothing here exits or moves on before that verdict. `esc` stops and shows the result;
 * `ctrl+c` stops and then quits, and quits straight away between runs.
 */
export function App({
  client,
  onExit,
  oms: initialOms,
  warnings: initialWarnings = [],
  stale,
}: {
  client: OmkitClient;
  /** Called with the last run's verdict (if any) just before Ink unmounts. */
  onExit?: (verdict: Verdict | undefined) => void;
  /** Oms discovered by the caller (pre-flight). When given, the app skips its own first scan. */
  oms?: DiscoveredOm[];
  /** Warnings the caller already printed for that scan, so a rediscovery repeats only new ones. */
  warnings?: readonly string[];
  /** Runs over a week old in `logs/`: the app asks whether to prune them before the picker. */
  stale?: StaleRuns;
}): ReactElement {
  const { exit } = useApp();
  const [oms, setOms] = useState<DiscoveredOm[]>(initialOms ?? []);
  const [discovering, setDiscovering] = useState(false);
  const [lines, setLines] = useState<readonly ScrollLine[]>([]);
  const [scroll, setScroll] = useState(0);
  const [pickerKey, setPickerKey] = useState(0);
  const { rows, columns } = useScreen();
  const [current, setCurrent] = useState<Current | undefined>();
  const [phase, setPhase] = useState<RunPhase>("running");
  const [upAt, setUpAt] = useState<number | undefined>();
  const [nodes, setNodes] = useState<readonly RunNode[]>([]);
  const [summary, setSummary] = useState<RunSummary | undefined>();
  const [prompt, setPrompt] = useState<PromptRequest | undefined>();
  const [last, setLast] = useState<Last | undefined>();
  const [result, setResult] = useState<FinishedRun | undefined>();
  const [quitting, setQuitting] = useState(false);
  const [offer, setOffer] = useState<PromptRequest | undefined>(() =>
    stale ? pruneOffer(stale) : undefined
  );

  // Refs so key handlers and session callbacks see live values, not a stale render closure.
  const currentRef = useRef<Current | undefined>(undefined);
  const phaseRef = useRef<RunPhase>("running");
  const quitRef = useRef(false);
  const lastRef = useRef<Last | undefined>(undefined);
  const omsRef = useRef<DiscoveredOm[]>(initialOms ?? []);
  const warningsRef = useRef(initialWarnings.join("\n"));
  const mounted = useRef(true);
  /** Runs started this session — tags each scrollback line with the run it came from. */
  const runCount = useRef(0);
  const redrawTimer = useRef<ReturnType<typeof redrawLoop> | undefined>(undefined);

  const say = (more: readonly ScrollLine[]): void => {
    if (more.length === 0) return;
    setLines((l) => appendLines(l, more));
    // reading back: keep the same lines in view as new ones arrive below
    setScroll((o) => (o > 0 ? o + more.length : 0));
  };

  const enterPhase = (p: RunPhase): void => {
    phaseRef.current = p;
    setPhase(p);
  };

  const stopRedraw = (): void => {
    redrawTimer.current?.stop();
    redrawTimer.current = undefined;
  };

  // The redraw timer holds the event loop open, so it must not outlive the app — an unmount
  // for any reason other than the run settling would otherwise keep the CLI from exiting.
  useEffect(
    () => () => {
      mounted.current = false;
      stopRedraw();
    },
    []
  );

  /**
   * Scan for oms again — after every run, since the om files may have changed while it ran. The
   * old list stays usable meanwhile, and stays put if the scan fails: a broken edit is reported,
   * not a reason to empty the picker.
   */
  const rediscover = (): void => {
    setDiscovering(true);
    void client
      .discover()
      .then((registry) => {
        if (!mounted.current) return;
        omsRef.current = registry.oms;
        setOms(registry.oms);
        const key = registry.warnings.join("\n");
        if (key !== warningsRef.current) {
          warningsRef.current = key;
          say(registry.warnings.map((w) => ({ text: `⚠ ${w}`, color: "yellow" })));
        }
      })
      .catch((err: unknown) => {
        if (!mounted.current) return;
        const message = err instanceof Error ? err.message : String(err);
        say([{ text: `✗ discovery failed — keeping the previous list: ${message}`, color: "red" }]);
      })
      .finally(() => {
        if (mounted.current) setDiscovering(false);
      });
  };

  useEffect(() => {
    if (!initialOms) rediscover();
    // first scan only; later ones follow runs
  }, []);

  const quit = (): void => {
    onExit?.(lastRef.current?.verdict);
    exit();
  };

  /**
   * The run settled: its verdict and recap go to the scrollback, and it holds on the result
   * panel, so the end of a run can't be missed behind a redrawn picker.
   */
  const finish = (cur: Current, v: Verdict): void => {
    const stopped = phaseRef.current === "stopping";
    const took = formatDuration(Date.now() - cur.startedAt);
    const [icon, word, color] = !v.ok
      ? ["✗", "failed", "red"]
      : stopped
        ? ["⊘", "stopped", "yellow"]
        : ["✓", "ok", "green"];
    say([
      { text: `${icon} ${cur.om.name} · ${word} · ${took}`, color, bold: true },
      ...recapLines(v.summary),
      { text: " " }, // a blank line before the next run's rule; Ink drops an empty one
    ]);
    const done: Last = { om: cur.om, verdict: v };
    lastRef.current = done;
    setLast(done);
    setResult(finishedRun(cur, v, took, stopped));
    setPickerKey((k) => k + 1); // a fresh picker, highlighting the om that just ran
    currentRef.current = undefined;
    setCurrent(undefined);
    setPrompt(undefined);
    setNodes([]);
    setSummary(undefined);
    setUpAt(undefined);
    enterPhase("running");
    if (quitRef.current) {
      quit();
      return;
    }
    rediscover();
  };

  const run = (om: DiscoveredOm): void => {
    if (currentRef.current) return;
    const runNo = ++runCount.current;
    const model = new RunModel();
    const startedAt = Date.now();
    say([{ text: om.name, bold: true, rule: { right: clock(startedAt) } }]);
    const session = client.run(om.file);
    const cur: Current = { om, session, model, startedAt };
    currentRef.current = cur;
    setResult(undefined);
    enterPhase("running");

    // Every entry lands in the model immediately; the screen catches up on its own cadence.
    // `dirty` keeps an idle run from redrawing over nothing — see REDRAW_MS for why the two
    // are separated at all. Scrollback lines (see shellLine for which entries earn one) wait in
    // `pending` and reach the scrollback as one chunk per tick.
    let dirty = false;
    let tearingDown = false;
    const pending: ScrollLine[] = [];
    const redraw = (): void => {
      if (!dirty) return;
      dirty = false;
      setNodes(model.nodes());
      setSummary(model.summary());
      say(pending.splice(0));
    };
    redrawTimer.current = redrawLoop(redraw, REDRAW_MS);
    session.on("log", (entry) => {
      model.apply(entry);
      // the run narrates its own teardown — a stop, or the end of a body that left daemons up
      if (entry.level === "run" && entry.message.startsWith("tearing down")) tearingDown = true;
      const line = shellLine(entry, model.node(entry.nodeId), tearingDown);
      if (line) pending.push({ ...line, run: runNo });
      dirty = true;
    });
    // Lines the run scrubbed after a late `ctx.secret`: replace them in the model, in what is
    // waiting for the next tick, and in the scrollback already on screen.
    session.on("rewrite", (entries) => {
      const fresh = new Map<number, ScrollLine>();
      for (const entry of entries) {
        model.rewrite(entry);
        const line = shellLine(entry, model.node(entry.nodeId), tearingDown);
        if (line) fresh.set(entry.sequence, { ...line, run: runNo });
      }
      const swap = (l: ScrollLine): ScrollLine =>
        l.run === runNo && l.sequence !== undefined ? (fresh.get(l.sequence) ?? l) : l;
      pending.splice(0, pending.length, ...pending.map(swap));
      setLines((shown) => shown.map(swap));
      dirty = true;
      redraw(); // the live tree too, now: a secret should not wait for the next tick to go
    });
    // A prompt blocks the child until it's answered, so it must not wait for the next tick —
    // and the milestones that led to it are the context the question is read in.
    session.on("prompt", (req) => {
      redraw();
      setPrompt(req);
    });
    // The child gave up on the prompt (timed out or torn down). Withdraw its box so a stale,
    // unanswerable prompt doesn't linger — but only if it's still the one on screen, so a late
    // withdrawal can't clobber a fresh prompt.
    session.on("promptDone", (id) => setPrompt((p) => (p?.id === id ? undefined : p)));
    // The body returned with something still running: a stack that stays up until stopped.
    // A body cut short by a stop returns too, and reports `up` on its way down — not a stack up.
    session.on("up", () => {
      if (phaseRef.current === "stopping") return;
      const at = Date.now();
      pending.push({ text: `  ● up · ${formatDuration(at - startedAt)}`, color: "green" });
      dirty = true;
      setUpAt(at);
      enterPhase("up");
    });
    // The single end of a run: a natural completion, a teardown after a stop, or a crash that
    // closes the channel. A live stack never gets here on its own — only after a stop.
    void session.result.then((v) => {
      stopRedraw();
      dirty = true;
      redraw(); // last pass: whatever arrived since the final tick
      if (mounted.current) finish(cur, v);
    });
    setCurrent(cur);
  };

  /** Ask the run to tear down. Idempotent: the child owns the teardown and reports when done. */
  const stop = (thenQuit: boolean): void => {
    const cur = currentRef.current;
    if (!cur) return;
    if (thenQuit && !quitRef.current) {
      quitRef.current = true;
      setQuitting(true);
    }
    if (phaseRef.current === "stopping") return;
    enterPhase("stopping");
    cur.session.cancel();
  };

  const rerun = (): void => {
    const prev = lastRef.current;
    if (!prev) return;
    // Rerun what discovery still finds; the run itself reads the current code either way.
    const om = omsRef.current.find((o) => sameOm(o, prev.om));
    if (!om) {
      say([{ text: `⚠ ${prev.om.name} is no longer discovered — not rerunning`, color: "yellow" }]);
      return;
    }
    run(om);
  };

  const openReport = (): void => {
    const folder = lastRef.current?.verdict.folder;
    const file = folder ? path.join(folder, "report.html") : undefined;
    if (!file || !fs.existsSync(file)) {
      say([{ text: "⚠ the last run wrote no report.html", color: "yellow" }]);
      return;
    }
    openFile(file).then(
      () => say([{ text: `↗ ${file}`, dim: true }]),
      (err: unknown) =>
        say([
          {
            text: `✗ could not open ${file}: ${err instanceof Error ? err.message : String(err)}`,
            color: "red",
          },
        ])
    );
  };

  /** The answer to the opening prune question: prune (keeping the newest runs, maybe), or not. */
  const answerOffer = (choice: string): void => {
    setOffer(undefined);
    if (!stale || choice === "no") return;
    try {
      const done = pruneRuns(stale.root, { olderThanMs: WEEK_MS, keepLatest: choice === "keep" });
      say([{ text: `✓ pruned logs/ · ${describePrune(done)}`, color: "green" }, { text: " " }]);
    } catch (err) {
      const message = err instanceof Error ? err.message : String(err);
      say([{ text: `✗ could not prune logs/: ${message}`, color: "red" }]);
    }
  };

  /** The ctrl keys that act between runs. */
  const idleKeys: Partial<Record<string, () => void>> = {
    r: rerun,
    o: openReport,
    n: () => setResult(undefined),
  };

  // In raw mode Ctrl+C is a keystroke, not a signal. During a run every stop key only *requests*
  // the teardown: repeated presses are a deliberate no-op, and nothing exits before the child has
  // reaped its tree and reported — force-exiting mid-teardown would orphan its process tree
  // (vite, watchers, Chrome). This mirrors a bare om run, where SIGINT re-triggers an idempotent
  // teardown and the process never exits before the tree is reaped.
  useInput((input, key) => {
    const running = currentRef.current !== undefined;
    if (key.pageUp || key.pageDown) {
      const page = Math.max(1, Math.floor(rows / 2));
      setScroll((o) =>
        key.pageUp ? Math.min(Math.max(0, lines.length - 1), o + page) : Math.max(0, o - page)
      );
      return;
    }
    if (key.ctrl && input === "c") {
      if (running) stop(true);
      else quit();
      return;
    }
    if (running) {
      // with a prompt up, esc belongs to the prompt (it clears a choice search)
      if (key.escape && !prompt) stop(false);
      return;
    }
    if (key.ctrl) idleKeys[input]?.();
  });

  const hint = current
    ? phase === "stopping"
      ? `stopping cleanly — waiting for the run to tear down${quitting ? ", then quitting" : ""}`
      : prompt
        ? "enter answer · esc clear · ctrl+c stop and quit"
        : "esc stop · ctrl+c stop and quit · pgup/pgdn scroll"
    : idleHint(last, !!result);

  return (
    <Box flexDirection="column" height={rows} width={columns}>
      <StatusBar
        oms={oms.length}
        discovering={discovering}
        scrolled={scroll}
        total={lines.length}
      />
      <Scrollback lines={lines} offset={scroll} />
      {current ? (
        <>
          <RunView
            name={current.om.name}
            phase={phase}
            startedAt={current.startedAt}
            upAt={upAt}
            nodes={nodes}
            summary={summary}
          />
          {prompt ? (
            <PromptView
              key={prompt.id}
              request={prompt}
              hint={hint}
              onAnswer={(value) => {
                current.session.answer(prompt.id, value);
                setPrompt(undefined);
              }}
            />
          ) : (
            <Box flexDirection="column" flexShrink={0}>
              <DockTitle>
                <Text dimColor>{`${current.om.name} is running · nothing to answer`}</Text>
              </DockTitle>
              <InputBox value="" idle />
              <DockHint>{hint}</DockHint>
            </Box>
          )}
        </>
      ) : result ? (
        <>
          <RunResult run={result} />
          <Box flexDirection="column" flexShrink={0}>
            <DockTitle>
              <Text dimColor>{`${result.name} finished · ctrl+n to pick the next om`}</Text>
            </DockTitle>
            <InputBox value="" idle />
            <DockHint>{hint}</DockHint>
          </Box>
        </>
      ) : offer ? (
        <PromptView
          key={offer.id}
          request={offer}
          hint="↑↓ move · enter choose · ctrl+c quit"
          onAnswer={answerOffer}
        />
      ) : (
        <OmList
          key={pickerKey}
          oms={oms}
          onSelect={run}
          hint={hint}
          rows={Math.max(3, Math.min(10, Math.floor(rows / 3)))}
          initial={last?.om}
        />
      )}
    </Box>
  );
}

/** The top line: the om count, a rediscovery in flight, and how far back the view is scrolled. */
function StatusBar({
  oms,
  discovering,
  scrolled,
  total,
}: {
  oms: number;
  discovering: boolean;
  scrolled: number;
  total: number;
}): ReactElement {
  return (
    <Box flexShrink={0}>
      <Box flexGrow={1}>
        <Text wrap="truncate-end">
          <Text bold>omkit</Text>
          <Text dimColor>{` · ${oms} om${oms === 1 ? "" : "s"}`}</Text>
          {discovering ? <Text dimColor>{"  "}</Text> : null}
          {discovering ? <Spinner label="rediscovering…" /> : null}
        </Text>
      </Box>
      {scrolled > 0 ? (
        <Text color="yellow">{`↑ ${Math.min(scrolled, total)} lines back · pgdn to return`}</Text>
      ) : null}
    </Box>
  );
}
