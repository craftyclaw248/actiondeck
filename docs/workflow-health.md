# Workflow Health Reports

ActionDeck v2 adds a small, dashboard-free workflow health reporter. It queries GitHub Actions for a configured set of repos and writes both machine-readable JSON and Hermes-readable Markdown.

## Quick start

```bash
npm run report:health
```

Default inputs and outputs:

```text
repos.config.json                  # repos to check
reports/workflow-health.json       # machine-readable summary
reports/workflow-health.md         # human/Hermes-readable triage report
```

## Repo config

`repos.config.json` accepts either `owner/name` strings or objects:

```json
{
  "repos": [
    "craftyclaw248/actiondeck",
    "craftyclaw248/formflight-playwright-lab",
    {
      "owner": "craftyclaw248",
      "name": "another-repo",
      "description": "Optional note"
    }
  ]
}
```

## Authentication

The script uses this auth order:

1. `GITHUB_TOKEN` environment variable, if set.
2. `gh auth token`, if GitHub CLI is authenticated.
3. Anonymous GitHub API requests, which work for public repos but have lower rate limits and cannot see private repos.

Do not commit tokens or `.env` files.

## Options

```bash
npm run report:health -- --config repos.config.json --reports-dir reports --per-page 1 --log-excerpt-chars 12000
```

| Option | Default | Purpose |
|---|---|---|
| `--config` | `repos.config.json` | Repo list to query |
| `--reports-dir` | `reports` | Output directory |
| `--per-page` | `1` | Number of recent workflow runs to request per repo |
| `--log-excerpt-chars` | `12000` | Max characters kept in a failed-run log excerpt |
| `--no-logs` | off | Skip fetching failed-run log excerpts (jobs/steps are still collected) |
| `--failed-only` | off | Limit the Markdown `## Repositories` table to non-healthy repos |

## Attention levels

| Level | Meaning |
|---|---|
| `failed` | Latest workflow run completed with a non-success conclusion |
| `running` | Latest workflow run is queued or in progress |
| `unknown` | No workflow run was found |
| `healthy` | Latest workflow run completed successfully |

Reports sort repos by triage priority: failed, running, unknown, then healthy.

## Failure Intelligence (v3)

For repos whose latest run failed, the report goes beyond "CI is red" and explains what broke. This is entirely **read-only**: it only calls `GET /repos/{owner}/{repo}/actions/runs/{run_id}/jobs` and `gh run view --log-failed`. It never triggers workflows, opens issues, or writes to GitHub. Job/log fetches only happen for repos whose latest run actually failed, so healthy/running repos never trigger extra API calls.

Each failed repo gets a `failureDetails` object in `reports/workflow-health.json`:

```json
{
  "failureDetails": {
    "classification": "test_failure",
    "summary": "CI failed in job e2e / test at step Run tests.",
    "suggestedNextAction": "Inspect the failed test output and reproduce locally.",
    "failedJobs": [
      {
        "id": 123,
        "name": "e2e / test",
        "status": "completed",
        "conclusion": "failure",
        "url": "https://github.com/...",
        "startedAt": "...",
        "completedAt": "...",
        "failedSteps": [
          { "name": "Run tests", "status": "completed", "conclusion": "failure", "number": 5 }
        ]
      }
    ],
    "logExcerpt": {
      "source": "gh run view --log-failed",
      "text": "bounded excerpt..."
    }
  }
}
```

If job or log details can't be fetched (e.g. `gh` isn't installed/authenticated, or a transient API error), the script logs a warning to stderr and continues with `failedJobs: []` and/or `logExcerpt.text: null` rather than failing the whole report.

### Classification categories

Classification is deterministic and rule-based (no LLM calls). It inspects failed job/step names and the log excerpt using this precedence order:

| Order | Classification | Signals |
|---|---|---|
| 1 | `auth_permission` | "Resource not accessible by integration", permission/credential errors |
| 2 | `workflow_config` | Invalid workflow file, unrecognized expressions, missing required inputs |
| 3 | `dependency_audit` | `npm audit`, "vulnerabilities" |
| 4 | `install_failure` | `npm ERR!`, `ERESOLVE`, install/registry errors |
| 5 | `build_failure` | Build/compile/TypeScript errors |
| 6 | `test_failure` | Assertion errors, Playwright, "N failed" |
| 7 | `unknown_failure` | No signals matched |

Each category comes with a short `suggestedNextAction` string for quick triage.

### Markdown triage packet

`reports/workflow-health.md` gains a `## Failed Repos` section (in addition to the existing summary table) with one entry per failed repo:

````md
## Failed Repos

### craftyclaw248/example-repo

- Workflow: CI
- Run: https://github.com/...
- Classification: test_failure
- Failed jobs: e2e / test
- Failed steps: Run tests
- Suggested next action: Inspect the failed test output and reproduce locally.

#### Log excerpt

```text
...
```
````

Use `--failed-only` to trim the `## Repositories` table down to just the repos that need attention (the `## Failed Repos` and `## Triage Queue` sections are unaffected).

## How Hermes/Rocky should use this

Use `reports/workflow-health.md` for quick human-facing summaries and `reports/workflow-health.json` for scripted follow-up.

Good follow-up prompts:

- “Rocky, which repos failed CI?”
- “Open the latest failed run for the top repo.”
- “Summarize workflow health across my managed repos.”
- “Create Linear follow-up issues for repos with failed CI.”

## Current v3 boundary

This is intentionally not a web dashboard yet. V3 adds failure intelligence to the report generator while keeping ActionDeck CLI/report-first. A later dashboard can read the same JSON output.
