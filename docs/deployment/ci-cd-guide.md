# CI/CD Workflow Guide

A unified GitHub Actions workflow that handles delivery from `main` to `deploy` and automatic sync back to `main`.

## Workflow Overview

```
                        ┌─────────────────────┐
                        │  Trigger: push to   │
                        │  deploy branch      │
                        └────────────┬────────┘
                                     │
                    ┌────────────────┴────────────────┐
                    │                                 │
            ┌───────▼────────┐           ┌───────────▼──────┐
            │  Job C: Deploy │           │   Job B: Sync    │
            │  (Automatic)   │           │   (Automatic)    │
            └────────────────┘           └──────────────────┘
            • Build with Vite            • Extract new commits
            • Deploy to Pages            • Cherry-pick on main
            • Create release             • Auto-resolve conflicts
                                         • Create sync PR
                                         • Auto-merge when approved


                        ┌─────────────────────┐
                        │  Trigger: Manual    │
                        │  workflow_dispatch  │
                        └────────────┬────────┘
                                     │
                        ┌────────────▼────────────┐
                        │   Job A: Delivery       │
                        │   (Manual Trigger)      │
                        └─────────────────────────┘
                        
                        Actions: prepare | status | merge
                        
                        • prepare: Create delivery/* branch from main
                                   Open PR to deploy
                                   Request Copilot review
                        
                        • status:  Show PR state + Copilot feedback
                        
                        • merge:   Auto-merge delivery PR (rebase)
                                   Triggers Job C + Job B automatically
```

---

## Three Jobs in One Workflow

### Job A: Delivery (Manual Trigger)

**Purpose**: Prepare and merge changes from `main` to `deploy` with review.

**Trigger**: `workflow_dispatch` with three actions:

#### 1. Action: prepare
Creates a delivery branch and PR for review.

```yaml
Inputs:
  action: "prepare"
  delivery_name: "release-2024-q1"  # Required: 1-80 lowercase + hyphens
  description: "Q1 release"          # Optional: delivery purpose
  
Outputs:
  ✓ Branch created: delivery/release-2024-q1 from main
  ✓ PR opened to deploy branch
  ✓ Copilot review requested
  ✓ Copilot added as reviewer + assignee
  
Duration: 1-2 minutes
Next step: Review PR → get approvals → run "merge"
```

#### 2. Action: status
Check PR state and Copilot review feedback.

```yaml
Inputs:
  action: "status"
  delivery_pr: 42  # Required: PR number
  
Outputs:
  ✓ PR state: open/closed/merged
  ✓ Copilot review status + links
  ✓ Required checks status
  ✓ Merge readiness
  
Duration: 10 seconds
```

#### 3. Action: merge
Auto-merge delivery PR when approved.

```yaml
Inputs:
  action: "merge"
  delivery_pr: 42  # Required: PR number
  
Conditions:
  ✓ PR must be open
  ✓ All required status checks pass
  ✓ All required approvals obtained
  
Outputs:
  ✓ PR merges to deploy via rebase
  ✓ Automatically triggers Job C (Deploy)
  ✓ Automatically triggers Job B (Sync)
  
Duration: 5-10 minutes (includes deploy + sync)
```

---

### Job B: Sync (Automatic on `deploy` push)

**Purpose**: Keep `main` and `deploy` branches synchronized.

**Trigger**: `push` to `deploy` branch (fires when PR merges or direct push)

**Process**:

```yaml
Step 1: Identify new commits
  ✓ Compare deploy vs main
  ✓ Extract commits only in deploy
  
Step 2: Create sync branch
  ✓ Branch: sync/<timestamp> from main
  
Step 3: Cherry-pick delivery commits
  ✓ For each commit from deploy:
    - Attempt to cherry-pick onto main
    - On conflict: auto-resolve using deploy's version (--theirs)
    - On unresolvable conflict: abort (manual review needed)
  
Step 4: Create sync PR
  ✓ Title: "Sync: YYYY-MM-DD"
  ✓ Target: main branch
  ✓ Body: Review instructions
  
Step 5: Auto-merge when ready
  ✓ All required status checks pass
  ✓ All required approvals obtained
  ✓ Merges to main via rebase
  
Result: main and deploy synchronized
Duration: 5-10 minutes
```

**Conflict Auto-Resolution**:
- Automatically accepts `deploy` version for conflicting files
- Uses Git's `--theirs` strategy
- Continues cherry-pick if successful
- Aborts and fails safely if unresolvable conflicts exist
- Manual review still required before merge

---

### Job C: Deploy (Automatic on `deploy` push)

**Purpose**: Build and deploy to GitHub Pages on every `deploy` push.

**Trigger**: `push` to `deploy` branch

**Steps**:

```yaml
1. Checkout deploy commit
2. Setup Node.js (v20)
3. Install dependencies (npm ci)
4. Build with Vite
   └─ Passes GitHub Pages base URL to build
5. Version service worker cache
   └─ Embeds commit SHA in cache key
6. Upload build artifacts to Pages
7. Deploy to GitHub Pages
8. Create/update GitHub release
   └─ Auto-generates release notes
   └─ Tags with semantic version
   
Duration: 3-5 minutes
Result: App live at GitHub Pages URL
```

---

## Setup Requirements

### 1. Branch Protection (Repository Admin)

Configure both `main` and `deploy` branches to accept **PRs only**:

**Settings > Branches > Branch protection rules**

For both `main` and `deploy`:
```
✅ Require pull request reviews before merging
   └─ Required number of approvals: 1+
✅ Require status checks to pass before merging
   └─ All CI/CD checks (delivery, sync, deploy)
✅ Require branches to be up to date before merging
✅ Allow auto-merge (GitHub Actions)
❌ Restrict direct pushes to matching branches
```

**Why**: Prevents divergence, ensures CI/CD runs, maintains integrity.

### 2. GitHub Actions Permissions

**Settings > Actions > General > Workflow permissions**:
```
✅ Read and write permissions
✅ Allow GitHub Actions to create and approve pull requests
```

**Token permissions needed**:
- `contents: write` — Create branches
- `pull-requests: write` — Create/merge PRs
- `pages: write` — Deploy to Pages
- `id-token: write` — Pages authentication

### 3. Copilot Integration (Optional)

Enable Copilot code review for automatic feedback:
- Repository must have Copilot license
- Action token needs code review access
- Copilot added as reviewer on delivery PRs
- Reviews are informational; human approvals required

---

## Usage Workflow

### Normal Delivery Flow

```
Step 1: Ready to Deploy
        └─ Have new commits on main

Step 2: Run "prepare" action
        └─ GitHub Actions > CI/CD > Run workflow
           - Action: prepare
           - Delivery name: release-2024-01
           - Description: Q1 release
        └─ Creates: delivery/release-2024-01 branch + PR #42

Step 3: Review Delivery PR #42
        └─ Check commits and files
        └─ Review Copilot feedback
        └─ Get human approvals (1+)

Step 4: Run "merge" action
        └─ GitHub Actions > CI/CD > Run workflow
           - Action: merge
           - Delivery PR: 42
        └─ PR merges to deploy (rebase)

Step 5: Deploy Job Runs (Automatic)
        └─ Builds app
        └─ Deploys to GitHub Pages
        └─ Creates release

Step 6: Sync Job Runs (Automatic)
        └─ Creates sync PR to main
        └─ Title: "Sync: 2024-12-04"

Step 7: Review Sync PR
        └─ Compare against delivery PR
        └─ Get human approvals
        
Step 8: Sync PR Auto-Merges
        └─ Both branches now synchronized
        └─ Ready for next delivery
```

---

## Workflow Conditions & Logic

### When Does Each Job Run?

| Trigger | Job A | Job B | Job C |
|---------|-------|-------|-------|
| Manual: `workflow_dispatch` | ✅ | ❌ | ❌ |
| Push to `deploy` | ❌ | ✅ | ✅ |
| PR merges to `deploy` | ❌ | ✅ | ✅ |

### Concurrency

```yaml
Delivery job:   Sequential (one at a time)
                └─ Prevents concurrent delivery conflicts

Deploy job:     Cancels in-progress
                └─ Latest deploy cancels older ones

Sync job:       Sequential (one at a time)
                └─ Prevents sync conflicts

Result: Safe, predictable execution
```

---

## Common Scenarios

### Scenario 1: Multiple Deliveries

```
Timeline:
T+0m:  Delivery #1 (feature-auth) prepared → PR #40 opens
T+2m:  Delivery #2 (feature-dark-mode) prepared → PR #41 opens
T+8m:  PR #40 approved + merged to deploy
T+10m: Deploy runs, Sync PR created
T+12m: PR #41 approved + merged to deploy
T+14m: Deploy runs, Sync PR created (may include #40 if not synced)
T+15m: Both sync PRs merged → all changes on main

Result: Both features delivered and synced
```

### Scenario 2: Hotfix to Deploy

```
1. Create branch from deploy
2. Fix bug
3. Merge to deploy directly (bypasses delivery workflow)
4. Deploy job: Builds and deploys hotfix
5. Sync job: Syncs hotfix back to main
6. Done: Both branches have hotfix
```

### Scenario 3: Conflicts During Sync

```
Deploy has: File X (version 2)
Main has:   File X (version 1)

Sync job:   Cherry-picks with --theirs
            └─ Automatically uses deploy's version
            
Result:     Sync PR has deploy's version of File X
            Manual review required before merge
            Human verifies this is correct
            Then merge approved
```

---

## Troubleshooting

| Problem | Cause | Solution |
|---------|-------|----------|
| **Delivery PR won't create** | Branch protection blocks PR creation | Adjust rules or create PR manually |
| **Copilot review not requested** | No license/quota or token permission | Check error logs; request manually in PR |
| **Merge fails** | Missing approval or failed checks | Verify all checks pass and 1+ approval obtained |
| **Sync PR has unexpected changes** | Main/deploy diverged | Review carefully; merge only if correct |
| **Branches diverged** | Direct push to main/deploy | Never push directly; always use workflow |

---

## File Structure

```
.github/workflows/
  └── ci-cd.yml          ← Workflow file (all three jobs)

docs/deployment/
  ├── ci-cd-guide.md     ← This guide
  └── hosting.md         ← GitHub Pages hosting
```

---

## Examples: Running via GitHub CLI

```bash
# Prepare delivery
gh workflow run ci-cd.yml \
  -f action=prepare \
  -f delivery_name=release-2024-01 \
  -f description="Q1 release" \
  --repo owner/repo

# Check status
gh workflow run ci-cd.yml \
  -f action=status \
  -f delivery_pr=42 \
  --repo owner/repo

# Merge delivery
gh workflow run ci-cd.yml \
  -f action=merge \
  -f delivery_pr=42 \
  --repo owner/repo
```

---

## Verifying It Works

After first delivery:

- [ ] Delivery branch created
- [ ] PR opened to deploy
- [ ] Copilot review requested
- [ ] Human review and approval
- [ ] PR auto-merged to deploy
- [ ] Deploy job ran (pages deployed)
- [ ] Sync job ran (sync PR created)
- [ ] Sync PR reviewed and approved
- [ ] Sync PR auto-merged to main
- [ ] Both branches have same HEAD
- [ ] Release created on deploy

---

## Key Benefits

✅ **Automatic Merge** — No manual PR merge needed after approval
✅ **Automatic Sync** — Never need to manually sync branches
✅ **Conflict Resolution** — Auto-resolves common conflicts
✅ **Single File** — All logic in one workflow file
✅ **Clear Separation** — Three distinct jobs with clear purposes
✅ **Copilot Integration** — Automatic code review on delivery
✅ **Branch Protection** — Enforces PR-only access
✅ **Safe Concurrency** — Jobs run safely without conflicts
