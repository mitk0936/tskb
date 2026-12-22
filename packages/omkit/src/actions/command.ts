import { spawn } from "node:child_process";
import path from "node:path";
import { action, launchedFrom } from "../core/action.ts";
import { callerSite } from "../foundation/callsite.ts";
import { debuggerFreeEnv, killTree, streamLines } from "../system/proc.ts";
import { pathTag } from "./tags.ts";

/** Tunes an action built with {@link command}. */
export interface CommandOptions {
  /**
   * Launch `cmdOrFile` directly with these arguments instead of executing it
   * through a shell. Omit to run the command as a shell command.
   */
  args?: readonly string[];

  /** Directory to run in; relative paths resolve against `process.cwd()`. Default ".". */
  cwd?: string;

  /** Full environment for the child (handed as-is, not merged). Omit to inherit. */
  env?: NodeJS.ProcessEnv;

  /** Let this command inherit the orchestrator's debugger (default false). */
  inheritDebugger?: boolean;
}

/** A command's action: named after the command, and saying what every command does. */
const commandAction = (name: string) =>
  action(name).describe({
    summary: "Runs a program or a terminal command, and keeps everything it prints.",
  });

/**
 * Build a zx tagged template that runs `cmd` verbatim.
 */
const verbatim = (cmd: string): TemplateStringsArray =>
  Object.assign([cmd], { raw: [cmd] }) as unknown as TemplateStringsArray;

/**
 * The action name a command runs under: the shell string itself, or `file arg1 arg2`
 * for the direct-exec form. Exposed so the naming rule stays independently checkable.
 */
export function commandName(cmdOrFile: string, options: CommandOptions = {}): string {
  return options.args === undefined ? cmdOrFile : [cmdOrFile, ...options.args].join(" ");
}

/**
 * Launches a command as an action, named after the command itself (add a semantic label
 * with `.tag(...)`), and returns the live instance — a normal action call, no extra `()`.
 * Must run inside an `om(...)` body, like any other action.
 *
 * By default the command is executed through the shell. If `options.args` is provided,
 * `cmdOrFile` is treated as an executable and launched directly without a shell.
 */
export function command(cmdOrFile: string, options: CommandOptions = {}) {
  const cwd = path.resolve(options.cwd ?? ".");
  const name = commandName(cmdOrFile, options);
  // Built per call, so each launch below is in this file; record the user's line instead.
  const site = callerSite();
  // What the run record shows as this call's args. `env` is left out on purpose: it is a whole
  // environment, secrets included, and the record is written to disk and into the report.
  const shown: [string, Omit<CommandOptions, "env">] = [
    cmdOrFile,
    {
      ...(options.args && { args: options.args }),
      ...(options.cwd && { cwd: options.cwd }),
      ...(options.inheritDebugger && { inheritDebugger: true }),
    },
  ];
  // The command is the node's name; the folder it runs in, when given, is what tells
  // `npm run dev` in api apart from `npm run dev` in web.
  const where = (ctx: { tag(name: string): void }): void => {
    if (options.cwd) ctx.tag(`in ${pathTag(cwd)}`);
  };

  // Shell command — the command string is the action (and proc) name.
  if (options.args === undefined) {
    return launchedFrom(site, () =>
      commandAction(name).run((ctx, ..._shown: unknown[]) => {
        where(ctx);
        return ctx.proc(cmdOrFile, {
          cwd,
          ...(options.env && { env: options.env }),
          ...(options.inheritDebugger && {
            inheritDebugger: true,
          }),
        })(verbatim(cmdOrFile));
      })(...shown)
    );
  }

  // Direct executable — the file plus its args form the action name.
  const args = options.args;
  return launchedFrom(site, () =>
    commandAction(name).run(async (ctx, ..._shown: unknown[]) => {
      where(ctx);
      const inherit = options.inheritDebugger;

      const env = inherit
        ? (options.env ?? process.env)
        : debuggerFreeEnv(options.env ?? process.env);

      const child = spawn(cmdOrFile, args, {
        cwd,
        env,
        detached: process.platform !== "win32",
        windowsHide: true,
        stdio: ["ignore", "pipe", "pipe"],
      });

      console.log(`${name} · start · '${cmdOrFile}' ${args.join(" ")} · in ${cwd}`);

      void streamLines(child.stdout!, console.info);
      void streamLines(child.stderr!, console.error);

      let finished = false;

      const onAbort = (): void => {
        if (!finished && child.pid !== undefined) {
          killTree(child.pid);
        }
      };

      if (ctx.signal.aborted) {
        onAbort();
      } else {
        ctx.signal.addEventListener("abort", onAbort, { once: true });
      }

      try {
        await new Promise<void>((resolve, reject) => {
          child.once("error", (err) => {
            reject(new Error(`${name}: ${err.message}`, { cause: err }));
          });

          child.once("exit", (code, signal) => {
            finished = true;

            if (ctx.signal.aborted || code === 0) {
              resolve();
            } else {
              reject(
                Object.assign(
                  new Error(
                    signal ? `${name} terminated by ${signal}` : `${name} exited with code ${code}`
                  ),
                  { exitCode: code ?? undefined }
                )
              );
            }
          });
        });
      } finally {
        finished = true;
        ctx.signal.removeEventListener("abort", onAbort);
      }
    })(...shown)
  );
}
