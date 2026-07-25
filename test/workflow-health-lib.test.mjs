import assert from 'node:assert/strict';
import { test } from 'node:test';

import {
  buildHealthSummary,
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
