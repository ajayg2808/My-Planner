import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { parse } from 'yaml';

const workflow = parse(await readFile(new URL('../.github/workflows/ci-cd.yml', import.meta.url), 'utf8'));
const mergeStep = workflow.jobs.delivery.steps.find((step) => step.name === 'Enable rebase auto-merge');

async function runMergeStep({ setting = 'true', apiFailure = false, mergeFailure = false, pull = {} } = {}) {
  const dir = await mkdtemp(join(tmpdir(), 'delivery-test-'));
  try {
    const gh = join(dir, 'gh');
    await writeFile(gh, `#!/bin/bash
if [ "$1" = api ] && [[ "$2" == */pulls/* ]]; then
  printf '%s\\n' "$MOCK_PULL"
elif [ "$1" = api ]; then
  [ "$MOCK_API_FAILURE" = false ] || exit 1
  printf '%s\\n' "$MOCK_SETTING"
elif [ "$1" = pr ] && [ "$2" = merge ]; then
  printf '%s\\n' "$*" > "$MERGE_CALL"
  [ "$MOCK_MERGE_FAILURE" = false ] || exit 1
else
  exit 1
fi
`, { mode: 0o755 });
    const summary = join(dir, 'summary');
    await writeFile(summary, '');
    const result = spawnSync('bash', ['--noprofile', '--norc', '-e', '-o', 'pipefail', '-c', mergeStep.run], {
      encoding: 'utf8',
      env: {
        ...process.env,
        PATH: `${dir}:${process.env.PATH}`,
        GITHUB_REPOSITORY: 'owner/repo',
        GITHUB_STEP_SUMMARY: summary,
        PR_NUMBER: '6',
        BRANCH: 'delivery/test',
        MOCK_PULL: JSON.stringify({
          base: { ref: 'deploy' },
          head: { ref: 'delivery/test', repo: { full_name: 'owner/repo' }, sha: 'abc123' },
          merged: false,
          state: 'open',
          ...pull,
        }),
        MOCK_SETTING: setting,
        MOCK_API_FAILURE: String(apiFailure),
        MOCK_MERGE_FAILURE: String(mergeFailure),
        MERGE_CALL: join(dir, 'merge-call'),
      },
    });
    const mergeCall = await readFile(join(dir, 'merge-call'), 'utf8').catch(() => '');
    return { ...result, mergeCall, summary: await readFile(summary, 'utf8') };
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
}

test('disabled auto-merge leaves the PR open with actionable guidance', async () => {
  const result = await runMergeStep({ setting: 'false' });
  assert.equal(result.status, 0);
  assert.equal(result.mergeCall, '');
  assert.match(result.stdout, /::warning::Repository auto-merge is disabled/);
  assert.match(result.summary, /PR #6 remains open/);
});

test('enabled auto-merge retains rebase and head matching safeguards', async () => {
  const result = await runMergeStep();
  assert.equal(result.status, 0);
  assert.equal(result.mergeCall.trim(), 'pr merge 6 --repo owner/repo --rebase --auto --match-head-commit abc123');
});

test('API errors, unknown settings and merge failures still fail', async () => {
  for (const options of [{ apiFailure: true }, { setting: 'null' }, { mergeFailure: true }]) {
    const result = await runMergeStep(options);
    assert.notEqual(result.status, 0);
  }
});

test('PR validation remains enforced even when auto-merge is disabled', async () => {
  for (const pull of [{ state: 'closed' }, { base: { ref: 'main' } }]) {
    const result = await runMergeStep({ setting: 'false', pull });
    assert.notEqual(result.status, 0);
    assert.equal(result.mergeCall, '');
  }
  const merged = await runMergeStep({ pull: { merged: true } });
  assert.equal(merged.status, 0);
  assert.equal(merged.mergeCall, '');
});
