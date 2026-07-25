import assert from 'node:assert/strict';
import { test } from 'node:test';

import {
  buildFailureDetails,
  buildHealthSummary,
  buildLogExcerpt,
  classifyFailure,
  normalizeFailedJobs,
  renderMarkdownReport,
  toAttentionLevel,
} from '../src/workflow-health-lib.mjs';

const repos = [
  { owner: 'craftyclaw248', name: 'actiondeck', fullName: 'craftyclaw248/actiondeck' },
  { owner: 'craftyclaw248', name: 'formflight-playwright-lab', fullName: 'craftyclaw248/formflight-playwright-lab' },
  { owner: 'craftyclaw248', name: 'broken-demo', fullName: 'craftyclaw248/broken-demo' },
];

const runsByRepo = new Map([
  [
    'craftyclaw248/actiondeck',
    [
      {
        id: 101,
        name: 'Validate ActionDeck',
        status: 'completed',
        conclusion: 'success',
        html_url: 'https://github.example/actiondeck/runs/101',
        run_started_at: '2026-07-25T01:00:00Z',
        updated_at: '2026-07-25T01:01:00Z',
        head_branch: 'main',
        event: 'push',
      },
    ],
  ],
  [
    'craftyclaw248/formflight-playwright-lab',
    [
      {
        id: 202,
        name: 'CI',
        status: 'in_progress',
        conclusion: null,
        html_url: 'https://github.example/formflight/runs/202',
        run_started_at: '2026-07-25T01:02:00Z',
        updated_at: '2026-07-25T01:03:00Z',
        head_branch: 'main',
        event: 'push',
      },
    ],
  ],
  [
    'craftyclaw248/broken-demo',
    [
      {
        id: 303,
        name: 'CI',
        status: 'completed',
        conclusion: 'failure',
        html_url: 'https://github.example/broken/runs/303',
        run_started_at: '2026-07-25T00:55:00Z',
        updated_at: '2026-07-25T00:57:00Z',
        head_branch: 'main',
        event: 'push',
      },
    ],
  ],
]);

test('maps workflow state to attention levels', () => {
  assert.equal(toAttentionLevel({ status: 'completed', conclusion: 'success' }), 'healthy');
  assert.equal(toAttentionLevel({ status: 'completed', conclusion: 'failure' }), 'failed');
  assert.equal(toAttentionLevel({ status: 'in_progress', conclusion: null }), 'running');
  assert.equal(toAttentionLevel(null), 'unknown');
});

test('builds health summary with failed and running repos prioritized', () => {
  const summary = buildHealthSummary({
    generatedAt: '2026-07-25T01:05:00Z',
    repos,
    runsByRepo,
  });

  assert.equal(summary.generatedAt, '2026-07-25T01:05:00Z');
  assert.deepEqual(summary.totals, {
    repos: 3,
    healthy: 1,
    failed: 1,
    running: 1,
    unknown: 0,
  });
  assert.deepEqual(
    summary.repositories.map((repo) => repo.fullName),
    ['craftyclaw248/broken-demo', 'craftyclaw248/formflight-playwright-lab', 'craftyclaw248/actiondeck'],
  );
  assert.equal(summary.repositories[0].attention, 'failed');
  assert.equal(summary.repositories[0].latestRun.id, 303);
});

test('renders markdown report for Hermes-readable triage', () => {
  const summary = buildHealthSummary({
    generatedAt: '2026-07-25T01:05:00Z',
    repos,
    runsByRepo,
  });

  const markdown = renderMarkdownReport(summary);

  assert.match(markdown, /^# ActionDeck Workflow Health/m);
  assert.match(markdown, /Needs attention: 1 failed, 1 running, 0 unknown/);
  assert.match(markdown, /\| ❌ failed \| craftyclaw248\/broken-demo \| CI \| failure \|/);
  assert.match(markdown, /\| ✅ healthy \| craftyclaw248\/actiondeck \| Validate ActionDeck \| success \|/);
});

// --- v3: Failure Intelligence ---

const rawJobsPayloadWithMixedResults = [
  {
    id: 1,
    name: 'lint / lint',
    status: 'completed',
    conclusion: 'success',
    html_url: 'https://github.example/broken/jobs/1',
    started_at: '2026-07-25T00:55:00Z',
    completed_at: '2026-07-25T00:55:30Z',
    steps: [
      { name: 'Run lint', status: 'completed', conclusion: 'success', number: 1 },
    ],
  },
  {
    id: 2,
    name: 'e2e / test',
    status: 'completed',
    conclusion: 'failure',
    html_url: 'https://github.example/broken/jobs/2',
    started_at: '2026-07-25T00:55:00Z',
    completed_at: '2026-07-25T00:57:00Z',
    steps: [
      { name: 'Checkout', status: 'completed', conclusion: 'success', number: 1 },
      { name: 'Install deps', status: 'completed', conclusion: 'success', number: 2 },
      { name: 'Run tests', status: 'completed', conclusion: 'failure', number: 3 },
      { name: 'Upload artifacts', status: 'completed', conclusion: 'skipped', number: 4 },
    ],
  },
];

test('normalizeFailedJobs only returns failed jobs with their failed steps', () => {
  const failedJobs = normalizeFailedJobs(rawJobsPayloadWithMixedResults);

  assert.equal(failedJobs.length, 1);
  assert.deepEqual(failedJobs[0], {
    id: 2,
    name: 'e2e / test',
    status: 'completed',
    conclusion: 'failure',
    url: 'https://github.example/broken/jobs/2',
    startedAt: '2026-07-25T00:55:00Z',
    completedAt: '2026-07-25T00:57:00Z',
    failedSteps: [
      { name: 'Run tests', status: 'completed', conclusion: 'failure', number: 3 },
    ],
  });
});

test('normalizeFailedJobs handles missing/empty job payloads gracefully', () => {
  assert.deepEqual(normalizeFailedJobs(null), []);
  assert.deepEqual(normalizeFailedJobs(undefined), []);
  assert.deepEqual(normalizeFailedJobs([]), []);
  assert.deepEqual(
    normalizeFailedJobs([{ id: 9, name: 'no-steps', status: 'completed', conclusion: 'failure' }])[0].failedSteps,
    [],
  );
});

test('buildLogExcerpt bounds output length and keeps useful marker lines', () => {
  const noisyLines = Array.from({ length: 500 }, (_, i) => `noise line ${i}`);
  const text = [
    ...noisyLines.slice(0, 200),
    'Running tests...',
    'AssertionError: expected true to be false',
    '    at Object.<anonymous> (test.js:10:5)',
    ...noisyLines.slice(200),
  ].join('\n');

  const excerpt = buildLogExcerpt(text, { maxChars: 500 });

  assert.ok(excerpt.length <= 500);
  assert.match(excerpt, /AssertionError/);
});

test('buildLogExcerpt falls back to a tail excerpt when no markers are found', () => {
  const text = Array.from({ length: 100 }, (_, i) => `plain log line ${i}`).join('\n');
  const excerpt = buildLogExcerpt(text, { maxChars: 200 });

  assert.ok(excerpt.length <= 200);
  assert.match(excerpt, /plain log line 99/);
});

test('buildLogExcerpt returns empty string for empty/null input', () => {
  assert.equal(buildLogExcerpt(''), '');
  assert.equal(buildLogExcerpt(null), '');
  assert.equal(buildLogExcerpt(undefined), '');
});

test('classifyFailure detects auth/permission errors with highest precedence', () => {
  const result = classifyFailure({
    failedJobs: [{ name: 'deploy', failedSteps: [{ name: 'Publish' }] }],
    logText: 'Error: Resource not accessible by integration',
  });
  assert.equal(result.classification, 'auth_permission');
  assert.ok(result.suggestedNextAction.length > 0);
});

test('classifyFailure detects workflow config errors', () => {
  const result = classifyFailure({
    failedJobs: [{ name: 'ci', failedSteps: [{ name: 'Invalid workflow file' }] }],
    logText: "Unrecognized named-value: 'inputs'. Invalid workflow file",
  });
  assert.equal(result.classification, 'workflow_config');
});

test('classifyFailure detects dependency audit/vulnerability signals', () => {
  const result = classifyFailure({
    failedJobs: [{ name: 'audit', failedSteps: [{ name: 'npm audit' }] }],
    logText: 'found 3 vulnerabilities (1 moderate, 2 high)\nrun `npm audit fix`',
  });
  assert.equal(result.classification, 'dependency_audit');
});

test('classifyFailure detects install failures', () => {
  const result = classifyFailure({
    failedJobs: [{ name: 'setup', failedSteps: [{ name: 'Install dependencies' }] }],
    logText: 'npm ERR! code ERESOLVE\nnpm ERR! Could not resolve dependency',
  });
  assert.equal(result.classification, 'install_failure');
});

test('classifyFailure detects build/compile failures', () => {
  const result = classifyFailure({
    failedJobs: [{ name: 'build', failedSteps: [{ name: 'Build' }] }],
    logText: 'TypeScript error TS2322: Type build failed to compile',
  });
  assert.equal(result.classification, 'build_failure');
});

test('classifyFailure detects test failures including Playwright', () => {
  const result = classifyFailure({
    failedJobs: [{ name: 'e2e / test', failedSteps: [{ name: 'Run tests' }] }],
    logText: 'Playwright Test failed\n1 failed\nAssertionError: expected true to be false',
  });
  assert.equal(result.classification, 'test_failure');
});

test('classifyFailure falls back to unknown_failure when no signals match', () => {
  const result = classifyFailure({ failedJobs: [], logText: '' });
  assert.equal(result.classification, 'unknown_failure');
  assert.ok(result.suggestedNextAction.length > 0);
});

test('buildFailureDetails composes classification, failed jobs, and log excerpt', () => {
  const failedJobs = normalizeFailedJobs(rawJobsPayloadWithMixedResults);
  const details = buildFailureDetails({
    failedJobs,
    logText: 'Playwright Test failed\nAssertionError: expected true to be false',
    logSource: 'gh run view --log-failed',
  });

  assert.equal(details.classification, 'test_failure');
  assert.equal(details.failedJobs.length, 1);
  assert.equal(details.failedJobs[0].name, 'e2e / test');
  assert.equal(details.logExcerpt.source, 'gh run view --log-failed');
  assert.match(details.logExcerpt.text, /AssertionError/);
  assert.match(details.summary, /e2e \/ test/);
  assert.match(details.summary, /Run tests/);
});

test('buildFailureDetails handles missing job/log details gracefully', () => {
  const details = buildFailureDetails({ failedJobs: [], logText: null, logSource: null });

  assert.equal(details.classification, 'unknown_failure');
  assert.deepEqual(details.failedJobs, []);
  assert.equal(details.logExcerpt.text, null);
  assert.ok(typeof details.summary === 'string' && details.summary.length > 0);
});

test('buildHealthSummary attaches failureDetails only to failed repos when failure data is supplied', () => {
  const failureDataByRunId = new Map([
    [
      303,
      {
        jobs: rawJobsPayloadWithMixedResults,
        log: { text: 'Playwright Test failed\nAssertionError: expected true to be false', source: 'gh run view --log-failed' },
      },
    ],
  ]);

  const summary = buildHealthSummary({
    generatedAt: '2026-07-25T01:05:00Z',
    repos,
    runsByRepo,
    failureDataByRunId,
  });

  const brokenRepo = summary.repositories.find((repo) => repo.fullName === 'craftyclaw248/broken-demo');
  const healthyRepo = summary.repositories.find((repo) => repo.fullName === 'craftyclaw248/actiondeck');
  const runningRepo = summary.repositories.find((repo) => repo.fullName === 'craftyclaw248/formflight-playwright-lab');

  assert.ok(brokenRepo.failureDetails);
  assert.equal(brokenRepo.failureDetails.classification, 'test_failure');
  assert.equal(healthyRepo.failureDetails, undefined);
  assert.equal(runningRepo.failureDetails, undefined);
});

test('buildHealthSummary still works when failureDataByRunId is omitted (v2 behavior preserved)', () => {
  const summary = buildHealthSummary({
    generatedAt: '2026-07-25T01:05:00Z',
    repos,
    runsByRepo,
  });

  assert.deepEqual(summary.totals, {
    repos: 3,
    healthy: 1,
    failed: 1,
    running: 1,
    unknown: 0,
  });
  const brokenRepo = summary.repositories.find((repo) => repo.fullName === 'craftyclaw248/broken-demo');
  assert.equal(brokenRepo.failureDetails, undefined);
});

test('renderMarkdownReport includes a Failed Repos triage section with log excerpt', () => {
  const failureDataByRunId = new Map([
    [
      303,
      {
        jobs: rawJobsPayloadWithMixedResults,
        log: { text: 'Playwright Test failed\nAssertionError: expected true to be false', source: 'gh run view --log-failed' },
      },
    ],
  ]);

  const summary = buildHealthSummary({
    generatedAt: '2026-07-25T01:05:00Z',
    repos,
    runsByRepo,
    failureDataByRunId,
  });

  const markdown = renderMarkdownReport(summary);

  assert.match(markdown, /## Failed Repos/);
  assert.match(markdown, /### craftyclaw248\/broken-demo/);
  assert.match(markdown, /Classification: test_failure/);
  assert.match(markdown, /Failed jobs: e2e \/ test/);
  assert.match(markdown, /Failed steps: Run tests/);
  assert.match(markdown, /Suggested next action:/);
  assert.match(markdown, /```text/);
  assert.match(markdown, /AssertionError/);
});

test('renderMarkdownReport handles a failed repo with no failureDetails gracefully', () => {
  const summary = buildHealthSummary({
    generatedAt: '2026-07-25T01:05:00Z',
    repos,
    runsByRepo,
  });

  const markdown = renderMarkdownReport(summary);

  assert.match(markdown, /## Failed Repos/);
  assert.match(markdown, /### craftyclaw248\/broken-demo/);
  assert.doesNotMatch(markdown, /Classification: undefined/);
});

test('renderMarkdownReport with failedOnly option limits the repository table to non-healthy repos', () => {
  const summary = buildHealthSummary({
    generatedAt: '2026-07-25T01:05:00Z',
    repos,
    runsByRepo,
  });

  const markdown = renderMarkdownReport(summary, { failedOnly: true });

  assert.doesNotMatch(markdown, /craftyclaw248\/actiondeck/);
  assert.match(markdown, /craftyclaw248\/broken-demo/);
  assert.match(markdown, /craftyclaw248\/formflight-playwright-lab/);
});
