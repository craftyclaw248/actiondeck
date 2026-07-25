# ActionDeck v1 Implementation Brief

You are GitHub Copilot CLI working under Rocky/Hermes orchestration.

Build ActionDeck v1: a GitHub Actions reusable-workflow foundation for Mike's personal repos. The dashboard is explicitly deferred to v2. This repo should be useful immediately as a central place for reusable workflow templates, consumer examples, and docs.

## Scope

Implement only v1:

- reusable lint/format workflow for JavaScript/TypeScript/React repos
- reusable test workflow for Node projects
- reusable dependency audit workflow
- consumer examples showing how personal repos call the reusable workflows
- docs for consuming workflows, permissions, and troubleshooting
- basic validation workflow for this ActionDeck repo itself

Do not build the dashboard yet. Do not create secrets. Do not push to GitHub. Work only in this repository directory.

## Required repository structure

Create something close to:

```text
.github/workflows/
  validate-actiondeck.yml
reusable-workflows/
  lint-format.yml
  test-node.yml
  dependency-audit.yml
examples/
  npm-react-consumer.yml
  npm-vite-consumer.yml
  playwright-consumer.yml
docs/
  consuming-workflows.md
  permissions.md
  troubleshooting.md
README.md
.gitignore
```

## Reusable workflow requirements

### `reusable-workflows/lint-format.yml`

- Trigger: `workflow_call`
- Inputs:
  - `node-version`, default `22`
  - `package-manager`, default `npm`, support `npm` and `pnpm` if practical
  - `working-directory`, default `.`
  - `install-command`, optional
  - `lint-command`, default `npm run lint --if-present`
  - `format-command`, default `npm run format:check --if-present`
- Use `actions/checkout`
- Use `actions/setup-node`
- Use package-manager-aware dependency install
- Run lint command
- Run format command

### `reusable-workflows/test-node.yml`

- Trigger: `workflow_call`
- Inputs:
  - `node-version`, default `22`
  - `package-manager`, default `npm`
  - `working-directory`, default `.`
  - `install-command`, optional
  - `test-command`, default `npm test --if-present`
  - `coverage-path`, optional
- Upload coverage artifact only when a coverage path is supplied and exists.

### `reusable-workflows/dependency-audit.yml`

- Trigger: `workflow_call`
- Inputs:
  - `node-version`, default `22`
  - `package-manager`, default `npm`
  - `working-directory`, default `.`
  - `audit-level`, default `moderate`
  - `upload-json`, default `true`
- Run npm or pnpm audit.
- Save JSON audit output as an artifact when requested.
- Fail based on audit-level.
- Be careful: still upload JSON if audit finds vulnerabilities and returns nonzero. Capture output before failing.

## Validation workflow

Create `.github/workflows/validate-actiondeck.yml` for this repo:

- Run on pull_request and push to main.
- Validate YAML syntax using an available action or a simple Node/Python script.
- Optionally grep/check that each reusable workflow contains `workflow_call`.
- Keep it simple; this repo has no app yet.

## Examples

Examples should be syntactically valid GitHub Actions workflow files showing consumer usage. They should use placeholder owner/repo path in a way users can edit, or use the intended eventual repo path:

`craftyclaw248/actiondeck/reusable-workflows/<workflow>.yml@main`

If GitHub reusable workflow path requirements mean the called file must live under `.github/workflows`, document that clearly and adjust structure accordingly. Prefer correctness over the originally suggested folder layout.

Important: GitHub reusable workflows are normally referenced from `.github/workflows/<file>.yml` in the provider repo. If using `reusable-workflows/` is not valid for `uses:`, either:

1. place reusable workflows under `.github/workflows/reusable-*.yml`, or
2. keep `reusable-workflows/` as source docs/templates and explain copy semantics.

For v1, prefer actual reusable workflows that other repos can call.

## Documentation requirements

README should explain:

- what ActionDeck is
- v1 scope
- quick consumer example
- repo structure
- deferred dashboard plan
- Hermes/Rocky operating model

`docs/consuming-workflows.md` should explain how another repo calls each workflow.

`docs/permissions.md` should explain minimum GitHub Actions permissions and token notes. Do not ask for broad PATs in v1.

`docs/troubleshooting.md` should cover common failures:

- package manager mismatch
- missing scripts
- audit failures
- coverage path missing
- reusable workflow path mistakes
- permissions errors

## Quality bar

- Keep YAML clear and commented where useful.
- Avoid overengineering.
- Do not invent custom runners or external services.
- No dashboard app yet.
- After writing files, run local checks that are possible without GitHub Actions.
- Summarize what you created and any known limitations.
