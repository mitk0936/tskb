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
