/**
 * The omkit runtime, as a map: where omkit runs. Starting an om always takes two processes on one
 * machine, the `omkit` command and the om it forks; an assistant's app may be a third.
 *
 *   map.ts         the places (this file)
 *   landmarks.ts   the parts that live in them, each named once
 *   proofs/trajectory/*.trajectory.ts   how each use case moves through those parts
 */
import { Boundary, Map } from "omkit/maps";

export const OmkitMap = Map(
  Boundary(
    "machine",
    {
      type: "host",
      desc: "Your computer: the terminal, the disk, and every process below.",
    },
    [
      Boundary("assistant app", {
        type: "process",
        desc: "The app an AI assistant runs in. It starts `omkit mcp` and talks to it over stdin and stdout.",
      }),
      Boundary("omkit process", {
        type: "process",
        desc: "The `omkit` command, or any program using omkit's client. It starts oms, and never runs an om's code itself.",
        meta: { "started by": "you (omkit run), or an assistant app (omkit mcp)" },
      }),
      Boundary("om process", {
        type: "process",
        desc: "One running om. Every run gets a fresh process, which runs your code and writes the run folder.",
        meta: { "started by": "the omkit process (child_process.fork)" },
      }),
    ]
  )
);
