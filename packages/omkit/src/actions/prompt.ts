import { createInterface } from "node:readline/promises";
import { Writable } from "node:stream";
import { action } from "../core/action.ts";
import { ExecutionTree } from "../core/ExecutionTree.ts";
import { activeSupervisor, type PromptSpec, type Supervisor } from "../core/interaction.ts";

/** A selectable option: a bare string (its own value), or a labelled value. */
export type PromptChoice = string | { label: string; value: string };

interface PromptCommon {
  /** Question shown to the user. Defaults per kind ("Input:" / "Choose:"). */
  message?: string;
  /** Use the default and stop waiting after this many ms (≤0/non-finite = forever). Default 30000. */
  timeoutMs?: number;
}

export interface InputPromptOptions extends PromptCommon {
  kind?: "input";
  /** Value used on an empty answer or timeout. Default "". */
  default?: string;
  /**
   * The answer is a secret: it is registered (`ctx.secret`) before anything is logged, typing
   * is hidden, the default isn't shown, and an assistant over MCP is never asked for it.
   */
  secret?: boolean;
}

export interface ChoicePromptOptions extends PromptCommon {
  kind: "choice";
  choices: PromptChoice[];
  /** Default selection — a choice value or a 1-based index. Default: the first choice. */
  default?: string | number;
  /** A choice is never secret: its answer is one of the values listed in the code. */
  secret?: never;
}

/** How a multiline prompt decides the user is done. */
export type MultilineUntil = "json" | string | ((text: string) => boolean);

export interface MultilinePromptOptions extends PromptCommon {
  kind: "multiline";
  /** A one-line type sketch printed under the message. */
  hint?: string;
  /** Default `"json"` — stop once the text parses as JSON. */
  until?: MultilineUntil;
  /** Value used on EOF with no input, or on timeout. Default "". */
  default?: string;
  /** The answer is a secret — see {@link InputPromptOptions.secret}. */
  secret?: boolean;
}

export type PromptOptions = InputPromptOptions | ChoicePromptOptions | MultilinePromptOptions;

/** Reads one line, or `undefined` at EOF. */
export type LineReader = () => Promise<string | undefined>;

/**
 * Accumulate lines until `until` says stop, or EOF. Exported for testing: keeping the
 * termination rule separate from the terminal means it can be driven by a scripted
 * reader instead of a TTY.
 *
 * `"json"` is self-terminating — pasting a pretty-printed blob just works, with no
 * sentinel to explain. A sentinel line is excluded from the result.
 *
 * Note there is deliberately no Ctrl-D/EOF-by-keystroke terminator: readline treats it as
 * a close, and `prompt` builds and tears down an interface per call, so it risks leaving
 * stdin unusable for later prompts in the same run.
 */
export async function readUntil(read: LineReader, until: MultilineUntil): Promise<string> {
  const lines: string[] = [];
  for (;;) {
    const line = await read();
    if (line === undefined) break; // EOF
    if (typeof until === "string" && until !== "json" && line === until) break;
    lines.push(line);
    const text = lines.join("\n");
    if (until === "json" && parses(text)) break;
    if (typeof until === "function" && until(text)) break;
  }
  return lines.join("\n");
}

function parses(text: string): boolean {
  if (text.trim() === "") return false;
  try {
    JSON.parse(text);
    return true;
  } catch {
    return false;
  }
}

/** How a prompt's answer was decided. */
export type PromptVia = "input" | "default" | "timeout";

export interface PromptEvents {
  prompt: string;
  answer: { value: string; via: PromptVia };
}

const asChoices = (choices: PromptChoice[]): { label: string; value: string }[] =>
  choices.map((c) => (typeof c === "string" ? { label: c, value: c } : c));

/** A settled answer: the resolved value and how it was decided. */
interface Answer {
  value: string;
  via: PromptVia;
}

/**
 * A prompt's text as the record would show it. The question goes to a frontend, an assistant or
 * the terminal, so a secret registered before it was asked is masked in it like in a log line.
 */
const masked = (text: string): string =>
  ExecutionTree.current?.redactor.text(text, { where: "log" }) ?? text;

/** The spec that goes up, masked, and how to turn an answer to it back into a real value. */
function maskedSpec(
  opts: PromptOptions,
  message: string,
  defaultValue: string
): { spec: PromptSpec; unmask: (value: string) => string } {
  const choices = opts.kind === "choice" ? asChoices(opts.choices) : [];
  const shown = choices.map((c) => ({ label: masked(c.label), value: masked(c.value) }));
  const spec: PromptSpec = {
    kind: opts.kind === "choice" ? "choice" : opts.kind === "multiline" ? "multiline" : "input",
    message: masked(message),
    default: masked(defaultValue),
    ...(opts.kind === "choice" ? { choices: shown } : {}),
    ...(opts.kind === "multiline" && opts.hint ? { hint: masked(opts.hint) } : {}),
    ...(opts.secret ? { secret: true } : {}),
  };
  const unmask = (value: string): string => {
    const picked = shown.findIndex((c) => c.value === value);
    if (picked >= 0) return choices[picked]!.value;
    return value === spec.default ? defaultValue : value;
  };
  return { spec, unmask };
}

/**
 * Route the request over the supervisor channel, resolving the raw answer against the choices.
 * The spec goes up masked; an answer that is a masked choice value, or the masked default, is
 * mapped back to the real one.
 */
async function askSupervisor(
  supervisor: Supervisor,
  ctx: {
    opts: PromptOptions;
    message: string;
    defaultValue: string;
    resolveRaw: (raw: string) => string | undefined;
  },
  waitSignal: AbortSignal
): Promise<Answer> {
  const { opts, message, defaultValue, resolveRaw } = ctx;
  const { spec, unmask } = maskedSpec(opts, message, defaultValue);
  const answer = await supervisor.request(spec, waitSignal);
  if (answer.via === "secret-not-elicited") {
    console.log("secret prompts are not sent to an assistant — using the default");
    return { value: defaultValue, via: "default" };
  }
  const resolved = resolveRaw(unmask(answer.value));
  if (resolved === undefined) return { value: defaultValue, via: "default" };
  return { value: resolved, via: (answer.via as PromptVia) ?? "input" };
}

/** The free-text question. A secret's default may be a secret too: say there is one, not what. */
function inputQuery(message: string, defaultValue: string, secret?: boolean): string {
  if (!defaultValue) return `${message} `;
  return `${message} (${secret ? "enter for the default" : defaultValue}) `;
}

/** The prompt's log line: the answer and how it was decided — a secret by name only. */
function answerLine(value: string, via: PromptVia, secret?: boolean): string {
  const said = secret ? "‹secret:prompt›" : value;
  return via === "timeout" ? `timed out → ${said}` : `${said} (${via})`;
}

/** Where a hidden answer's echo goes: nowhere. */
const discard = (): Writable =>
  new Writable({
    write(_chunk, _enc, done) {
      done();
    },
  });

/**
 * Read the answer straight from the terminal (the bare, unsupervised path). A `hidden` answer
 * is read with readline in terminal mode whenever stdin is a terminal — so the terminal's own
 * echo is off — with readline's echo sent nowhere; the question goes to stdout directly.
 */
async function askTerminal(
  query: string,
  resolveRaw: (raw: string) => string | undefined,
  defaultValue: string,
  waitSignal: AbortSignal,
  multiline?: { until: MultilineUntil },
  hidden = false
): Promise<Answer> {
  const rl = hidden
    ? createInterface({
        input: process.stdin,
        output: discard(),
        terminal: Boolean(process.stdin.isTTY),
      })
    : createInterface({ input: process.stdin, output: process.stdout });
  try {
    if (multiline) {
      process.stdout.write(query);
      // Iterate the interface instead of calling `rl.question` per line. A paste arrives as a
      // single chunk and readline emits every line in it synchronously, so a one-shot `question`
      // takes the first line and the rest are emitted with no listener and lost — which would
      // break the one case this kind exists for. The async iterator queues lines and applies
      // backpressure, so a pasted blob and a typed one read the same.
      const it = rl[Symbol.asyncIterator]();
      // Nothing can abort a pending `it.next()`, so an abort (prompt timeout or run teardown)
      // closes the interface, which ends the iteration. `waitSignal` then tells that apart from
      // a genuinely closed stream below.
      const onAbort = (): void => void rl.close();
      if (waitSignal.aborted) onAbort();
      else waitSignal.addEventListener("abort", onAbort, { once: true });
      try {
        const read: LineReader = async () => {
          const { value, done } = await it.next();
          return done ? undefined : value; // done → end of input
        };
        const text = await readUntil(read, multiline.until);
        // Giving up is not end-of-input. Propagate so the action's outer catch labels the answer
        // `timeout` and falls back to the default, the same as the `input` and `choice` kinds —
        // half a JSON blob is not a useful answer, so the partial text is dropped here.
        if (waitSignal.aborted) throw new Error("prompt aborted");
        if (text.trim() === "") return { value: defaultValue, via: "default" };
        return { value: text, via: "input" };
      } finally {
        waitSignal.removeEventListener("abort", onAbort);
      }
    }
    if (hidden) process.stdout.write(query);
    const raw = (await rl.question(hidden ? "" : query, { signal: waitSignal })).trim();
    if (raw === "") return { value: defaultValue, via: "default" };
    const resolved = resolveRaw(raw);
    if (resolved !== undefined) return { value: resolved, via: "input" };
    console.log(`invalid answer "${raw}", using default`);
    return { value: defaultValue, via: "default" };
  } finally {
    rl.close();
    if (hidden) process.stdout.write("\n"); // the Enter that ended it was not echoed either
  }
}

/**
 * Asks the terminal a question — free-text **input**, a **choice**, or a **multiline**
 * block (see {@link readUntil} for how it ends) — and resolves with the answer, which it
 * also attaches as the handle (`prompt(...).ref` feeds another action). A timeout
 * (default 30s) falls back to the default so an unattended run never blocks; teardown
 * also unblocks a pending prompt.
 */
export const prompt = action("prompt")
  .describe({
    summary:
      "Asks the person running it a question and waits for the answer. With no answer in time, it takes the default.",
  })
  .emits<PromptEvents>()
  .ref<string>()
  .run(async ({ signal, emit, attach, secret }, opts: PromptOptions = {}): Promise<string> => {
    const timeoutMs = opts.timeoutMs ?? 30_000;
    const finite = Number.isFinite(timeoutMs) && timeoutMs > 0;

    let message: string;
    let query: string;
    let defaultValue: string;
    let resolveRaw: (raw: string) => string | undefined;

    if (opts.kind === "multiline") {
      defaultValue = opts.default ?? "";
      message = opts.message ?? "Input:";
      query = opts.hint ? `${message}\n  ${opts.hint}\n> ` : `${message}\n> `;
      resolveRaw = (raw): string | undefined => raw;
    } else if (opts.kind === "choice") {
      const choices = asChoices(opts.choices);
      const { default: def } = opts;
      const picked =
        typeof def === "number"
          ? choices[def - 1]
          : def !== undefined
            ? choices.find((c) => c.value === def)
            : undefined;
      defaultValue = (picked ?? choices[0])?.value ?? "";
      message = opts.message ?? "Choose:";
      const list = choices
        .map((c, i) => `  ${i + 1}) ${c.label}${c.value === defaultValue ? " (default)" : ""}`)
        .join("\n");
      query = `${message}\n${list}\n> `;
      resolveRaw = (raw): string | undefined => {
        const n = Number(raw);
        if (Number.isInteger(n) && n >= 1 && n <= choices.length) return choices[n - 1].value;
        return choices.find((c) => c.value === raw || c.label === raw)?.value;
      };
    } else {
      defaultValue = opts.default ?? "";
      message = opts.message ?? "Input:";
      query = inputQuery(message, defaultValue, opts.secret);
      resolveRaw = (raw): string | undefined => raw;
    }

    emit("prompt", message);

    const onTimeout = new AbortController();
    const timer = finite ? setTimeout(() => onTimeout.abort(), timeoutMs) : undefined;
    const waitSignal = AbortSignal.any([signal, onTimeout.signal]);

    let value = defaultValue;
    let via: PromptVia = "default";
    const multiline =
      opts.kind === "multiline" ? { until: opts.until ?? ("json" as MultilineUntil) } : undefined;
    const supervisor = activeSupervisor();
    try {
      // Supervised: hand off to whoever owns the terminal (Ink app / MCP client). Bare: read
      // the terminal directly. Either way the child keeps the timeout via `waitSignal`, so a
      // silent supervisor (or nobody) can't wedge the run.
      const outcome = supervisor
        ? await askSupervisor(supervisor, { opts, message, defaultValue, resolveRaw }, waitSignal)
        : await askTerminal(
            masked(query),
            resolveRaw,
            defaultValue,
            waitSignal,
            multiline,
            opts.secret
          );
      value = outcome.value;
      via = outcome.via;
    } catch {
      via = onTimeout.signal.aborted ? "timeout" : "default";
    } finally {
      if (timer) clearTimeout(timer);
    }

    // A secret is registered before anything is logged; the log names it, never shows it.
    if (opts.secret) await secret(value, "prompt");
    console.log(answerLine(value, via, opts.secret));
    attach(value); // resolves instance.ref → the answer
    emit("answer", { value, via });
    return value;
  });
