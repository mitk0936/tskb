# omkit secret redaction: keeping secrets and tokens out of the run record

Status: **proposal**. Nothing here is implemented yet. Every API below is a sketch.

## Why

A run record (`raw.jsonl`, the per-node `.log` files, `result.json`, `snapshots/`, `report.html`)
is made to be read and passed around: by an assistant over MCP, in a CI artifact, or pasted into
an issue. Anything secret that passes through a run ends up in it today.

A real case: `release:publish` (`om/oms/release.ts`) keeps the npm one-time password off the
command line by passing it through `env`. But the `prompt` action logs every answer
(`packages/omkit/src/actions/prompt.ts`, `console.log(\`${value} (${via})\`)`), and the answer is
also the action's return value. So the OTP lands in `prompt\_\*.log`, `raw.jsonl`, `result.json`
and the report anyway.

## Where secrets enter the record

Most of it already passes through one choke point: `LogStore.append`
(`packages/omkit/src/output/log/LogStore.ts`). That covers console capture, the `command` action's
command line and stdout/stderr, `ctx.emit` payloads, faults and bubbled child lines. Every
projection reads from that timeline: `raw.jsonl`, node logs, rollups, the report, and the live
stream to the supervisor, the interactive app and MCP progress.

These paths skip it:

| Path                                     | Where                                                      | What goes in                                                                                      |
| ---------------------------------------- | ---------------------------------------------------------- | ------------------------------------------------------------------------------------------------- |
| Args in the log header                   | `NodeLogWriter` `renderArgs`, `argView` in `ExecutionTree` | `OMKIT_ARGS` and MCP args, as plain JSON                                                          |
| Return values                            | `valueView` / `serialisable` in `ExecutionTree`            | `result.json`, the report, the MCP verdict sent back to the assistant                             |
| Snapshots                                | `SnapshotStore.write`                                      | Any JSON value, written straight to disk                                                          |
| Artifacts                                | `ReportWriter` inlining                                    | Text artifacts copied whole into `report.html`; images as base64                                  |
| Source code                              | `definitionSources` in `ReportWriter`                      | Any secret hardcoded in an om file is copied into the report, which travels further than the repo |
| Browser / CDP network tracking (planned) | —                                                          | `Authorization`, `Cookie`, `Set-Cookie` headers. Likely the largest leak path once it exists      |

## How other tools handle it

- **GitHub Actions, GitLab CI, Jenkins: mask values they already know.** Registered secrets are
  replaced with `***` by exact match. GitHub adds `::add-mask::` for values found mid-run and masks
  each line of a multi-line secret. GitLab only lets you mask a variable that meets a minimum length
  and character set, so masking stays reliable. The known weakness: an encoded secret (base64,
  URL-encoded) slips through, and artifacts aren't masked.
- **Buildkite: picks secrets by env var name.** Values of env vars named `*_TOKEN`, `*_SECRET`,
  `*_PASSWORD`, `*_ACCESS_KEY`, … are redacted with no setup.
- **pino and Sentry: redact by key in structured data.** pino takes
  `redact: ['req.headers.authorization']`. Sentry has a default list of key names (password,
  secret, token, api_key, auth…), a `beforeSend` hook and server-side scrubbing.
- **Datadog Sensitive Data Scanner, gitleaks, trufflehog: match known token formats.** Rules for
  `ghp_`, `sk-ant-`, `AKIA…`, `xox[bp]-`, JWTs, PEM blocks, `://user:pass@`. Entropy checks exist
  but are noisy.
- **Cypress: opt out per call**, e.g. `cy.type(pw, { log: false })`.
- **Playwright: no redaction.** Its docs warn that traces and HARs contain secrets. It does offer
  `mask` for screenshots and content omission for HARs.
- **Temporal: encrypts instead of redacting.** A payload codec encrypts data before it reaches the
  history, so the stored record never holds plaintext.

The lesson: matching known values is the reliable layer. Pattern matching only catches what the
known values missed, and it should say when it fires.

## Decision: redact at ingress, not at write

Write-time middleware is the right instinct but the wrong position. The same timeline goes out
live to the supervisor, the interactive app and MCP before anything is finalized. Redacting at
write time would leave plaintext in the in-memory history and the live stream, and every new
writer would have to remember to apply it. Redacting before an entry joins the timeline makes
every projection safe by construction and keeps the "one timeline, many projections" design
(the `omkit-finalize` flow) intact.

## Design

### The `Redactor`

A pure module in `foundation/`, created at run start and owned by `ExecutionTree`. Three layers:

1. **Known values (the main layer).**
   - Sources: env vars whose names match a secret pattern (Buildkite-style); args fields marked
     secret in the schema; `ctx.secret(value)` at runtime (like `::add-mask::`); prompt answers
     with `secret: true`.
   - For each value, also register its common encoded forms: base64, URL-encoded, JSON-escaped,
     `user:pass` in Basic auth, and each line of a PEM block.
   - Enforce a minimum length; replace the longest matches first.
2. **Key names.** In structured values, keys like `authorization`, `cookie`, `set-cookie`,
   `password`, `token`, `api_key` have their values replaced.
3. **Known token formats (best-effort).** gitleaks-style prefix and pattern rules. No entropy
   checks: omkit's own hashes (`-<hash8>` run folders, commit SHAs) would trigger them.

### Where it is applied

- `LogStore.append`, for strings. Covers most of the record.
- `argView` / `valueView` / `serialisable`, for structured data. Also makes the MCP verdict safe.
- `SnapshotStore.write`.
- `ReportWriter`'s text-artifact inlining. Binary artifacts can't be scanned and are listed as
  unscanned.

### Keeping writers honest

A branded type that sinks require, so a new writer can't skip redaction by accident:

```ts
// foundation/Redacted.ts
declare const brand: unique symbol;
export type Redacted<T> = T & { readonly [brand]: true };

// LogStore.append(input: Redacted<LogInput>)
// SnapshotStore.write(name, value: Redacted<unknown>, …)
// ExecutionTree is the only place that holds the Redactor and makes Redacted values.
```

Back it with a tskb constraint doc: "every byte entering the record passes the Redactor".

### Making redaction visible

- Placeholders name their source: `‹secret:GITHUB_TOKEN›`, `‹redacted:key›`,
  `‹redacted:pattern:anthropic-key›`.
- `result.json` gets a `redactions` summary, and the report shows a warning when a pattern rule
  fired.
- A `strict` option fails the run when a pattern rule fires, since that means a secret got past
  the known-value list. That makes it a CI check.

## Usage

For an om author most of this needs no setup (sections 1, 5 and 7). They'd mainly add `secret(...)`
in a schema, `secret: true` on a prompt, and `ctx.secret()` for tokens obtained mid-run.

### 1. No setup: env vars matched by name

```ts
om("sync:issues").run(async () => {
  await command(
    `curl -sf -H "Authorization: Bearer ${process.env.GITHUB_TOKEN}" https://api.github.com/user`
  ).result;
});
```

```
command_3f1a.log
[12] command · start · 'curl -sf -H "Authorization: Bearer ‹secret:GITHUB_TOKEN›" https://…' · in d:\tskb
```

### 2. Args marked secret in the schema

```ts
import { secret } from "omkit";

const deployArgs = z.object({
  env: z.enum(["staging", "prod"]),
  apiKey: secret(z.string()), // value registered as soon as args resolve
});

om("deploy").args(deployArgs).run(async (_ctx, { env, apiKey }) => { … });
```

- Log header: `#   args:     [{"env":"staging","apiKey":"‹secret:apiKey›"}]`
- When prompted for, the input is hidden in the terminal.
- Over MCP the published schema carries `"x-omkit-secret": true`, and the verdict sent back has
  the value redacted.

### 3. Secret prompts (fixes the release.ts leak)

```ts
const otp = (
  await prompt({
    message: `npm one-time password for ${pkg}`,
    default: "",
    secret: true, // hide the input, register the answer, log "‹secret› (input)"
    timeoutMs: 0,
  }).result
).trim();
```

```
prompt_8c21.log
[41] ‹secret:prompt› (input)
```

### 4. Secrets that appear mid-run

```ts
om("e2e:checkout").run(async (ctx) => {
  const { sessionToken } = await login(user).result;
  ctx.secret(sessionToken, "session"); // from here on, any occurrence is masked
  // also registers its base64 / URL-encoded / JSON-escaped forms

  await snapshot("session", { user, sessionToken });
});
```

```json
// snapshots/3-main-session.json
{ "user": "qa@example.test", "sessionToken": "‹secret:session›" }
```

Anything logged before `ctx.secret` was already written. That's why the schema marker and
`prompt({ secret: true })` matter: they register the value before it can appear anywhere.

### 5. Redaction by key name

```ts
await snapshot("request", {
  url,
  headers: { authorization: "Bearer abc…", "x-request-id": "r-91" },
});
```

```json
{ "url": "…", "headers": { "authorization": "‹redacted:key›", "x-request-id": "r-91" } }
```

### 6. Configuring it per om

```ts
om("smoke:prod")
  .redaction({
    env: [/^ACME_/],             // more env var names to treat as secret
    allowEnv: ["PUBLIC_KEY_ID"], // a name match that isn't secret
    keys: ["sessionId"],         // more object keys to redact
    patterns: "default",         // the token-format detector; or false, or a list of rules
    strict: true,                // fail the run if a pattern rule fires
  })
  .run(async () => { … });
```

The same settings could live in a project-wide `omkit.config.ts` or come from
`OMKIT_REDACT=strict` in CI.

### 7. When the pattern layer catches something

```
browser_77d0.log
[88] ✗ init · using key ‹redacted:pattern:anthropic-key›
```

```json
// result.json
"redactions": {
  "known": 14,
  "pattern": 1,
  "hits": [{ "rule": "anthropic-key", "node": "main/browser_77d0", "sequence": 88 }],
  "unscanned": ["artifacts/trace.zip", "snapshots/screen.png"]
}
```

Report banner:

> ⚠ 1 value matched a token format but was never registered. Register it with `ctx.secret()` or
> mark it in the schema.

With `strict: true` this run fails.

### 8. Browser (with the planned CDP network tracking)

```ts
const page = await chromePage({
  network: { redactHeaders: ["authorization", "cookie", "set-cookie"] }, // default list
}).ref;

await page.screenshot({ mask: [page.locator("#card-number")] }); // passed through to Playwright
```

## Limits we accept

- **Split secrets:** a secret broken across chunks or lines can be missed. Console capture and
  `streamLines` are line-based, so this mostly affects multi-line secrets, which per-line
  registration covers.
- **Transformed secrets:** hashed, sliced or otherwise transformed secrets can't be caught.
- **Images:** screenshots can't be redacted after the fact, only masked when taken.
- **Out-of-band writes:** an om body that writes files itself, outside omkit's sinks, is out of
  reach. Curating artifacts raises signal but doesn't gate access.

## Open questions

- Default for pattern hits: warn, or fail the run (`strict`)?
- Should `definitionSources` in the report be scanned too, or is source code out of scope?
- Placeholder format: is naming the source (`‹secret:GITHUB_TOKEN›`) acceptable, or does the
  env var name itself leak too much?

## Suggested first step

`prompt({ secret: true })` plus the env-name registry wired into `LogStore.append` and
`valueView`. Together they fix the `release.ts` OTP leak and cover the most common case.
