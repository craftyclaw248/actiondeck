# Troubleshooting

Common issues when consuming ActionDeck's reusable workflows, and how to
fix them.

## Package manager mismatch

**Symptom:** `npm ci` fails with "not enough entries in the lockfile"/"can't
find `package-lock.json`" or similar, even though the repo uses pnpm (or
vice versa).

**Cause:** `package-manager` input doesn't match what the repo actually
uses, so the workflow tries `npm ci` against a `pnpm-lock.yaml` repo (or
`pnpm install` against an `npm`-only repo).

**Fix:** Set `package-manager: pnpm` (or `npm`) to match the lockfile
present in the repo. If a repo uses a lockfile-less setup or a different
manager entirely (e.g. yarn), use `install-command` to override the
install step directly.

## Missing scripts (`--if-present` silently does nothing)

**Symptom:** Lint/format/test step "succeeds" but clearly didn't run
anything.

**Cause:** The default commands use `--if-present`, so if `package.json`
has no `lint`, `format:check`, or `test` script, npm treats it as a no-op
success rather than a failure.

**Fix:** This is intentional so the reusable workflows don't hard-fail
repos that don't have those scripts yet. Add the missing script to
`package.json`, or override `lint-command` / `format-command` /
`test-command` with the exact command you want to run.

## Dependency audit failures

**Symptom:** `dependency-audit.yml` fails the job even though "nothing
changed."

**Cause:** A new advisory was published for an existing dependency at or
above the configured `audit-level`.

**Fix:**

1. Check the `dependency-audit-report` artifact from the failed run for
   the specific advisory/package.
2. Upgrade the affected dependency (`npm audit fix` / `pnpm audit fix` or a
   manual bump).
3. If the finding is a false positive or currently unfixable and
   acceptable, either raise `audit-level` (e.g. from `low` to `moderate`)
   or use the package manager's native ignore/override mechanism
   (`npm audit` overrides via `overrides` field, pnpm's
   `pnpm.auditConfig.ignoreCves`, etc.) in the consumer repo — do this
   deliberately and document why.

## Coverage path missing

**Symptom:** Test job succeeds but logs a warning like
`Coverage path 'coverage' was not found; skipping artifact upload.` and no
coverage artifact appears.

**Cause:** `coverage-path` was set, but the test command didn't actually
produce a report at that path (e.g. missing `--coverage` flag, or the test
runner writes to a different directory).

**Fix:** Confirm the test command includes whatever flag enables coverage
output (e.g. `--coverage` for Jest/Vitest), and that `coverage-path`
matches the actual output directory relative to `working-directory`. If no
coverage is needed, simply omit `coverage-path`.

## Reusable workflow path mistakes

**Symptom:** `uses:` reference fails with something like
"workflow was not found" or "invalid path" when calling ActionDeck.

**Cause:** GitHub reusable workflows must be referenced from
`.github/workflows/<file>.yml` in the provider repo — a path like
`reusable-workflows/lint-format.yml` is **not** a valid `uses:` target,
even though that's where ActionDeck's canonical templates live for
readability.

**Fix:** Always reference the `.github/workflows/` copies, e.g.:

```yaml
uses: craftyclaw248/actiondeck/.github/workflows/lint-format.yml@main
```

Not:

```yaml
uses: craftyclaw248/actiondeck/reusable-workflows/lint-format.yml@main  # invalid
```

See `docs/consuming-workflows.md` for why both copies exist.

## Permissions errors

**Symptom:** A step fails with a 403 or "Resource not accessible by
integration" error.

**Cause:** The consumer workflow's `permissions:` block is more
restrictive than the reusable workflow needs (or defaults are locked down
at the org level), or the reusable workflow was changed to need a new
permission that the caller hasn't granted.

**Fix:** Confirm the caller workflow sets at least `contents: read` (see
`docs/permissions.md`). ActionDeck's v1 workflows don't need anything
beyond that; if you see permission errors, check for org-level default
token restrictions before adding new scopes.
