# CI/CD Workflow Guide

The [CI/CD workflow](../../.github/workflows/ci-cd.yml) prepares deliveries from `main` to `deploy`. Pushes to `deploy` start the Pages build and synchronization back to `main`.

## Run a delivery

In **Actions > CI/CD > Run workflow**, select **main** and enter:

| Input | Required | Purpose |
| --- | --- | --- |
| `delivery_name` | Yes | Unique identifier, such as `release-001`. At most 80 lowercase letters, digits and single hyphens; no leading or trailing hyphens. |
| `description` | No | Delivery purpose, at most 1,000 characters. |

There is no action selector or PR-number input. One run prepares the PR, requests Copilot review and assignment, and enables **rebase auto-merge** when allowed by the repository. Follow review feedback and check results on the PR.

```sh
gh workflow run ci-cd.yml --repo ajayg2808/My-Planner --ref main -f delivery_name=release-001 -f description="Ready for delivery"
```

GitHub enforces the repository's configured merge requirements. Enable required approvals and checks before using this workflow; without those protections, an eligible PR can merge immediately.

## Jobs and conditions

| Job | Runs when | Purpose |
| --- | --- | --- |
| `delivery` | Manual dispatch on `main` | Create or reuse a delivery branch and PR, request Copilot feedback, enable rebase auto-merge if allowed. Dispatches on another branch fail validation. |
| `deploy` | Push to `deploy` | Build with Node.js 20, use the Pages URL for site metadata, version the service-worker cache, upload the Pages artifact. |
| `deploy-pages` | The `deploy` build succeeds | Publish the artifact to the `github-pages` environment and create a versioned release. |
| `sync` | Push to `deploy` | Attempt to bring deploy-only commits back to `main` through a sync PR. Runs independently of the Pages build. |

```mermaid
flowchart TD
    Manual["Run workflow on main"] --> Delivery["delivery: create or reuse PR"]
    Delivery --> Copilot["Request Copilot review and assignment"]
    Copilot --> Allowed{"Repository allows auto-merge?"}
    Allowed -->|Yes| Auto["Enable rebase auto-merge"]
    Allowed -->|No| ManualMerge["Review and merge manually, or enable auto-merge and rerun"]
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

**Event caveat:** a normal PR merge updates `deploy` and produces a push event, so a separate PR-closed trigger is unnecessary. However, changes made using `GITHUB_TOKEN` generally do not trigger another workflow. This workflow uses that token: a bot-created PR or merge is not a guarantee that downstream checks, deployment or sync will start. A fully automatic event chain requires suitable GitHub App or personal-access-token authentication and corresponding workflow configuration. A maintainer's normal merge can trigger the push workflow. Always verify that the expected run actually started.

## Delivery branch and PR handling

```mermaid
flowchart TD
    Start["Validate inputs and verify main and deploy"] --> Exists{"Delivery branch exists?"}
    Exists -->|No| History{"Previous PR uses this identifier?"}
    History -->|Yes| Stop["Stop: inspect or choose a new identifier"]
    History -->|No| Create["Create delivery/name from latest main"]
    Create --> PR["Create PR to deploy"]
    Exists -->|Yes| Open{"Exactly one open delivery PR?"}
    Open -->|Yes| Reuse["Reuse PR without changing its branch"]
    Open -->|No| None{"No previous PRs?"}
    None -->|Yes| PR
    None -->|No| Stop
    PR --> Feedback["Request Copilot review and assignment"]
    Reuse --> Feedback
    Feedback --> Verify["Verify PR repository and branches"]
    Verify --> Auto["Enable rebase auto-merge if allowed; otherwise leave PR open"]
```

- Rerunning the same identifier reuses its open PR; it does not refresh the branch with newer `main` commits. Use a new identifier for a new delivery.
- An existing branch with no previous PR gets a new PR. A closed or merged delivery identifier must not be reused.
- Authentication and API failures stop preparation instead of being treated as missing branches.
- Copilot integration depends on eligibility, access and quota. Review or assignment failures produce warnings; they do not supply human approval or block the auto-merge request.
- If repository auto-merge is disabled, the job warns and leaves the PR open. Enable **Allow auto-merge** and rerun with the same identifier, or review and merge manually after required checks and approvals. Other auto-merge failures fail the job.

## Main synchronization

The current sync job compares `main` and `deploy`, attempts to reuse an open sync PR or creates `sync/<timestamp>`, replays commits with cherry-pick, and requests rebase auto-merge into `main`.

Conflict handling attempts to select the incoming commit's file version with `git checkout --theirs`. This can replace changes made on `main`; inspect the sync PR before approving. The current implementation also has error-handling limitations, so a successful job alone is not proof that every intended commit was synchronized.

Rebase and cherry-pick create different commit identities. **Identical HEADs and permanent branch equality are not guaranteed.** `main` may also contain work not yet delivered. Verify the intended changes, not just commit hashes, and investigate missing or unexpected changes before merging.

## Concurrency

Concurrency is configured per job, not through a matrix:

| Job | Group | Cancel running work? |
| --- | --- | --- |
| `delivery` | Workflow name + `-delivery` | No |
| `sync` | Workflow name + `-sync` | No |
| `deploy` build | Workflow name + `-build` | Yes |
| `deploy-pages` | `pages` | Yes |

Delivery and sync each allow one running job in their group. Pages/build cancellation does not cancel those jobs. GitHub's default concurrency policy allows one pending job per group; newer pending work replaces older pending work, and ordering is not guaranteed. Inspect canceled runs and retry any delivery still needed.

## Repository setup

1. Keep both `main` and `deploy`. Protect them with required PR reviews and appropriate checks; prevent direct pushes and unintended bypasses. The workflow does not configure branch protection.
2. Enable **Allow auto-merge** and **Allow rebase merging** under repository settings for automatic delivery merging. Otherwise, delivery PRs need manual merging.
3. Configure required checks that actually run on PRs. Do not require the post-merge Pages or sync jobs as pre-merge checks: that would block merging indefinitely.
4. Allow Actions to create pull requests and permit the token to create `delivery/*` and `sync/*` branches. The workflow requests contents and pull-request write permissions, plus Pages and identity-token permissions for publishing.
5. Enable Copilot review and assignment where supported. Verify access, quota and the review/assignment result on the PR.
6. Configure **Pages > Source: GitHub Actions** and allow `deploy` in the `github-pages` environment. See [Hosting and Deployment](./hosting.md) for site metadata and release-version rules.
7. Resolve the token/event caveat above before relying on an unattended end-to-end delivery.

## Verify a delivery

- Confirm the delivery PR targets `deploy` and contains the intended changes.
- Confirm auto-merge is enabled, or the PR has merged; review warnings and required checks.
- After merging, confirm a push-triggered run exists and Pages publishes the expected commit.
- Inspect the sync PR, including conflict resolutions, and verify the intended deploy changes reach `main`.
- Confirm the deployment release exists. A workflow completing is not a substitute for checking the published site and synchronized changes.
