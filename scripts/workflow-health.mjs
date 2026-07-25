#!/usr/bin/env node
import { execFileSync } from 'node:child_process';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import path from 'node:path';
import process from 'node:process';

import { buildHealthSummary, normalizeRepo, renderMarkdownReport } from '../src/workflow-health-lib.mjs';

const DEFAULT_CONFIG_PATH = 'repos.config.json';
const DEFAULT_REPORTS_DIR = 'reports';

function parseArgs(argv) {
  const options = {
    configPath: DEFAULT_CONFIG_PATH,
    reportsDir: DEFAULT_REPORTS_DIR,
    perPage: 1,
  };

  for (let i = 0; i < argv.length; i += 1) {
    const arg = argv[i];
    if (arg === '--config') {
      options.configPath = argv[++i];
    } else if (arg === '--reports-dir') {
      options.reportsDir = argv[++i];
    } else if (arg === '--per-page') {
      options.perPage = Number.parseInt(argv[++i], 10);
    } else if (arg === '--help' || arg === '-h') {
      options.help = true;
    } else {
      throw new Error(`Unknown argument: ${arg}`);
    }
  }

  if (!Number.isInteger(options.perPage) || options.perPage < 1 || options.perPage > 100) {
    throw new Error('--per-page must be an integer between 1 and 100');
  }

  return options;
}

function printHelp() {
  console.log(`Usage: npm run report:health -- [options]

Options:
  --config <path>       Repo config file. Default: repos.config.json
  --reports-dir <path>  Output directory. Default: reports
  --per-page <number>   Workflow runs to request per repo. Default: 1
`);
}

async function readConfig(configPath) {
  const raw = await readFile(configPath, 'utf8');
  const config = JSON.parse(raw);

  if (!Array.isArray(config.repos) || config.repos.length === 0) {
    throw new Error(`${configPath} must contain a non-empty "repos" array`);
  }

  return {
    repos: config.repos.map(normalizeRepo),
  };
}

function getGitHubToken() {
  if (process.env.GITHUB_TOKEN) {
    return process.env.GITHUB_TOKEN;
  }

  try {
    return execFileSync('gh', ['auth', 'token'], {
      encoding: 'utf8',
      stdio: ['ignore', 'pipe', 'ignore'],
    }).trim();
  } catch {
    return null;
  }
}

async function fetchLatestRuns({ repo, token, perPage }) {
  const response = await fetch(`https://api.github.com/repos/${repo.fullName}/actions/runs?per_page=${perPage}`, {
    headers: {
      Accept: 'application/vnd.github+json',
      'X-GitHub-Api-Version': '2022-11-28',
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
    },
  });

  if (!response.ok) {
    const body = await response.text();
    throw new Error(`GitHub API request failed for ${repo.fullName}: ${response.status} ${response.statusText} ${body}`);
  }

  const payload = await response.json();
  return payload.workflow_runs ?? [];
}

async function main() {
  const options = parseArgs(process.argv.slice(2));
  if (options.help) {
    printHelp();
    return;
  }

  const { repos } = await readConfig(options.configPath);
  const token = getGitHubToken();
  const runsByRepo = new Map();

  for (const repo of repos) {
    const runs = await fetchLatestRuns({ repo, token, perPage: options.perPage });
    runsByRepo.set(repo.fullName, runs);
  }

  const summary = buildHealthSummary({ repos, runsByRepo });
  const markdown = renderMarkdownReport(summary);

  await mkdir(options.reportsDir, { recursive: true });
  const jsonPath = path.join(options.reportsDir, 'workflow-health.json');
  const markdownPath = path.join(options.reportsDir, 'workflow-health.md');

  await writeFile(jsonPath, `${JSON.stringify(summary, null, 2)}\n`);
  await writeFile(markdownPath, markdown);

  console.log(`Wrote ${jsonPath}`);
  console.log(`Wrote ${markdownPath}`);
  console.log(`Needs attention: ${summary.totals.failed} failed, ${summary.totals.running} running, ${summary.totals.unknown} unknown`);
}

main().catch((error) => {
  console.error(error.message);
  process.exit(1);
});
