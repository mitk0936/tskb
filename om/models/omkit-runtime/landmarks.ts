/**
 * The parts of omkit the trajectories pass through, each named once, in the place it runs.
 *
 * A label says what the part does for the flow; the report shows its symbol underneath. `desc` is
 * the one sentence a reviewer needs before opening the code.
 */
import type { healthcheck, prompt } from "omkit/actions";
import type { createChannel, discoverRegistrations, runOm, spawnBare } from "omkit/client";
import type { createMcpServer, runCommand } from "omkit/frontends";
import type {
  ExecutionTree,
  LiveRenderer,
  LogStore,
  RawStream,
  Supervisor,
  createProc,
} from "omkit/internals";
import { Code, Concept } from "omkit/maps";
import { OmkitMap } from "./map.ts";

export const machine = OmkitMap.at("machine", {
  developer: Concept("Developer", { type: "actor", desc: "You, at a terminal." }),
  terminal: Concept("Terminal", {
    type: "ui",
    desc: "The terminal window you typed the command in.",
  }),
  program: Concept("Started program", {
    type: "environment",
    desc: "A program the om starts, such as a build command or a server listening on a port.",
  }),
  runFolder: Concept("Run folder", {
    type: "storage",
    desc: "What a run leaves on disk: its log, its result, and the report you open in a browser.",
  }),
});

export const assistantApp = OmkitMap.at("assistant app", {
  assistant: Concept("AI assistant", {
    type: "actor",
    desc: "A model that runs oms by calling tools.",
  }),
});

export const omkit = OmkitMap.at("omkit process", {
  caller: Concept("Calling tool", {
    type: "actor",
    desc: "A program that runs oms through omkit's client, such as omkit's own interactive app.",
  }),
  runCommand: Code<typeof runCommand>("Run command", {
    desc: "Handles `omkit run`: finds the om you named and starts it.",
  }),
  mcpServer: Code<typeof createMcpServer>("MCP server", {
    pattern: "facade",
    desc: "Offers the project's oms to an assistant as tools it can call.",
  }),
  findOms: Code<typeof discoverRegistrations>("Om finder", {
    desc: "Lists the project's oms, with what each does and the arguments it takes.",
  }),
  startInTerminal: Code<typeof spawnBare>("Terminal starter", {
    desc: "Starts an om in its own process and gives it your terminal, then waits for it to exit.",
  }),
  startSupervised: Code<typeof runOm>("Supervised starter", {
    desc: "Starts an om in its own process with a message channel back, so the caller can follow it.",
  }),
  session: Code<typeof createChannel>("Run session", {
    pattern: "proxy",
    desc: "The caller's handle on a running om: its log, its questions and its result come in; answers go out.",
  }),
});

export const om = OmkitMap.at("om process", {
  engine: Code<ExecutionTree["runRoot"]>("Run engine", {
    desc: "Runs the om's code, waits for everything it started, then shuts it down and writes the record.",
  }),
  startAction: Code<ExecutionTree["launch"]>("Action starter", {
    desc: "Gives each action you call its own place in the run, so its log lines are kept under its name.",
  }),
  question: Code<typeof prompt>("Question", {
    pattern: "barrier",
    desc: "The `prompt()` action: pauses the om until someone answers.",
  }),
  healthcheck: Code<typeof healthcheck>("Health check", {
    pattern: "retry",
    desc: "The `healthcheck()` action: keeps trying an address until something answers.",
  }),
  programs: Code<typeof createProc>("Program launcher", {
    pattern: "factory",
    desc: "Starts a shell command, collects what it prints, and kills it when the run ends.",
  }),
  statusLine: Code<typeof LiveRenderer>("Status line", {
    pattern: "subscriber",
    desc: "Turns the log into the short live progress you see in the terminal.",
  }),
  callerLink: Code<typeof Supervisor>("Link to the caller", {
    desc: "The om's end of the message channel: log lines, questions and the result go out; answers come in.",
  }),
  log: Code<typeof LogStore>("Run log", {
    desc: "The run's one timeline. Every line from every action lands here, in order.",
  }),
  logFile: Code<typeof RawStream>("Log file writer", {
    desc: "Writes each log line to disk as it happens, so a crash doesn't lose it.",
  }),
});
