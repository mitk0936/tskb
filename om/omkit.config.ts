import { defineConfig } from "omkit";

// omkit's own project config. Every built-in redaction layer is on without one — env vars with
// secret-looking names (NPM_TOKEN, GITHUB_TOKEN, …), secret() args and prompts, ctx.secret, key
// names like `password` and `authorization`, and token formats — so this only states the mode:
// not strict, so a token-shaped value is masked and flagged in the report, but doesn't fail a run.
export default defineConfig({
  redaction: { strict: false },
});
