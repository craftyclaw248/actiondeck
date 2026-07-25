# ActionDeck

ActionDeck is a personal GitHub Actions playground: a central place to
define reusable CI workflows once, and let Mike's personal repos call them
instead of copy-pasting YAML everywhere. Later it will grow into a
lightweight dashboard for workflow visibility across those repos.

## v1 scope

V1 focuses on reusable workflows first, before there's a dashboard worth
building:

- a reusable **lint & format** workflow for JS/TS/React repos
- a reusable **test** workflow for Node projects (with optional coverage
  artifact upload)
- a reusable **dependency audit** workflow (npm/pnpm, configurable failure
  threshold)
- ready-to-copy consumer examples
- docs on consuming workflows, permissions, and troubleshooting
- a validation workflow that checks ActionDeck's own YAML

No dashboard, no secrets, no custom runners, no external services in v1.

## Quick consumer example

In another repo, add `.github/workflows/ci.yml`:

```yaml
name: CI

on:
  pull_request:
  push:
    branches: [main]

permissions:
  contents: read

jobs:
  lint-format:
    uses: craftyclaw248/actiondeck/.github/workflows/lint-format.yml@main
    with:
      package-manager: npm

  test:
    uses: craftyclaw248/actiondeck/.github/workflows/test-node.yml@main
    with:
      package-manager: npm
      coverage-path: coverage

  dependency-audit:
    uses: craftyclaw248/actiondeck/.github/workflows/dependency-audit.yml@main
    with:
      package-manager: npm
      audit-level: moderate
```

See `examples/` for full variants (React, Vite/pnpm, Playwright) and
`docs/consuming-workflows.md` for the full input reference.

## Repo structure

```text
.github/workflows/        # actual callable reusable workflows + this repo's own CI
  validate-actiondeck.yml
  lint-format.yml         # callable copy, uses: target for consumers
  test-node.yml
  dependency-audit.yml
reusable-workflows/       # canonical, human-readable source of truth (not directly callable)
  lint-format.yml
  test-node.yml
  dependency-audit.yml
examples/                 # copy-paste consumer workflow examples
  npm-react-consumer.yml
  npm-vite-consumer.yml
  playwright-consumer.yml
docs/
  consuming-workflows.md
  permissions.md
  troubleshooting.md
```

GitHub only allows `uses:` to reference reusable workflows under
`.github/workflows/` in the provider repo, so ActionDeck keeps the
`.github/workflows/` copies as the callable versions and
`reusable-workflows/` as the readable template source. The validation
workflow fails CI if the two drift apart. See
`docs/consuming-workflows.md` for details.

## Deferred: dashboard (v2)

A lightweight dashboard for workflow run visibility across personal repos
is intentionally deferred until there are real workflow runs worth
observing (i.e. once v1 workflows are actually adopted by consumer repos).
No dashboard code, app, or infrastructure exists in this repo yet.

## Hermes/Rocky operating model

This repo is built and maintained under Rocky/Hermes orchestration:
implementation work (like this v1 buildout) is delegated to GitHub Copilot
CLI with a scoped brief, executed autonomously end-to-end, and reviewed
before being adopted by consumer repos. Future phases (v2 dashboard, new
reusable workflows) will follow the same pattern: a scoped brief in, a
working and self-validated result out.
