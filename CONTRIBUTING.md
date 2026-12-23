# Contributing

Thanks for taking a look. Issues and pull requests are welcome. For anything bigger than a small
fix, open an issue first so we can agree on the approach.

## Setup

```bash
npm install   # also builds every package and regenerates the docs map
npm test      # unit and e2e tests (vitest)
```

Requires Node 20 or newer.

| Command              | What it does                                                              |
| -------------------- | ------------------------------------------------------------------------- |
| `npm run build`      | Build both packages, link their CLIs, rebuild the docs map                |
| `npm run build:docs` | Rebuild the knowledge graph from `docs/` and regenerate the skills        |
| `npm run lint`       | ESLint across the workspaces and `docs/`                                  |
| `npm run format`     | Prettier                                                                  |
| `npm run dev`        | Run the tskb dev stack through omkit (see [om/README.md](./om/README.md)) |

## The repo

- [`packages/tskb`](./packages/tskb): the knowledge layer (CLI, extraction, explorer).
- [`packages/omkit`](./packages/omkit): the operational layer (workflow runtime, CLI, MCP server).
- [`docs/`](./docs): this repo documented with tskb itself.
- [`om/`](./om): this repo's own dev workflows, written with omkit.

Two git hooks run on every commit:

- **pre-commit** runs what CI runs: format, lint, the full build (which type-checks and regenerates
  the docs map and skills), then the tests. A commit that passes it passes CI. It then re-stages
  the files you staged plus the generated skill files. It re-adds whole files, so a commit made
  with `git add -p` includes the rest of each file's changes.
- **commit-msg** checks the message follows the format below, with the same types and scopes as
  the PR title check.

`git commit --no-verify` skips both in an emergency; CI still checks your pull request.

## Pull requests

PRs are squash-merged, and **the PR title becomes the commit message** on `main`. The title must
follow [Conventional Commits](https://www.conventionalcommits.org/), checked by CI:

```
<type>(<optional scope>): <summary>
```

- **Types:** `feat`, `fix`, `docs`, `refactor`, `perf`, `test`, `build`, `ci`, `chore`
- **Scopes:** `tskb`, `omkit`, `explorer`, `report`, `docs`, `repo`, `release`, `ci`
- Add `!` after the type or scope for a breaking change, e.g. `feat(omkit)!: rename run()`.

`feat` and `fix` titles end up in the changelog and decide the next version.

## Releases

Releases are cut by the maintainer. release-please keeps a release PR open with the version bumps
and changelogs; merging it tags the release and publishes to npm from GitHub Actions.
