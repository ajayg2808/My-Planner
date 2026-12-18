# CI/CD Workflow Guide

The [CI/CD workflow](../../.github/workflows/ci-cd.yml) prepares deliveries from `main` to `deploy`. All pushes to `deploy`, including PR merges and direct pushes, start the Pages build and synchronization back to the repository's default branch (normally `main`). The workflow must be present on `deploy` for its push trigger to run.

## Run a delivery

In **Actions > CI/CD > Run workflow**, select **main** and enter:

| Input | Required | Purpose |
| --- | --- | --- |
| `delivery_name` | Yes | Unique identifier, such as `release-001`. At most 80 lowercase letters, digits and single hyphens; no leading or trailing hyphens. |
| `description` | No | Delivery purpose, at most 1,000 characters. |

There is no action selector or PR-number input. One run prepares the PR, requests Copilot review and assignment, and enables **rebase auto-merge**. Follow review feedback and check results on the PR; no separate status or merge workflow run is needed.

```sh
gh workflow run ci-cd.yml --repo ajayg2808/My-Planner --ref main -f delivery_name=release-001 -f description="Ready for delivery"
```

GitHub enforces the repository's configured merge requirements. Enable required approvals and checks before using this workflow; without those protections, an eligible PR can merge immediately.

## Jobs and conditions

| Job | Runs when | Purpose |
| --- | --- | --- |
| `delivery` | Manual dispatch on `main` | Create or reuse a delivery branch and PR, request Copilot feedback, enable rebase auto-merge. Dispatches on another branch fail validation. |
| `deploy` | Push to `deploy` | Build with Node.js 20, use the Pages URL for site metadata, version the service-worker cache, upload the Pages artifact. |
| `deploy-pages` | The `deploy` build succeeds | Publish the artifact to the `github-pages` environment and create a versioned release. |
| `sync` | Push to `deploy` | Create or reuse a PR from `deploy` to the default branch and request merge auto-merge. Runs independently of the Pages build. |
| `cleanup-branch` | A PR is merged | Delete the PR's head branch unless it is `main`, `deploy` or the default branch, comes from a fork, or is still used by another open PR. |

```mermaid
flowchart TD
    Manual["Run workflow on main"] --> Delivery["delivery: create or reuse PR"]
    Delivery --> Copilot["Request Copilot review and assignment"]
    Copilot --> Auto["Enable rebase auto-merge"]
    Auto --> Requirements{"GitHub merge requirements met?"}
    Requirements -->|No| Wait["PR stays open for checks and review"]
    Wait --> Requirements
    Requirements -->|Yes| Merge["PR merges into deploy"]
    Merge --> Event{"Push event starts a workflow run?"}
    Event -->|No| Inspect["Check token restrictions and Actions runs"]
    Event -->|Yes| Push["push to deploy"]
    Direct["Other pushes to deploy"] --> Push
    Push --> Build["deploy: build and upload"]
    Build -->|Success| Publish["deploy-pages: publish and release"]
    Push --> Sync["sync: prepare PR back to main"]
    Sync --> Review["Inspect sync PR and satisfy merge requirements"]
```

**Event caveat and `DELIVERY_TOKEN`:** a normal PR merge updates `deploy` and produces a push event, so a separate PR-closed trigger is unnecessary. However, `GITHUB_TOKEN` cannot create or merge changes to `.github/workflows/*`, and merges it performs do not trigger the `deploy` push run. Add a repository secret named `DELIVERY_TOKEN` (fine-grained PAT or GitHub App token with **Contents**, **Pull requests** and **Workflows** write access); the delivery and sync jobs use it when present. Without it, a delivery that includes workflow files still creates its PR, but auto-merge is skipped with a warning; merge that PR manually. Always verify that the expected run actually started.

## Delivery branch and PR handling

```mermaid
flowchart TD
    Start["Validate inputs and verify main and deploy"] --> Exists{"Delivery branch exists?"}
    Exists -->|No| Create["Create delivery/name from latest main"]
    Create --> PR["Create PR to deploy"]
    Exists -->|Yes| Open{"Exactly one open delivery PR?"}
    Open -->|Yes| Reuse["Reuse PR without changing its branch"]
    Open -->|No| Ahead{"Branch has its own commits?"}
    Ahead -->|No| FF["Fast-forward branch to latest main"]
    Ahead -->|Yes| MergeMain["Merge latest main into branch"]
    MergeMain -->|Conflict| Stop["Stop: resolve conflicts and rerun"]
    FF --> PR
    MergeMain --> PR
    PR --> Feedback["Request Copilot review and assignment"]
    Reuse --> Feedback
    Feedback --> Verify["Verify PR repository and branches"]
    Verify --> Auto["Enable rebase auto-merge for the current PR head"]
```

- Rerunning the same identifier reuses its open PR; it does not refresh the branch with newer `main` commits. Use a new identifier for a new delivery.
- An existing branch with no open PR is brought up to date before a new PR is created:
  - No commits of its own: fast-forwarded to latest `main`.
  - Left over from merged PR(s) only: reset to latest `main`, since its commits were already delivered. The run summary records the previous head SHA for recovery.
  - Otherwise (no PR, or a closed unmerged PR): latest `main` is merged into it and its commits are kept. Merge conflicts stop the run; resolve them on the branch and rerun.

  The run then verifies the branch is not behind `main`. An identifier from a closed or merged PR can be reused this way, or after its branch is deleted.
- Every change on `main` is delivered: source, docs, tests, workflows and other files. There are no path filters.
- Authentication and API failures stop preparation instead of being treated as missing branches.
- Copilot integration depends on eligibility, access and quota. Review or assignment failures produce warnings; they do not supply human approval or block the auto-merge request.
- Auto-merge failures fail the delivery job. Resolve the reported issue and rerun with the same identifier.

## Main synchronization

The sync job reads the repository's default branch, compares it with `deploy`, and skips when there are no deploy-only commits or `deploy` is already the default. Otherwise it reuses an open PR for that exact branch pair or creates one directly from `deploy`. Further pushes automatically update the same PR, regardless of its title.

Synchronization uses **merge commits**, not cherry-pick, rebase or squash, so deploy commit ancestry is preserved, including commits introduced by merged PRs. Default-branch-only work is retained. Conflicts are not automatically resolved by replacing files; resolve them through the repository's normal review process. API and auto-merge request errors fail the job instead of silently reporting success.

Auto-merge remains subject to required checks and approvals. Enable merge commits and auto-merge in repository settings, and ensure the default branch permits merge commits (a linear-history rule is incompatible). A successful request is not proof that the PR has merged. Without merge requirements, an eligible PR may merge immediately. Inspect the PR and confirm the intended deploy changes reach the default branch. The branches need not have identical HEADs because the default branch can contain undelivered work.

PR #6's deploy run contained only build and deploy jobs, so it could not synchronize back. The later CI/CD implementation failed in `Create or find sync PR`; it also replayed commits with error-handling gaps. The current implementation replaces that replay path. Existing legacy `sync/*` PRs are not reused; inspect and close any superseded ones manually.

## Concurrency

Concurrency is configured per job, not through a matrix:

| Job | Group | Cancel running work? |
| --- | --- | --- |
| `delivery` | Workflow name + `-delivery` | No |
| `sync` | `deploy-to-default-sync` | No |
| `deploy` build | Workflow name + `-build` | Yes |
| `deploy-pages` | `pages` | Yes |

Delivery and sync each allow one running job in their group. Pages/build cancellation does not cancel those jobs. GitHub's default concurrency policy allows one pending job per group; newer pending work replaces older pending work, and ordering is not guaranteed. Inspect canceled runs and retry any delivery still needed.

## Repository setup

1. Keep both `main` and `deploy`. Protect them with required PR reviews and appropriate checks; prevent direct pushes and unintended bypasses. The workflow does not configure branch protection.
2. Enable **Allow auto-merge**, **Allow rebase merging** (delivery), and **Allow merge commits** (sync) under repository settings. The default branch must allow merge commits.
3. Configure required checks that actually run on PRs. Do not require the post-merge Pages or sync jobs as pre-merge checks: that would block merging indefinitely.
4. Allow Actions to create pull requests and permit the token to create `delivery/*` branches. Sync opens its PR directly from `deploy` without creating another branch. The workflow requests contents and pull-request write permissions, plus Pages and identity-token permissions for publishing.
5. Enable Copilot review and assignment where supported. Verify access, quota and the review/assignment result on the PR.
6. Configure **Pages > Source: GitHub Actions** and allow `deploy` in the `github-pages` environment. See [Hosting and Deployment](./hosting.md) for site metadata and release-version rules.
7. Add the `DELIVERY_TOKEN` secret described above before relying on an unattended end-to-end delivery or delivering workflow changes.

## Verify a delivery

- Confirm the delivery PR targets `deploy` and contains the intended changes.
- Confirm auto-merge is enabled, or the PR has merged; review warnings and required checks.
- After merging, confirm a push-triggered run exists and Pages publishes the expected commit.
- Inspect the sync PR, including conflict resolutions, and verify the intended deploy changes reach `main`.
- Confirm the deployment release exists. A workflow completing is not a substitute for checking the published site and synchronized changes.
