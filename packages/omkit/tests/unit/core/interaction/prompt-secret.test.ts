import { afterEach, describe, expect, test } from "vitest";
import { om } from "../../../../src/index.ts";
import { prompt } from "../../../../src/actions/prompt.ts";
import { ExecutionTree } from "../../../../src/core/ExecutionTree.ts";
import {
  createSupervisor,
  installSupervisor,
  type ChildMessage,
  type SupervisorMessage,
} from "../../../../src/core/interaction.ts";
import { withFakeStdio } from "../../../support/fake-stdio.ts";

/** A supervisor that answers the first prompt it receives with `answer`. */
function autoAnswering(answer: { value: string; via: string }) {
  const sent: ChildMessage[] = [];
  let deliver: ((m: SupervisorMessage) => void) | undefined;
  const sup = createSupervisor(
    (m) => {
      sent.push(m);
      if (m.kind === "prompt") deliver?.({ kind: "answer", id: m.id, ...answer });
    },
    (cb) => void (deliver = cb)
  );
  return { sup, sent };
}

const SECRET = "hunter2-secret";

afterEach(() => {
  installSupervisor(null);
  ExecutionTree.reset();
  process.exitCode = 0;
});

describe("a secret prompt", () => {
  test("under a supervisor: marked secret, resolves the real value, never recorded", async () => {
    const { sup, sent } = autoAnswering({ value: SECRET, via: "input" });
    installSupervisor(sup);
    let got: string | undefined;
    await om("ask-secret").run(async () => {
      got = await prompt({ message: "Password?", secret: true }).result;
    });
    expect(got).toBe(SECRET);
    const request = sent.find((m) => m.kind === "prompt");
    expect(request?.kind === "prompt" && request.spec.secret).toBe(true);
    const entries = ExecutionTree.last!.store.entries();
    expect(JSON.stringify(entries)).not.toContain(SECRET);
    expect(entries.some((e) => e.message === "‹secret:prompt› (input)")).toBe(true);
    expect(JSON.stringify(sent)).not.toContain(SECRET);
  });

  test("an answer the assistant was never asked for falls back to the default", async () => {
    const { sup } = autoAnswering({ value: "", via: "secret-not-elicited" });
    installSupervisor(sup);
    let answer: { value: string; via: string } | undefined;
    await om("ask-secret-mcp").run(async () => {
      const asked = prompt({ message: "Token?", secret: true, default: "fallback-default" });
      asked.on("answer", (a) => void (answer = a));
      await asked.result;
    });
    expect(answer).toEqual({ value: "fallback-default", via: "default" });
    const messages = ExecutionTree.last!.store.entries().map((e) => e.message);
    expect(messages).toContain("secret prompts are not sent to an assistant — using the default");
    expect(messages).toContain("‹secret:prompt› (default)");
  });

  test("bare: what is typed is not echoed and not logged", async () => {
    let got: string | undefined;
    const written = await withFakeStdio(async (stdin) => {
      await om("ask-secret-bare").run(async () => {
        const asked = prompt({ message: "Password?", secret: true, timeoutMs: 5_000 });
        stdin.write(`${SECRET}\n`);
        got = await asked.result;
      });
    });
    expect(got).toBe(SECRET);
    expect(written).toContain("Password?");
    expect(written).not.toContain(SECRET);
  });

  test("bare, on a terminal that echoes: what is typed is still not shown", async () => {
    let got: string | undefined;
    const written = await withFakeStdio(async (stdin) => {
      (process.stdout as { isTTY?: boolean }).isTTY = true; // readline echoes in terminal mode
      await om("ask-secret-tty").run(async () => {
        const asked = prompt({ message: "Password?", secret: true, timeoutMs: 5_000 });
        stdin.write(`${SECRET}\r`);
        got = await asked.result;
      });
    });
    expect(got).toBe(SECRET);
    expect(written).not.toContain(SECRET);
  });

  test("bare: a secret default is not shown in the question", async () => {
    const written = await withFakeStdio(async (stdin) => {
      await om("ask-secret-default").run(async () => {
        const asked = prompt({ message: "Token?", secret: true, default: "default-token-value" });
        stdin.write("\n");
        await asked.result;
      });
    });
    expect(written).toContain("Token?");
    expect(written).not.toContain("default-token-value");
  });
});

describe("a prompt's text", () => {
  /** A supervisor that answers each prompt with `pick(spec)`, as a frontend would. */
  function answering(pick: (spec: Extract<ChildMessage, { kind: "prompt" }>["spec"]) => string) {
    const sent: ChildMessage[] = [];
    let deliver: ((m: SupervisorMessage) => void) | undefined;
    const sup = createSupervisor(
      (m) => {
        sent.push(m);
        if (m.kind === "prompt")
          deliver?.({ kind: "answer", id: m.id, value: pick(m.spec), via: "input" });
      },
      (cb) => void (deliver = cb)
    );
    return { sup, sent };
  }
  const late = (): string => `session-${Math.random().toString(36).slice(2)}-${Date.now()}`;

  test("a registered secret in a choice prompt never goes up, and the answer maps back", async () => {
    const v = late();
    const { sup, sent } = answering((spec) => spec.choices![0]!.value);
    installSupervisor(sup);
    let got: string | undefined;
    await om("prompt-text-choice").run(async (ctx) => {
      await ctx.secret(v, "session");
      got = await prompt({
        kind: "choice",
        message: `Session ${v} expires. Keep it?`,
        choices: [{ label: `keep ${v}`, value: v }, "drop"],
      }).result;
    });
    expect(got).toBe(v);
    expect(JSON.stringify(sent)).not.toContain(v);
    const request = sent.find((m) => m.kind === "prompt");
    expect(request?.kind === "prompt" && request.spec.message).toBe(
      "Session ‹secret:session› expires. Keep it?"
    );
  });

  test("a registered secret in an input prompt's default and hint never goes up", async () => {
    const v = late();
    const { sup, sent } = answering((spec) => spec.default); // Enter: take the default
    installSupervisor(sup);
    let got: string | undefined;
    await om("prompt-text-input").run(async (ctx) => {
      await ctx.secret(v, "session");
      got = await prompt({ message: `Reuse ${v}?`, default: `reuse ${v}` }).result;
    });
    expect(got).toBe(`reuse ${v}`);
    expect(JSON.stringify(sent)).not.toContain(v);
  });

  test("bare: a registered secret is not shown in the question", async () => {
    const v = late();
    const written = await withFakeStdio(async (stdin) => {
      await om("prompt-text-bare").run(async (ctx) => {
        await ctx.secret(v, "session");
        const asked = prompt({ message: `Reuse ${v}?`, default: `reuse ${v}`, timeoutMs: 5_000 });
        stdin.write("\n");
        await asked.result;
      });
    });
    expect(written).toContain("Reuse ‹secret:session›?");
    expect(written).not.toContain(v);
  });
});
