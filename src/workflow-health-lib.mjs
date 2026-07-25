const ATTENTION_ORDER = {
  failed: 0,
  running: 1,
  unknown: 2,
  healthy: 3,
};

const STATUS_ICON = {
  failed: '❌',
  running: '🟡',
  unknown: '⚪',
  healthy: '✅',
};

export function toAttentionLevel(run) {
  if (!run) {
    return 'unknown';
  }

  if (run.status !== 'completed') {
    return 'running';
  }

  if (run.conclusion === 'success') {
    return 'healthy';
  }

  return 'failed';
}

export function normalizeRepo(repo) {
  if (typeof repo === 'string') {
    const [owner, name] = repo.split('/');
    if (!owner || !name) {
      throw new Error(`Invalid repo string '${repo}'. Expected owner/name.`);
    }
    return { owner, name, fullName: `${owner}/${name}` };
  }

  if (repo?.fullName) {
    const [owner, name] = repo.fullName.split('/');
    return { ...repo, owner: repo.owner ?? owner, name: repo.name ?? name };
  }

  if (repo?.owner && repo?.name) {
    return { ...repo, fullName: `${repo.owner}/${repo.name}` };
  }

  throw new Error(`Invalid repo config: ${JSON.stringify(repo)}`);
}

export function summarizeRun(run) {
  if (!run) {
    return null;
  }

  return {
    id: run.id,
    name: run.name ?? run.workflow_name ?? 'Unknown workflow',
    status: run.status ?? 'unknown',
    conclusion: run.conclusion ?? null,
    url: run.html_url ?? run.url ?? null,
    startedAt: run.run_started_at ?? run.created_at ?? null,
    updatedAt: run.updated_at ?? null,
    branch: run.head_branch ?? null,
    event: run.event ?? null,
  };
}

export function buildHealthSummary({ generatedAt = new Date().toISOString(), repos, runsByRepo, failureDataByRunId, logExcerptMaxChars = 12000 }) {
  const normalizedRepos = repos.map(normalizeRepo);
  const repositories = normalizedRepos.map((repo) => {
    const runs = runsByRepo.get(repo.fullName) ?? [];
    const latestRun = summarizeRun(runs[0]);
    const attention = toAttentionLevel(latestRun);

    const repoEntry = {
      fullName: repo.fullName,
      owner: repo.owner,
      name: repo.name,
      description: repo.description ?? null,
      actionsUrl: `https://github.com/${repo.fullName}/actions`,
      attention,
      latestRun,
    };

    if (attention === 'failed' && latestRun && failureDataByRunId) {
      const failureData = failureDataByRunId.get(latestRun.id);
      if (failureData) {
        const failedJobs = normalizeFailedJobs(failureData.jobs);
        repoEntry.failureDetails = buildFailureDetails({
          failedJobs,
          logText: failureData.log?.text ?? null,
          logSource: failureData.log?.source ?? null,
          maxChars: logExcerptMaxChars,
        });
      }
    }

    return repoEntry;
  });

  repositories.sort((a, b) => {
    const byAttention = ATTENTION_ORDER[a.attention] - ATTENTION_ORDER[b.attention];
    if (byAttention !== 0) {
      return byAttention;
    }

    const aTime = a.latestRun?.updatedAt ?? '';
    const bTime = b.latestRun?.updatedAt ?? '';
    return bTime.localeCompare(aTime) || a.fullName.localeCompare(b.fullName);
  });

  const totals = {
    repos: repositories.length,
    healthy: 0,
    failed: 0,
    running: 0,
    unknown: 0,
  };

  for (const repo of repositories) {
    totals[repo.attention] += 1;
  }

  return {
    generatedAt,
    totals,
    repositories,
  };
}

// --- v3: Failure Intelligence ---

const DEFAULT_LOG_MARKERS = [
  'Error:',
  'FAILED',
  'AssertionError',
  'Traceback',
  'npm ERR!',
  'ERR!',
  'Playwright',
  'Resource not accessible by integration',
  'permission',
  'audit',
  'vulnerabilities',
];

const UNKNOWN_FAILURE_ACTION = 'Open the failed run in GitHub Actions and inspect the full log for details.';

const FAILURE_CLASSIFIERS = [
  {
    classification: 'auth_permission',
    suggestedNextAction: 'Check the workflow permissions block and token/PAT scopes, then re-run.',
    pattern: /resource not accessible by integration|not authorized|bad credentials|permission denied|requires (the )?[\w-]+ permission|403 forbidden/i,
  },
  {
    classification: 'workflow_config',
    suggestedNextAction: 'Fix the workflow YAML (inputs, expressions, or job/step config) and validate with actionlint.',
    pattern: /invalid workflow file|unrecognized named-value|unexpected value|input required and not supplied|invalid input|workflow is not valid/i,
  },
  {
    classification: 'dependency_audit',
    suggestedNextAction: 'Review `npm audit` findings and patch or override the vulnerable dependencies.',
    pattern: /vulnerabilit|npm audit|audit fix/i,
  },
  {
    classification: 'install_failure',
    suggestedNextAction: 'Inspect the dependency install step and resolve version conflicts or registry/network issues.',
    pattern: /npm err!|eresolve|could not resolve dependency|yarn error|pip install failed|installation failed/i,
  },
  {
    classification: 'build_failure',
    suggestedNextAction: 'Inspect the build/compile output and fix the reported type or compilation errors.',
    pattern: /build failed|ts\d{4}|typescript error|compil(e|ation) (error|failed)|webpack.*error/i,
  },
  {
    classification: 'test_failure',
    suggestedNextAction: 'Inspect the failed test output and reproduce locally.',
    pattern: /assertionerror|traceback|playwright|\d+ failed|test failed|failing tests?/i,
  },
];

function escapeRegExp(value) {
  return value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

/**
 * Normalizes a raw GitHub Actions jobs API payload into the subset of failed
 * jobs/steps needed for failure intelligence. Returns [] for any missing or
 * empty payload so callers never need to fetch job details for healthy runs.
 */
export function normalizeFailedJobs(jobsPayload) {
  if (!Array.isArray(jobsPayload)) {
    return [];
  }

  return jobsPayload
    .filter((job) => job?.conclusion === 'failure')
    .map((job) => ({
      id: job.id,
      name: job.name ?? 'Unknown job',
      status: job.status ?? 'unknown',
      conclusion: job.conclusion ?? null,
      url: job.html_url ?? job.url ?? null,
      startedAt: job.started_at ?? null,
      completedAt: job.completed_at ?? null,
      failedSteps: (Array.isArray(job.steps) ? job.steps : [])
        .filter((step) => step?.conclusion === 'failure')
        .map((step) => ({
          name: step.name ?? 'Unknown step',
          status: step.status ?? 'unknown',
          conclusion: step.conclusion ?? null,
          number: step.number ?? null,
        })),
    }));
}

/**
 * Bounds a raw log to at most `maxChars` characters, preferring context
 * around known failure markers. Falls back to a tail excerpt when no
 * markers are found so the excerpt still shows the most recent output.
 */
export function buildLogExcerpt(rawText, { maxChars = 12000, markers = DEFAULT_LOG_MARKERS } = {}) {
  if (!rawText) {
    return '';
  }

  const lines = rawText.split('\n');
  const markerRegexes = markers.map((marker) => new RegExp(escapeRegExp(marker), 'i'));
  const contextBefore = 3;
  const contextAfter = 5;
  const included = new Set();

  lines.forEach((line, index) => {
    if (markerRegexes.some((regex) => regex.test(line))) {
      for (let i = Math.max(0, index - contextBefore); i <= Math.min(lines.length - 1, index + contextAfter); i += 1) {
        included.add(i);
      }
    }
  });

  const excerptLines = included.size > 0 ? [...included].sort((a, b) => a - b).map((i) => lines[i]) : lines;
  const excerpt = excerptLines.join('\n');

  return excerpt.length > maxChars ? excerpt.slice(-maxChars) : excerpt;
}

/**
 * Deterministic, rule-based failure classification (no LLM). Inspects
 * failed job/step names and log excerpt text using a fixed precedence order:
 * auth/permission > workflow config > dependency audit > install > build > test > unknown.
 */
export function classifyFailure({ failedJobs = [], logText = '' } = {}) {
  const jobsText = failedJobs
    .map((job) => [job.name, ...(job.failedSteps ?? []).map((step) => step.name)].filter(Boolean).join(' '))
    .join(' ');
  const haystack = `${jobsText}\n${logText ?? ''}`;

  for (const classifier of FAILURE_CLASSIFIERS) {
    if (classifier.pattern.test(haystack)) {
      return { classification: classifier.classification, suggestedNextAction: classifier.suggestedNextAction };
    }
  }

  return { classification: 'unknown_failure', suggestedNextAction: UNKNOWN_FAILURE_ACTION };
}

/**
 * Composes classification, normalized failed jobs, and a bounded log excerpt
 * into the `failureDetails` object attached to failed repos.
 */
export function buildFailureDetails({ failedJobs = [], logText = null, logSource = null, maxChars = 12000 } = {}) {
  const { classification, suggestedNextAction } = classifyFailure({ failedJobs, logText: logText ?? '' });
  const jobNames = failedJobs.map((job) => job.name).filter(Boolean);
  const stepNames = failedJobs.flatMap((job) => (job.failedSteps ?? []).map((step) => step.name)).filter(Boolean);

  let summary;
  if (jobNames.length > 0) {
    summary = `CI failed in job ${jobNames.join(', ')}${stepNames.length > 0 ? ` at step ${stepNames.join(', ')}.` : '.'}`;
  } else {
    summary = 'CI failed but no failed job details were available.';
  }

  return {
    classification,
    summary,
    suggestedNextAction,
    failedJobs,
    logExcerpt: {
      source: logSource,
      text: logText ? buildLogExcerpt(logText, { maxChars }) : null,
    },
  };
}

function escapeMarkdownCell(value) {
  if (value === null || value === undefined || value === '') {
    return '—';
  }
  return String(value).replaceAll('|', '\\|').replaceAll('\n', ' ');
}

export function renderMarkdownReport(summary, { failedOnly = false } = {}) {
  const needsAttention = summary.totals.failed + summary.totals.running + summary.totals.unknown;
  const lines = [
    '# ActionDeck Workflow Health',
    '',
    `Generated: ${summary.generatedAt}`,
    '',
    `Repos checked: ${summary.totals.repos}`,
    `Needs attention: ${summary.totals.failed} failed, ${summary.totals.running} running, ${summary.totals.unknown} unknown`,
    `Healthy: ${summary.totals.healthy}`,
    '',
  ];

  if (needsAttention > 0) {
    lines.push('## Triage Queue', '');
    for (const repo of summary.repositories.filter((item) => item.attention !== 'healthy')) {
      const run = repo.latestRun;
      lines.push(
        `- ${STATUS_ICON[repo.attention]} **${repo.fullName}** — ${repo.attention}` +
          (run ? `, latest workflow [${run.name}](${run.url ?? repo.actionsUrl}) is ${run.conclusion ?? run.status}` : ', no workflow runs found'),
      );
    }
    lines.push('');
  }

  const failedRepos = summary.repositories.filter((item) => item.attention === 'failed');
  if (failedRepos.length > 0) {
    lines.push('## Failed Repos', '');
    for (const repo of failedRepos) {
      const run = repo.latestRun;
      const details = repo.failureDetails;
      const jobNames = details?.failedJobs?.map((job) => job.name).filter(Boolean) ?? [];
      const stepNames = details?.failedJobs?.flatMap((job) => (job.failedSteps ?? []).map((step) => step.name)).filter(Boolean) ?? [];

      lines.push(
        `### ${repo.fullName}`,
        '',
        `- Workflow: ${escapeMarkdownCell(run?.name)}`,
        `- Run: ${run?.url ?? repo.actionsUrl}`,
        `- Classification: ${details?.classification ?? 'unknown_failure'}`,
        `- Failed jobs: ${jobNames.length > 0 ? jobNames.join(', ') : '—'}`,
        `- Failed steps: ${stepNames.length > 0 ? stepNames.join(', ') : '—'}`,
        `- Suggested next action: ${details?.suggestedNextAction ?? UNKNOWN_FAILURE_ACTION}`,
        '',
      );

      if (details?.logExcerpt?.text) {
        lines.push('#### Log excerpt', '', '```text', details.logExcerpt.text, '```', '');
      }
    }
  }

  const tableRepos = failedOnly ? summary.repositories.filter((item) => item.attention !== 'healthy') : summary.repositories;

  lines.push('## Repositories', '');
  lines.push('| Status | Repository | Latest workflow | Conclusion | Updated | Link |');
  lines.push('|---|---|---|---|---|---|');

  for (const repo of tableRepos) {
    const run = repo.latestRun;
    const link = run?.url ?? repo.actionsUrl;
    lines.push(
      `| ${STATUS_ICON[repo.attention]} ${repo.attention} | ${escapeMarkdownCell(repo.fullName)} | ${escapeMarkdownCell(run?.name)} | ${escapeMarkdownCell(run?.conclusion ?? run?.status)} | ${escapeMarkdownCell(run?.updatedAt)} | [Actions](${link}) |`,
    );
  }

  lines.push('', '---', '', 'Generated by `npm run report:health`.');
  return `${lines.join('\n')}\n`;
}
