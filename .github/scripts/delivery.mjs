import { execFileSync } from 'node:child_process';
import { appendFileSync } from 'node:fs';
import { pathToFileURL } from 'node:url';

export function validateInput({ phase, name, description = '', pr }) {
  if (!['prepare', 'status', 'review', 'sync'].includes(phase)) throw new Error('Invalid phase.');
  if (!/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(name) || name.length > 80) {
    throw new Error('Delivery identifier must be at most 80 lowercase letters, digits and single hyphens.');
  }
  if (description.length > 1000) throw new Error('Description must be at most 1000 characters.');
  if (phase !== 'prepare' && !/^[1-9][0-9]*$/.test(pr || '')) throw new Error('A delivery PR number is required.');
  return { phase, name, description, pr, branch: `delivery/${name}` };
}

export function createApi(repo) {
  return (method, path, body) => {
    const args = ['api', '--method', method, `repos/${repo}/${path}`];
    if (body !== undefined) args.push('--input', '-');
    try {
      const output = execFileSync('gh', args, {
        input: body === undefined ? undefined : JSON.stringify(body),
        encoding: 'utf8',
        stdio: ['pipe', 'pipe', 'pipe'],
      });
      return output ? JSON.parse(output) : null;
    } catch (error) {
      const detail = error.stderr?.toString().trim() || error.message;
      const failure = new Error(`${method} ${path}: ${detail}`);
      failure.status = detail.match(/\bHTTP (\d{3})\b/)?.[1];
      throw failure;
    }
  };
}

export async function run(input, api, report) {
  const { phase, name, description, pr, branch } = validateInput(input);
  const ref = `git/ref/heads/${branch}`;
  const getBranch = (name) => api('GET', `branches/${name}`);
  const main = getBranch('main');
  const deploy = getBranch('deploy');
  const listPulls = (base) => {
    const results = [];
    for (let page = 1; ; page++) {
      const batch = api('GET', `pulls?state=all&base=${base}&head=${encodeURIComponent(input.owner + ':' + branch)}&per_page=100&page=${page}`);
      results.push(...batch);
      if (batch.length < 100) return results;
    }
  };
  const listPages = (path) => {
    const results = [];
    for (let page = 1; ; page++) {
      const batch = api('GET', `${path}?per_page=100&page=${page}`);
      results.push(...batch);
      if (batch.length < 100) return results;
    }
  };
  const review = (number) => {
    try {
      const result = api('POST', `pulls/${number}/copilot-code-review`, {});
      report(`Copilot review requested: ${result.state}. Use the status phase or the PR to inspect feedback.`);
    } catch (error) {
      report(`Copilot review could not be requested (${error.message}). Check repository access, licensing and quota; request it in the PR or retry the review phase.`);
    }
  };

  if (phase === 'prepare') {
    const existing = listPulls('deploy');
    let deliveryRef;
    try {
      deliveryRef = api('GET', ref);
    } catch (error) {
      if (error.status !== '404') throw error;
    }
    if (deliveryRef) {
      const open = existing.filter((item) => item.state === 'open');
      if (open.length !== 1) throw new Error(`Branch ${branch} already exists. It will not be overwritten; inspect it and its PRs before recovery.`);
      report(`Delivery branch already exists; resume with PR #${open[0].number}: ${open[0].html_url}`);
      return;
    }
    if (existing.length) throw new Error(`A previous delivery PR for ${branch} exists. Choose a new identifier.`);
    api('POST', 'git/refs', { ref: `refs/heads/${branch}`, sha: main.commit.sha });
    const created = api('GET', ref);
    if (created.object.sha !== main.commit.sha) throw new Error(`Unexpected branch SHA. Inspect ${branch}; no PR was created.`);
    report(`Created ${branch} from main at ${main.commit.sha}.`);
    const body = [
      `Delivery **${name}** from \`main\` via \`${branch}\` to \`deploy\`.`,
      `<!-- delivery-source:${main.commit.sha} delivery-deploy:${deploy.commit.sha} -->`,
      '',
      `Purpose: ${description || 'Deliver approved changes from main.'}`,
      '',
      'Review the Files changed and commits for the delivery summary. Request Copilot review, inspect and address actionable feedback on the delivery branch, then obtain all required checks and human approvals before merging.',
      'After merging, run the delivery workflow sync phase to prepare a separate PR back to main.',
    ].join('\n');
    const pull = api('POST', 'pulls', { title: `Delivery: ${name}`, head: branch, base: 'deploy', body });
    report(`Delivery PR #${pull.number}: ${pull.html_url}`);
    review(pull.number);
    return;
  }

  const pull = api('GET', `pulls/${pr}`);
  if (pull.base.ref !== 'deploy' || pull.head.ref !== branch || pull.head.repo?.full_name?.toLowerCase() !== input.repo.toLowerCase()) {
    throw new Error(`PR #${pr} is not the ${branch} delivery PR to deploy in this repository.`);
  }
  report(`Delivery PR #${pr}: ${pull.html_url} (${pull.merged ? 'merged' : pull.state}; mergeable: ${pull.mergeable ?? 'being calculated'}).`);
  if (phase === 'review') {
    if (pull.state !== 'open') throw new Error('Copilot review requires an open delivery PR.');
    review(pr);
    return;
  }
  if (phase === 'status') {
    const isCopilot = (item) => /^(copilot|copilot-pull-request-reviewer)(\[bot\])?$/i.test(item.user?.login || '');
    const reviews = listPages(`pulls/${pr}/reviews`).filter(isCopilot);
    const comments = listPages(`pulls/${pr}/comments`).filter(isCopilot);
    report(reviews.length ? `Copilot reviews: ${reviews.map((item) => `${item.state} (${item.html_url})`).join(', ')}` : 'No Copilot review is visible yet; check the PR for a pending request or request one.');
    report(comments.length ? `Copilot review comments to inspect: ${comments.map((item) => item.html_url).join(', ')}` : 'No Copilot inline review comments are visible.');
    report(`Inspect all conversations, required checks and approvals at ${pull.html_url}. Copilot feedback is not human approval.`);
    return;
  }
  if (!pull.merged) throw new Error('Merge the delivery PR into deploy through GitHub after required checks and approvals pass, then rerun sync.');
  const head = getBranch(branch);
  if (head.commit.sha !== pull.head.sha) throw new Error(`The delivery branch no longer matches the merged PR head. Do not sync it; follow the documented recovery procedure.`);
  const marker = pull.body?.match(/<!-- delivery-source:([0-9a-f]{40}) delivery-deploy:([0-9a-f]{40}) -->/);
  if (!marker) throw new Error('The delivery PR has no valid source and deploy baseline marker. Follow the documented manual recovery procedure.');
  const compareCommits = (base, target) => {
    const commits = [];
    let first;
    for (let page = 1; ; page++) {
      const result = api('GET', `compare/${base}...${encodeURIComponent(target)}?per_page=100&page=${page}`);
      first ||= result;
      commits.push(...result.commits);
      if (result.commits.length < 100) return { status: first.status, commits };
    }
  };
  const deliveryChanges = compareCommits(marker[1], head.commit.sha);
  if (!['ahead', 'identical'].includes(deliveryChanges.status)) throw new Error('Delivery branch is not descended from its recorded main source. Use manual recovery.');
  if (deliveryChanges.commits.some((commit) => commit.parents.length > 1)) throw new Error('Delivery contains merge commits after its source. Do not sync deploy history; use manual recovery.');
  const deployChanges = compareCommits(marker[1], marker[2]);
  const deployOnly = new Set(deployChanges.commits.map((commit) => commit.sha));
  if (deliveryChanges.commits.some((commit) => deployOnly.has(commit.sha))) throw new Error('Delivery contains commits from the recorded deploy baseline. Use manual recovery.');
  const comparison = api('GET', `compare/main...${branch}`);
  if (comparison.ahead_by === 0) {
    report('The delivery branch has no commits to synchronize to main.');
    return;
  }
  const existing = listPulls('main').filter((item) => item.state === 'open');
  if (existing.length > 1) throw new Error('Multiple synchronization PRs exist. Inspect them manually.');
  if (existing.length === 1) {
    report(`Synchronization PR already exists: ${existing[0].html_url}. Inspect its changes and merge through GitHub only after required checks and approvals.`);
    return;
  }
  const sync = api('POST', 'pulls', {
    title: `Sync delivery: ${name}`,
    head: branch,
    base: 'main',
    body: `Synchronize delivery **${name}** from \`${branch}\` after ${pull.html_url} was merged into deploy.\n\nReview the commits and Files changed against the delivery PR. This PR uses the delivery branch, not deploy; resolve conflicts and obtain required checks and approvals before merging.`,
  });
  report(`Synchronization PR: ${sync.html_url}. Verify its commits and files, then merge through GitHub after required checks and approvals.`);
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const repo = process.env.GITHUB_REPOSITORY || '';
  const report = (message) => {
    console.log(message);
    if (process.env.GITHUB_STEP_SUMMARY) appendFileSync(process.env.GITHUB_STEP_SUMMARY, `${message}\n\n`);
  };
  try {
    if (!/^[A-Za-z0-9_.-]+\/[A-Za-z0-9_.-]+$/.test(repo)) throw new Error('Invalid repository.');
    await run({
      phase: process.env.DELIVERY_PHASE,
      name: process.env.DELIVERY_NAME,
      description: process.env.DELIVERY_DESCRIPTION,
      pr: process.env.DELIVERY_PR,
      owner: repo.split('/')[0],
      repo,
    }, createApi(repo), report);
  } catch (error) {
    report(`Delivery phase failed: ${error.message}`);
    process.exitCode = 1;
  }
}
