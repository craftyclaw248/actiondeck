# Consuming ActionDeck Workflows

ActionDeck publishes reusable GitHub Actions workflows that other personal
repos can call with `uses:`. This doc explains how to wire them up.

## Where the callable files live

GitHub only allows `uses:` to reference a reusable workflow file that lives
under `.github/workflows/` in the **provider** repo (the repo that defines
the workflow) — it cannot reference an arbitrary path like
`reusable-workflows/lint-format.yml`.

To keep things both correct and readable, ActionDeck keeps two copies of
each reusable workflow:

- `reusable-workflows/*.yml` — the canonical, human-friendly template/source
  of truth. Read these to understand what a workflow does.
- `.github/workflows/*.yml` — an identical copy of each file, kept in sync
  by `.github/workflows/validate-actiondeck.yml`. **This is the path
  consumer repos actually reference in `uses:`.**

If you edit a reusable workflow, update both copies (or copy
`reusable-workflows/<name>.yml` over `.github/workflows/<name>.yml`). CI
will fail if they drift apart.

## Basic usage

In your consumer repo, create `.github/workflows/ci.yml` and reference the
workflow you want by path, `@` ref (branch, tag, or SHA), and pass any
inputs:

```yaml
jobs:
  lint-format:
    uses: craftyclaw248/actiondeck/.github/workflows/lint-format.yml@main
    with:
      node-version: "22"
      package-manager: npm
```

Pin to a tag (e.g. `@v1`) once ActionDeck starts cutting releases, instead
of `@main`, for more stable/reproducible CI.

See the ready-to-copy examples in `examples/`:

- `examples/npm-react-consumer.yml` — npm + React repo running lint, test,
  and audit.
- `examples/npm-vite-consumer.yml` — pnpm + Vite repo variant.
- `examples/playwright-consumer.yml` — repo with Playwright e2e tests.

## Available workflows

### `lint-format.yml`

Runs lint and format checks for JS/TS/React projects.

| Input | Default | Notes |
|---|---|---|
| `node-version` | `22` | Node.js version |
| `package-manager` | `npm` | `npm` or `pnpm` |
| `working-directory` | `.` | Useful for monorepos |
| `install-command` | _(auto)_ | Overrides the default `npm ci` / `pnpm install --frozen-lockfile` |
| `lint-command` | `npm run lint --if-present` | |
| `format-command` | `npm run format:check --if-present` | |

### `test-node.yml`

Runs the test suite for a Node project and optionally uploads a coverage
artifact.

| Input | Default | Notes |
|---|---|---|
| `node-version` | `22` | |
| `package-manager` | `npm` | `npm` or `pnpm` |
| `working-directory` | `.` | |
| `install-command` | _(auto)_ | |
| `test-command` | `npm test --if-present` | |
| `coverage-path` | _(none)_ | Relative to `working-directory`. Artifact is only uploaded if this path exists after tests run. |

### `dependency-audit.yml`

Runs `npm audit` / `pnpm audit` and fails the job when vulnerabilities meet
or exceed `audit-level`.

| Input | Default | Notes |
|---|---|---|
| `node-version` | `22` | |
| `package-manager` | `npm` | `npm` or `pnpm` |
| `working-directory` | `.` | |
| `audit-level` | `moderate` | `low`, `moderate`, `high`, or `critical` |
| `upload-json` | `true` | Uploads the raw JSON report as an artifact even if the audit fails |

## Requesting your own workflow

If a repo needs behavior these three workflows don't cover, prefer adding
an input to an existing reusable workflow over forking it, unless the job
shape is genuinely different (new steps/jobs, not just new commands).
