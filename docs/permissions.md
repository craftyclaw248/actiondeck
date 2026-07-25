# Permissions

ActionDeck v1 does not require any secrets or personal access tokens. All
reusable workflows only need the default `GITHUB_TOKEN` that Actions
provisions automatically, scoped to the minimum needed.

## Recommended permissions block

In consumer repos, set explicit, minimal permissions at the top of the
calling workflow (or job) rather than relying on the repository default:

```yaml
permissions:
  contents: read
```

This is enough for:

- `lint-format.yml` — checkout + read-only operations, no write access needed.
- `test-node.yml` — checkout, run tests, upload an artifact (artifact
  uploads use the built-in `actions/upload-artifact` action, which does not
  require elevated permissions beyond `contents: read`).
- `dependency-audit.yml` — checkout, run `npm audit` / `pnpm audit`, upload
  the JSON report artifact.

## Why no broader token in v1

Some CI setups grant `pull-requests: write` to post PR comments, or use a
fine-grained PAT to trigger cross-repo dispatches. ActionDeck v1
deliberately avoids both:

- No workflow in this repo writes back to the PR (no auto-comments, no
  auto-labeling).
- No workflow needs to call the GitHub API beyond what `GITHUB_TOKEN`
  covers by default (checkout, artifact upload).
- No custom secrets or PATs are created or required by this repo.

If a future version needs PR comments or cross-repo triggers (e.g. v2's
dashboard reporting workflow status), add the narrowest additional scope
at that time (e.g. `pull-requests: write`) rather than granting it
preemptively.

## Reusable workflow caller permissions

When a workflow calls a reusable workflow with `uses:`, the called
workflow runs with permissions no broader than the caller grants it. Keep
the `permissions:` block in the **caller** (consumer) workflow, not just
assumed from the repo defaults, so it's obvious and auditable what each CI
run can do.

## Artifact retention

Uploaded artifacts (coverage reports, audit JSON) use GitHub's default
retention period for the repo. Adjust `retention-days` on
`actions/upload-artifact` in the reusable workflows if a consumer repo
needs a different retention policy — do this as a follow-up input if it
becomes a real need, not preemptively.
