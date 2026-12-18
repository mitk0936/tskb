import { action, intent } from "omkit";
import { subject, subjectClient, watch } from "./support.ts";
import { PromptRoundtrip } from "./trajectory/prompt-roundtrip.trajectory.ts";

/** A prompt travels up to the frontend; the answer travels back down to the child. */
export const provePromptRoundtrip = action("omkit-runtime:prompt-roundtrip")
  .describe({
    summary: "Answer a supervised subject's prompt and prove the round trip.",
  })
  .run(async () => {
    const { asked, verdict } = await intent("run subject:asks and answer its prompt", async () => {
      const session = subjectClient.run(subject("asks"));
      const asked: string[] = [];
      session.on("prompt", (req) => {
        asked.push(req.spec.message ?? "");
        session.answer(req.id, "blue");
      });
      const { verdict } = await watch(session);
      return { asked, verdict };
    });

    await intent("prove the prompt's round trip", async (p) => {
      PromptRoundtrip.proof("the answer reaches the om", [
        p.assert(asked.includes("Favourite colour?"), "the child's question reached the frontend"),
      ]);
      PromptRoundtrip.proof("the answer reaches the om", [
        p.assert(verdict.ok, "the child got the answer back (it asserted 'blue')"),
        await p.snapshot("prompt-roundtrip", { asked, verdict: verdict.ok }),
      ]);
    });
  });
