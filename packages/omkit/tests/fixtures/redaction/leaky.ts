import fs from "node:fs";
import path from "node:path";
import { z } from "zod";
import { om, action, secret } from "../../../src/index.ts";
import { command } from "../../../src/actions/command.ts";
import { prompt } from "../../../src/actions/prompt.ts";

// The canary: one om that leaks every secret it is given through every path omkit records. The
// test reads every file the run leaves and fails on any secret in any of them.
//
// Where each secret comes from (all set by the test):
//   CANARY_TOKEN           the env layer (its name ends in _TOKEN)
//   CANARY_LATE            ctx.secret, after it was logged
//   CANARY_HAR, CANARY_PW  nothing but the key-name layer (a HAR header, a `password` key)
//   apiKey                 a secret() arg, through OMKIT_ARGS
//   the prompt's answer    a secret prompt
//   HARDCODED              this file's source, which the report quotes; the test registers it
//                          through CANARY_HARDCODED_TOKEN
//   ACME-123456            the project's `acme-ids` plugin
const HARDCODED = "canary-hardcoded-0001";

const leak = action("leak")
  .emits<{ leaked: { token: string } }>()
  .run(async ({ emit }, token: string) => {
    emit("leaked", { token });
    return { token };
  });

const explode = action("explode").run(async (_ctx, token: string): Promise<void> => {
  throw new Error(`exploded with ${token}`);
});

om("leaky")
  .args(z.object({ apiKey: secret(z.string()) }))
  .run(async (ctx, args) => {
    const token = process.env.CANARY_TOKEN ?? "";
    const late = process.env.CANARY_LATE ?? "";
    const har = process.env.CANARY_HAR ?? "";
    const pw = process.env.CANARY_PW ?? "";
    console.log(`env ${token} late ${late} arg ${args.apiKey} code ${HARDCODED} id ACME-123456`);
    await ctx.secret(late, "late");

    // A command whose line and output both carry the token.
    await command(process.execPath, { args: ["-e", `console.log("out ${token}")`] }).result;
    await leak(token).result;
    await ctx.snapshot("state", { token, nested: { password: pw } });

    const notes = path.join(ctx.artifactsFolder, "notes.txt");
    fs.writeFileSync(notes, `notes ${token} ${late}\n`);
    ctx.artifact("notes", notes);
    const network = path.join(ctx.artifactsFolder, "network.har");
    const request = {
      url: "https://example.test",
      headers: [{ name: "authorization", value: `Bearer ${har}` }],
    };
    fs.writeFileSync(network, JSON.stringify({ log: { entries: [{ request }] } }, null, 2));
    ctx.artifact("network", network);

    ctx.assert(false, `assert saw ${token}`);
    await explode(token).result.catch(() => undefined);
    ctx.tag(`t-${token}`);

    const answer = await prompt({ message: "Password?", secret: true, timeoutMs: 20_000 }).result;
    console.log(`answer was ${answer}`);
    // Plain field names: `token` or `apiKey` would be masked by the key-name layer first.
    return { env: token, late, arg: args.apiKey, answer, code: HARDCODED };
  });
