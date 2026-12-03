import assert from 'node:assert/strict';
import { execFileSync, spawnSync } from 'node:child_process';
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { parse } from 'yaml';

const workflow = parse(readFileSync(new URL('../.github/workflows/delivery.yml', import.meta.url), 'utf8'));
const steps = workflow.jobs.delivery.steps;
const source = 'a'.repeat(40);
const baseline = 'b'.repeat(40);
const branch = 'delivery/release-1';
const pull = {
  number: 12, state: 'open', merged: false,
  body: `<!-- delivery-source:${source} delivery-deploy:${baseline} -->`,
  html_url: 'https://github.com/owner/repo/pull/12', base: { ref: 'deploy' },
  head: { ref: branch, sha: 'abc', repo: { full_name: 'owner/repo' } },
};

const mockGh = `#!/usr/bin/env node
const fs = require('fs');
const config = JSON.parse(fs.readFileSync(process.env.MOCK_CONFIG));
const args = process.argv.slice(2);
const path = args.find(arg => arg.startsWith('repos/owner/repo/')).slice('repos/owner/repo/'.length);
const method = args.includes('POST') ? 'POST' : 'GET';
const body = args.includes('--input') ? JSON.parse(fs.readFileSync(0, 'utf8')) : null;
fs.appendFileSync(process.env.MOCK_LOG, JSON.stringify({method, path, body}) + '\\n');
if (config.failPath === path) { console.error('gh: unavailable (HTTP 503)'); process.exit(1); }
let result;
if (path === 'branches/main') result = {commit: {sha: '${source}'}};
else if (path === 'branches/deploy') result = {commit: {sha: '${baseline}'}};
else if (path === 'branches/${branch}') result = {commit: {sha: config.head || 'abc'}};
else if (path === 'pulls' && method === 'GET') result = [config.prs || []];
else if (path === 'git/ref/heads/${branch}') {
  if (!config.exists && !fs.existsSync(process.env.MOCK_REF)) { console.error('gh: Not Found (HTTP 404)'); process.exit(1); }
  result = {object: {sha: '${source}'}};
} else if (path === 'git/refs' && method === 'POST') {
  fs.writeFileSync(process.env.MOCK_REF, 'created'); result = {};
} else if (path === 'pulls' && method === 'POST') result = {number: 13, html_url: 'https://github.com/owner/repo/pull/13'};
else if (path === 'pulls/12') result = config.delivery;
else if (/^pulls\\/(12|13)\\/copilot-code-review$/.test(path)) {
  if (config.reviewError) { console.error('gh: unavailable (HTTP 422)'); process.exit(1); }
  result = {state: 'PENDING'};
} else if (path === 'compare/main...${branch}') result = {ahead_by: config.ahead ?? 1};
else if (path === 'compare/${source}...abc?per_page=100&page=1') result = {status: config.status || 'ahead', commits: config.deliveryCommits || []};
else if (path === 'compare/${source}...${baseline}?per_page=100&page=1') result = {status: 'diverged', commits: config.deployCommits || []};
else if (path.startsWith('pulls/12/reviews?')) result = [[{user: {login: 'Copilot'}, state: 'COMMENTED', html_url: 'review-url'}]];
else if (path.startsWith('pulls/12/comments?')) result = [[{user: {login: 'Copilot'}, html_url: 'comment-url'}]];
else { console.error('Unexpected ' + method + ' ' + path); process.exit(1); }
const jq = args.indexOf('--jq');
if (jq >= 0) {
  const field = args[jq + 1].split('.').filter(Boolean);
  for (const part of field) result = result[part];
  process.stdout.write(String(result) + '\\n');
} else process.stdout.write(JSON.stringify(result) + '\\n');
`;

function fixture(config = {}, overrides = {}) {
  const dir = mkdtempSync(join(tmpdir(), 'delivery-test-'));
  writeFileSync(join(dir, 'gh'), mockGh, { mode: 0o755 });
  writeFileSync(join(dir, 'config'), JSON.stringify({ delivery: pull, ...config }));
  const env = {
    ...process.env, PATH: `${dir}:${process.env.PATH}`, MOCK_CONFIG: join(dir, 'config'),
    MOCK_LOG: join(dir, 'log'), MOCK_REF: join(dir, 'ref'), RUNNER_TEMP: dir,
    GITHUB_OUTPUT: join(dir, 'output'), GITHUB_STEP_SUMMARY: join(dir, 'summary'),
    GITHUB_REPOSITORY: 'owner/repo', WORKFLOW_REF: 'refs/heads/main',
    DELIVERY_PHASE: 'prepare', DELIVERY_NAME: 'release-1', DELIVERY_DESCRIPTION: 'Release',
    DELIVERY_PR: '', BRANCH: branch, MAIN_SHA: source, DEPLOY_SHA: baseline, CREATED_PR: '',
    ...overrides,
  };
  writeFileSync(env.GITHUB_OUTPUT, '');
  writeFileSync(env.GITHUB_STEP_SUMMARY, '');
  writeFileSync(env.MOCK_LOG, '');
  return {
    run(name, extra = {}) {
      const step = steps.find((item) => item.name === name);
      assert.ok(step, `Missing step ${name}`);
      return spawnSync('bash', ['--noprofile', '--norc', '-e', '-o', 'pipefail', '-c', step.run], {
        env: { ...env, ...extra }, encoding: 'utf8',
      });
    },
    calls: () => readFileSync(env.MOCK_LOG, 'utf8').trim().split('\n').filter(Boolean).map(JSON.parse),
    output: () => readFileSync(env.GITHUB_OUTPUT, 'utf8'),
    summary: () => readFileSync(env.GITHUB_STEP_SUMMARY, 'utf8'),
    clean: () => rmSync(dir, { recursive: true, force: true }),
  };
}

function ok(result) {
  assert.equal(result.status, 0, `${result.stdout}\n${result.stderr}`);
}

test('workflow is manual, serialized, and protects main dispatch', () => {
  assert.ok(workflow.on.workflow_dispatch);
  assert.equal(workflow.concurrency.group, 'delivery');
  assert.equal(workflow.concurrency['cancel-in-progress'], false);
  assert.deepEqual(workflow.permissions, { contents: 'write', 'pull-requests': 'write' });
  assert.equal(workflow.jobs.delivery.defaults.run.shell, 'bash');
  assert.ok(!steps.some((step) => step.uses || step.run?.includes('delivery.mjs')));
  for (const step of steps) execFileSync('bash', ['-n', '-c', step.run]);
});

test('validation rejects unsafe inputs before calling GitHub', () => {
  for (const changes of [
    { DELIVERY_NAME: '' }, { DELIVERY_NAME: '../main' }, { DELIVERY_NAME: 'a--b' },
    { DELIVERY_NAME: 'A' }, { DELIVERY_NAME: 'x'.repeat(81) },
    { DELIVERY_PHASE: 'sync', DELIVERY_PR: '1; echo x' }, { DELIVERY_PHASE: 'sync' },
    { DELIVERY_DESCRIPTION: 'x'.repeat(1001) }, { WORKFLOW_REF: 'refs/heads/deploy' },
  ]) {
    const f = fixture({}, changes);
    try { assert.notEqual(f.run('Validate dispatch').status, 0); assert.deepEqual(f.calls(), []); } finally { f.clean(); }
  }
});

test('preparation creates branch from main, delivery PR and review', () => {
  const f = fixture();
  try {
    for (const name of ['Validate dispatch', 'Verify core branches', 'Check delivery branch and existing PRs', 'Create delivery branch', 'Create delivery PR']) ok(f.run(name));
    ok(f.run('Request Copilot review', { CREATED_PR: '13' }));
    assert.deepEqual(f.calls().find((c) => c.path === 'git/refs').body, { ref: `refs/heads/${branch}`, sha: source });
    const created = f.calls().find((c) => c.path === 'pulls' && c.method === 'POST');
    assert.equal(created.body.base, 'deploy');
    assert.equal(created.body.head, branch);
    assert.match(created.body.body, new RegExp(`delivery-source:${source} delivery-deploy:${baseline}`));
    assert.ok(f.calls().some((c) => c.path === 'pulls/13/copilot-code-review'));
  } finally { f.clean(); }
});

test('existing branches are never overwritten and existing PRs can be resumed', () => {
  const f = fixture({ exists: true });
  const resumed = fixture({ exists: true, prs: [pull] });
  try {
    assert.notEqual(f.run('Check delivery branch and existing PRs').status, 0);
    ok(resumed.run('Check delivery branch and existing PRs'));
    assert.match(resumed.summary(), /resume/);
    assert.ok(!f.calls().concat(resumed.calls()).some((c) => c.method === 'POST'));
  } finally { f.clean(); resumed.clean(); }
});

test('review errors and feedback are reported', () => {
  const f = fixture({ reviewError: true }, { DELIVERY_PHASE: 'review', DELIVERY_PR: '12' });
  try {
    ok(f.run('Verify delivery PR'));
    ok(f.run('Request Copilot review'));
    assert.match(f.summary(), /could not be requested.*422/);
    ok(f.run('Report review feedback'));
    assert.match(f.summary(), /COMMENTED.*review-url/);
    assert.match(f.summary(), /comment-url/);
  } finally { f.clean(); }
});

test('PR mergeability preserves false and API failures stop piped steps', () => {
  const f = fixture({ delivery: { ...pull, mergeable: false }, failPath: 'pulls/12/reviews?per_page=100' }, { DELIVERY_PHASE: 'status', DELIVERY_PR: '12' });
  const sync = fixture({ failPath: 'pulls' }, { DELIVERY_PHASE: 'sync', DELIVERY_PR: '12' });
  try {
    ok(f.run('Verify delivery PR'));
    assert.match(f.summary(), /mergeable: false/);
    assert.notEqual(f.run('Report review feedback').status, 0);
    assert.notEqual(sync.run('Create or reuse synchronization PR').status, 0);
    assert.ok(!sync.calls().some((call) => call.method === 'POST'));
  } finally { f.clean(); sync.clean(); }
});

test('sync requires merged matching head and creates only a delivery-to-main PR', () => {
  const unmerged = fixture({}, { DELIVERY_PHASE: 'sync', DELIVERY_PR: '12' });
  const mergedPull = { ...pull, merged: true, state: 'closed' };
  const changed = fixture({ delivery: mergedPull, head: 'changed' }, { DELIVERY_PHASE: 'sync', DELIVERY_PR: '12' });
  const merged = fixture({ delivery: mergedPull }, { DELIVERY_PHASE: 'sync', DELIVERY_PR: '12' });
  const noChanges = fixture({ delivery: mergedPull, ahead: 0 }, { DELIVERY_PHASE: 'sync', DELIVERY_PR: '12' });
  try {
    assert.match(unmerged.run('Verify synchronization safety').stdout, /Merge the delivery PR/);
    assert.match(changed.run('Verify synchronization safety').stdout, /no longer matches/);
    ok(merged.run('Verify delivery PR'));
    ok(merged.run('Verify synchronization safety'));
    ok(merged.run('Create or reuse synchronization PR'));
    const created = merged.calls().find((c) => c.path === 'pulls' && c.method === 'POST');
    assert.equal(created.body.head, branch);
    assert.equal(created.body.base, 'main');
    assert.ok(!merged.calls().some((c) => c.method === 'PUT' || c.method === 'PATCH'));
    ok(noChanges.run('Verify synchronization safety'));
    assert.match(noChanges.output(), /needed=false/);
  } finally { unmerged.clean(); changed.clean(); merged.clean(); noChanges.clean(); }
});

test('sync rejects unsafe history, missing marker and unrelated PRs', () => {
  const merged = { ...pull, merged: true, state: 'closed' };
  for (const [config, expected] of [
    [{ delivery: merged, deliveryCommits: [{ sha: 'merge', parents: [{}, {}] }] }, /merge commits/],
    [{ delivery: merged, deliveryCommits: [{ sha: 'deploy-only', parents: [{}] }], deployCommits: [{ sha: 'deploy-only' }] }, /deploy baseline/],
    [{ delivery: { ...merged, body: '' } }, /baseline marker/],
    [{ delivery: merged, status: 'diverged' }, /not descended/],
  ]) {
    const f = fixture(config, { DELIVERY_PHASE: 'sync', DELIVERY_PR: '12' });
    try {
      const result = f.run('Verify synchronization safety');
      assert.notEqual(result.status, 0);
      assert.match(result.stdout, expected);
      assert.ok(!f.calls().some((call) => call.method === 'POST'));
    } finally { f.clean(); }
  }
  const wrong = fixture({ delivery: { ...merged, base: { ref: 'main' } } }, { DELIVERY_PHASE: 'sync', DELIVERY_PR: '12' });
  try { assert.notEqual(wrong.run('Verify delivery PR').status, 0); } finally { wrong.clean(); }
});
