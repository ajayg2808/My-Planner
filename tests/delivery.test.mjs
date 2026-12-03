import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { test } from 'node:test';
import { parse } from 'yaml';
import { run, validateInput } from '../.github/scripts/delivery.mjs';

const input = { phase: 'prepare', name: 'release-1', description: 'Release', owner: 'owner', repo: 'owner/repo' };
const branch = 'delivery/release-1';
const source = 'a'.repeat(40);
const baseline = 'b'.repeat(40);
const pull = { number: 12, state: 'open', merged: false, body: `<!-- delivery-source:${source} delivery-deploy:${baseline} -->`, html_url: 'https://github.com/owner/repo/pull/12', base: { ref: 'deploy' }, head: { ref: branch, sha: 'abc', repo: { full_name: 'owner/repo' } } };

function fixture({ exists = false, prs = [], delivery = pull, head = 'abc', ahead = 1, reviewError = false, deliveryCommits = [], deployCommits = [] } = {}) {
  const calls = [];
  const reports = [];
  const api = (method, path, body) => {
    calls.push({ method, path, body });
    if (path === 'branches/main') return { commit: { sha: 'abc' } };
    if (path === 'branches/deploy') return { commit: { sha: 'def' } };
    if (path === `branches/${branch}`) return { commit: { sha: head } };
    if (path.startsWith('pulls?')) return prs;
    if (path === `git/ref/heads/${branch}`) {
      if (!exists) throw Object.assign(new Error('HTTP 404'), { status: '404' });
      return { object: { sha: 'abc' } };
    }
    if (method === 'POST' && path === 'git/refs') { exists = true; return {}; }
    if (method === 'POST' && path === 'pulls') return { number: 13, html_url: 'https://github.com/owner/repo/pull/13' };
    if (path === 'pulls/12') return delivery;
    if (path === 'pulls/13/copilot-code-review' || path === 'pulls/12/copilot-code-review') {
      if (reviewError) throw new Error('HTTP 422 unavailable');
      return { state: 'PENDING' };
    }
    if (path === `compare/main...${branch}`) return { ahead_by: ahead };
    if (path === `compare/${source}...abc?per_page=100&page=1`) return { status: 'ahead', commits: deliveryCommits };
    if (path === `compare/${source}...${baseline}?per_page=100&page=1`) return { status: 'diverged', commits: deployCommits };
    if (path.startsWith('pulls/12/reviews?')) return [{ user: { login: 'Copilot' }, state: 'COMMENTED', html_url: 'review-url' }];
    if (path.startsWith('pulls/12/comments?')) return [{ user: { login: 'Copilot' }, html_url: 'comment-url' }];
    throw new Error(`Unexpected ${method} ${path}`);
  };
  return { calls, reports, api, report: (message) => reports.push(message) };
}

test('workflow is manual, serialized, and protects main dispatch', async () => {
  const workflow = parse(await readFile(new URL('../.github/workflows/delivery.yml', import.meta.url), 'utf8'));
  assert.ok(workflow.on.workflow_dispatch);
  assert.equal(workflow.concurrency.group, 'delivery');
  assert.equal(workflow.concurrency['cancel-in-progress'], false);
  assert.deepEqual(workflow.permissions, { contents: 'write', 'pull-requests': 'write' });
  assert.match(workflow.jobs.delivery.steps[0].run, /refs\/heads\/main/);
});

test('input validation rejects unsafe names and missing PRs', () => {
  for (const name of ['', '../main', 'a--b', 'A', '-x', 'x'.repeat(81)]) {
    assert.throws(() => validateInput({ ...input, name }));
  }
  assert.throws(() => validateInput({ ...input, phase: 'sync', pr: '1; echo x' }));
  assert.throws(() => validateInput({ ...input, phase: 'sync' }));
  assert.throws(() => validateInput({ ...input, description: 'x'.repeat(1001) }));
});

test('preparation creates a branch at main and a deploy PR, then requests review', async () => {
  const f = fixture();
  await run(input, f.api, f.report);
  assert.deepEqual(f.calls.find((c) => c.path === 'git/refs').body, { ref: `refs/heads/${branch}`, sha: 'abc' });
  const created = f.calls.find((c) => c.method === 'POST' && c.path === 'pulls');
  assert.equal(created.body.base, 'deploy');
  assert.equal(created.body.head, branch);
  assert.ok(f.calls.some((c) => c.path === 'pulls/13/copilot-code-review'));
});

test('existing branches never get overwritten and existing PRs can be resumed', async () => {
  const f = fixture({ exists: true });
  await assert.rejects(run(input, f.api, f.report), /already exists/);
  assert.ok(!f.calls.some((c) => c.method === 'POST'));
  const resumed = fixture({ exists: true, prs: [pull] });
  await run(input, resumed.api, resumed.report);
  assert.ok(!resumed.calls.some((c) => c.method === 'POST'));
  assert.match(resumed.reports.join(' '), /resume/);
});

test('review failure is reported and status exposes feedback links', async () => {
  const f = fixture({ reviewError: true });
  await run(input, f.api, f.report);
  assert.match(f.reports.join(' '), /could not be requested.*422/);
  const status = fixture();
  await run({ ...input, phase: 'status', pr: '12' }, status.api, status.report);
  assert.match(status.reports.join(' '), /COMMENTED.*review-url/);
  assert.match(status.reports.join(' '), /comment-url/);
});

test('sync requires the merged matching delivery head and never uses deploy as head', async () => {
  const f = fixture();
  await assert.rejects(run({ ...input, phase: 'sync', pr: '12' }, f.api, f.report), /Merge the delivery PR/);
  const changed = fixture({ delivery: { ...pull, merged: true, state: 'closed' }, head: 'changed' });
  await assert.rejects(run({ ...input, phase: 'sync', pr: '12' }, changed.api, changed.report), /no longer matches/);
  const merged = fixture({ delivery: { ...pull, merged: true, state: 'closed' } });
  await run({ ...input, phase: 'sync', pr: '12' }, merged.api, merged.report);
  const created = merged.calls.find((c) => c.method === 'POST' && c.path === 'pulls');
  assert.equal(created.body.head, branch);
  assert.equal(created.body.base, 'main');
  assert.ok(!merged.calls.some((c) => c.method === 'PUT' || c.method === 'PATCH'));
  const noChanges = fixture({ delivery: { ...pull, merged: true, state: 'closed' }, ahead: 0 });
  await run({ ...input, phase: 'sync', pr: '12' }, noChanges.api, noChanges.report);
  assert.ok(!noChanges.calls.some((c) => c.method === 'POST'));
});

test('sync rejects merge commits and deploy-only baseline commits', async () => {
  const delivery = { ...pull, merged: true, state: 'closed' };
  const merge = fixture({ delivery, deliveryCommits: [{ sha: 'merge', parents: [{}, {}] }] });
  await assert.rejects(run({ ...input, phase: 'sync', pr: '12' }, merge.api, merge.report), /merge commits/);
  const imported = fixture({ delivery, deliveryCommits: [{ sha: 'deploy-only', parents: [{}] }], deployCommits: [{ sha: 'deploy-only' }] });
  await assert.rejects(run({ ...input, phase: 'sync', pr: '12' }, imported.api, imported.report), /deploy baseline/);
  const missing = fixture({ delivery: { ...delivery, body: '' } });
  await assert.rejects(run({ ...input, phase: 'sync', pr: '12' }, missing.api, missing.report), /baseline marker/);
});
