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
npm run report:health -- --config repos.config.json --reports-dir reports --per-page 1
```

| Option | Default | Purpose |
|---|---|---|
| `--config` | `repos.config.json` | Repo list to query |
| `--reports-dir` | `reports` | Output directory |
| `--per-page` | `1` | Number of recent workflow runs to request per repo |

## Attention levels

| Level | Meaning |
|---|---|
| `failed` | Latest workflow run completed with a non-success conclusion |
| `running` | Latest workflow run is queued or in progress |
| `unknown` | No workflow run was found |
| `healthy` | Latest workflow run completed successfully |

Reports sort repos by triage priority: failed, running, unknown, then healthy.

## How Hermes/Rocky should use this

Use `reports/workflow-health.md` for quick human-facing summaries and `reports/workflow-health.json` for scripted follow-up.

Good follow-up prompts:

- “Rocky, which repos failed CI?”
- “Open the latest failed run for the top repo.”
- “Summarize workflow health across my managed repos.”
- “Create Linear follow-up issues for repos with failed CI.”

## Current v2 boundary

This is intentionally not a web dashboard yet. It establishes the data model and recurring health-report loop first. A later dashboard can read the same JSON output.
