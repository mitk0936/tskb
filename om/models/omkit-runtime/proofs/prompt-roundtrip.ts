import { action, intent } from "omkit";
import { subject, subjectClient, watch } from "./support.ts";
import { PromptRoundtrip } from "./trajectory/prompt-roundtrip.trajectory.ts";

/** A prompt travels up to the frontend; the answer travels back down to the child. */
export const provePromptRoundtrip = action("omkit-runtime:prompt-roundtrip")
  .describe({
    summary:
      "Runs a sample om that asks a question, answers it from outside, and checks the answer reaches the run.",
  })
  .run(async () => {
    const { asked, verdict } = await intent(
      "Run the sample that asks a question, and answer it",
      async () => {
        const session = subjectClient.run(subject("asks"));
        const asked: string[] = [];
        session.on("prompt", (req) => {
          asked.push(req.spec.message ?? "");
          session.answer(req.id, "blue");
        });
        const { verdict } = await watch(session);
        return { asked, verdict };
      }
    );

    await intent("Check the question went out and the answer came back", async (p) => {
      PromptRoundtrip.proof("the answer reaches the om", [
        p.assert(
          asked.includes("Favourite colour?"),
          "The sample's question reached the program running it"
        ),
      ]);
      PromptRoundtrip.proof("the answer reaches the om", [
        p.assert(verdict.ok, "The sample got the answer back (it checked for “blue”)"),
        await p.snapshot("the question and the answer", { asked, verdict: verdict.ok }),
      ]);
    });
  });
