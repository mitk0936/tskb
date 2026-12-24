# Redaction examples

Each om here leaks a secret into its run record on purpose, and the record shows it masked. Run
them from this folder, then open the run's `report.html` or `result.json` under `logs/`.

| Om                | What it shows                                                                           | Run it                                                                   |
| ----------------- | --------------------------------------------------------------------------------------- | ------------------------------------------------------------------------ |
| `env-vars`        | An env var with a secret-looking name is masked as `‹secret:NAME›`.                     | `DEMO_API_TOKEN=some-long-value npx omkit run env-vars`                  |
| `secret-args`     | An arg marked `secret()` is masked, and asked for with a hidden prompt.                 | `OMKIT_ARGS='{"deployKey":"some-long-value"}' npx omkit run secret-args` |
| `secret-prompt`   | A secret prompt hides typing and never logs the answer.                                 | `npx omkit run secret-prompt`                                            |
| `late-secret`     | `ctx.secret` takes a value back out of lines already recorded.                          | `npx omkit run late-secret`                                              |
| `key-names`       | Values under keys like `password` are masked; the config adds `sessionId` and a plugin. | `npx omkit run key-names`                                                |
| `patterns-strict` | A token-shaped value is masked by its format; strict mode fails the run.                | `OMKIT_REDACT=strict npx omkit run patterns-strict`                      |

`omkit.config.ts` is the project's config: it adds a key name and a plugin. Without it, every
built-in layer is still on.
