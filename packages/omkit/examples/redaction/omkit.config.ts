import { defineConfig } from "omkit";

// Every built-in layer is on without a config: env vars with secret-looking names, secret() args
// and prompts, ctx.secret, key names like `password`, and token formats. This file only adds
// what this project knows that omkit can't.
export default defineConfig({
  redaction: {
    // Mask whatever sits under these keys, as well as the built-in ones (password, token, …).
    keys: ["sessionId"],
  },
  plugins: [
    {
      // A plugin runs on every piece of text after the built-in layers. It returns the text
      // with anything it recognizes masked.
      name: "acme-ids",
      redact: (text) => text.replace(/ACME-\d{6}/g, "‹acme-id›"),
    },
  ],
});
