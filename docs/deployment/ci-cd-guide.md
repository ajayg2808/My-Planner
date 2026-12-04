# CI/CD Workflow Guide

A unified GitHub Actions workflow that handles delivery from `main` to `deploy` and automatic sync back to `main`.

---

## Workflow Overview

```mermaid
graph TD
    A["Push to deploy branch"] --> B["Job C: Deploy<br/>(Automatic)"]
    A --> C["Job B: Sync<br/>(Automatic)"]
    
    D["Manual Trigger<br/>workflow_dispatch"] --> E["Job A: Delivery<br/>(Manual)"]
    
    E --> E1["Action: prepare<br/>Create branch & PR"]
    E --> E2["Action: status<br/>Check PR state"]
    E --> E3["Action: merge<br/>Auto-merge to deploy"]
    
    E3 --> A
    
    B --> B1["Build with Vite"]
    B1 --> B2["Deploy to Pages"]
    B2 --> B3["Create Release"]
    
    C --> C1["Extract new commits"]
    C1 --> C2["Cherry-pick to main"]
    C2 --> C3["Auto-resolve conflicts"]
    C3 --> C4["Create Sync PR"]
    C4 --> C5["Auto-merge when approved"]
    
    style A fill:#0366d6,stroke:#333,stroke-width:2px,color:#fff
    style B fill:#28a745,stroke:#333,stroke-width:2px,color:#fff
    style C fill:#6f42c1,stroke:#333,stroke-width:2px,color:#fff
    style D fill:#0366d6,stroke:#333,stroke-width:2px,color:#fff
    style E fill:#fd7e14,stroke:#333,stroke-width:2px,color:#fff
```

---

## Three Jobs in One Workflow

### Job A: Delivery (Manual Trigger)

**Purpose**: Prepare and merge changes from `main` to `deploy` with review and Copilot feedback.

**Trigger**: `workflow_dispatch` with three actions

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
Next: Review PR → get approvals → run "merge"
```

**Flow**:
```mermaid
graph LR
    A["User runs<br/>prepare action"] --> B["Validate inputs"]
    B --> C{"Branch<br/>exists?"}
    C -->|No| D["Create branch<br/>from main"]
    C -->|Yes| E["Check for<br/>existing PR"]
    D --> F["Open PR<br/>to deploy"]
    E --> F
    F --> G["Request Copilot<br/>review"]
    G --> H["Add Copilot as<br/>reviewer + assignee"]
    H --> I["✓ Done"]
    
    style A fill:#0366d6,color:#fff
    style I fill:#28a745,color:#fff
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
  ✓ Merge readiness indicator
  
Duration: 10 seconds
```

#### 3. Action: merge

Auto-merge delivery PR when ready.

```yaml
Inputs:
  action: "merge"
  delivery_pr: 42  # Required: PR number
  
Conditions (All Required):
  ✓ PR must be open
  ✓ All required status checks pass
  ✓ All required approvals obtained (1+)
  
Outputs:
  ✓ PR merges to deploy via rebase
  ✓ Automatically triggers Job C (Deploy)
  ✓ Automatically triggers Job B (Sync)
  
Duration: 5-10 minutes (includes deploy + sync)
```

**Merge Flow**:
```mermaid
graph TD
    A["User runs<br/>merge action"] --> B["Verify PR<br/>is open"]
    B --> C{"All required<br/>approvals?"}
    C -->|No| D["❌ Abort"]
    C -->|Yes| E{"All checks<br/>pass?"}
    E -->|No| F["❌ Abort"]
    E -->|Yes| G["Merge PR<br/>via rebase"]
    G --> H["Push to deploy"]
    H --> I["Trigger Job C<br/>Deploy"]
    H --> J["Trigger Job B<br/>Sync"]
    I --> K["✓ Delivery Complete"]
    J --> K
    
    style A fill:#0366d6,color:#fff
    style K fill:#28a745,color:#fff
    style D fill:#dc3545,color:#fff
    style F fill:#dc3545,color:#fff
```

---

### Job B: Sync (Automatic on `deploy` push)

**Purpose**: Keep `main` and `deploy` branches synchronized by automatically syncing changes back to `main`.

**Trigger**: `push` to `deploy` branch (fires when PR merges or direct push)

**Process**:

```mermaid
graph TD
    A["Push to<br/>deploy"] --> B["Compare<br/>deploy vs main"]
    B --> C["Extract new<br/>commits"]
    C --> D{"New commits<br/>found?"}
    D -->|No| E["ℹ No sync needed"]
    D -->|Yes| F["Create sync branch<br/>sync/timestamp<br/>from main"]
    F --> G["Cherry-pick<br/>commits"]
    G --> H{"Conflict<br/>detected?"}
    H -->|No| I["Continue next<br/>commit"]
    H -->|Yes| J["Auto-resolve:<br/>Use --theirs"]
    J --> K{"Resolution<br/>successful?"}
    K -->|No| L["❌ Abort"]
    K -->|Yes| I
    I --> M{"More<br/>commits?"}
    M -->|Yes| G
    M -->|No| N["Open sync PR<br/>to main"]
    N --> O["Add review<br/>instructions"]
    O --> P["Wait for<br/>approval"]
    P --> Q{"Approved &<br/>checks pass?"}
    Q -->|No| R["ℹ Manual review"]
    Q -->|Yes| S["Merge to main<br/>via rebase"]
    S --> T["✓ Branches<br/>synchronized"]
    E --> U["End"]
    L --> U
    R --> U
    T --> U
    
    style A fill:#0366d6,color:#fff
    style T fill:#28a745,color:#fff
    style L fill:#dc3545,color:#fff
```

**Conflict Auto-Resolution**:
- Automatically accepts `deploy` version for conflicting files
- Uses Git's `--theirs` strategy during cherry-pick
- Continues cherry-pick if resolution successful
- Aborts and fails safely if unresolvable conflicts exist
- Manual review still required before merge approval

**Example Conflict Resolution**:
```mermaid
graph LR
    A["Deploy has<br/>File X v2"] --> B["Main has<br/>File X v1"]
    B --> C["Cherry-pick<br/>with --theirs"]
    C --> D["Use Deploy's<br/>version v2"]
    D --> E["Sync PR<br/>created"]
    E --> F["User reviews:<br/>Confirm v2 is correct"]
    F --> G["Approve &<br/>Merge"]
    
    style G fill:#28a745,color:#fff
```

---

### Job C: Deploy (Automatic on `deploy` push)

**Purpose**: Build and deploy to GitHub Pages on every `deploy` push.

**Trigger**: `push` to `deploy` branch

**Steps**:

```mermaid
graph TD
    A["Push to<br/>deploy"] --> B["Checkout<br/>deploy commit"]
    B --> C["Setup<br/>Node.js v20"]
    C --> D["npm ci<br/>install deps"]
    D --> E["npm run build<br/>with Vite"]
    E --> F["Version<br/>service worker<br/>cache"]
    F --> G["Upload to<br/>Pages"]
    G --> H["Deploy to<br/>GitHub Pages"]
    H --> I["Determine<br/>version number"]
    I --> J["Create/Update<br/>GitHub Release"]
    J --> K["✓ App Live<br/>at Pages URL"]
    
    style A fill:#0366d6,color:#fff
    style K fill:#28a745,color:#fff
```

**Version Numbering Strategy**:
```mermaid
graph TD
    A["Count commits<br/>since nearest tag"] --> B{Commits count}
    B -->|1-5| C["Increment fix<br/>version<br/>x.y.Z+1"]
    B -->|6-25| D["Increment minor<br/>version<br/>x.Y+1.0"]
    B -->|26+| E["Increment major<br/>version<br/>X+1.0.0"]
    C --> F["Create Release<br/>with auto-notes"]
    D --> F
    E --> F
    
    style F fill:#28a745,color:#fff
```

---

## Branch & Merge Strategy

```mermaid
graph LR
    A["main<br/>source branch"] -->|"Job A: prepare<br/>creates from"| B["delivery/*<br/>temp branch"]
    B -->|"Job A: merge<br/>rebases into"| C["deploy<br/>deployment branch"]
    C -->|"Job B: sync<br/>rebases to"| A
    C -->|"Job C: deploy<br/>publishes"| D["GitHub Pages<br/>Live Site"]
    
    style A fill:#0366d6,color:#fff
    style C fill:#28a745,color:#fff
    style D fill:#6f42c1,color:#fff
```

---

## Setup Requirements

### 1. Branch Protection (Repository Admin)

Configure both `main` and `deploy` branches to accept **PRs only**:

**Settings > Branches > Branch protection rules**

For both `main` and `deploy`:
```yaml
✅ Require pull request reviews before merging
   └─ Required number of approvals: 1+
✅ Require status checks to pass before merging
   └─ All CI/CD checks (delivery, sync, deploy)
✅ Require branches to be up to date before merging
✅ Allow auto-merge (GitHub Actions)
❌ Restrict direct pushes to matching branches
```

**Why this matters**:

```mermaid
graph TD
    A["Without Branch<br/>Protection"] -->|Direct push| B["❌ Branches diverge"]
    B --> C["❌ No CI/CD run"]
    B --> D["❌ Manual sync needed"]
    
    E["With Branch<br/>Protection"] -->|PR only| F["✓ All pushes via PR"]
    F --> G["✓ CI/CD runs"]
    F --> H["✓ Auto-merge works"]
    F --> I["✓ Branches stay synced"]
    
    style B fill:#dc3545,color:#fff
    style I fill:#28a745,color:#fff
```

### 2. GitHub Actions Permissions

**Settings > Actions > General > Workflow permissions**:
```yaml
✅ Read and write permissions
✅ Allow GitHub Actions to create and approve pull requests
```

**Token permissions needed**:
```yaml
contents: write        # Create branches
pull-requests: write   # Create/merge PRs
pages: write          # Deploy to Pages
id-token: write       # Pages authentication
```

### 3. Copilot Integration (Optional)

Enable Copilot code review for automatic feedback:
- Repository must have Copilot license
- Action token needs code review access
- Copilot added as reviewer on delivery PRs
- Reviews are informational; human approvals required

---

## Usage Workflow

### Normal Delivery Flow

```mermaid
sequenceDiagram
    actor User
    participant Actions as GitHub Actions
    participant main as main branch
    participant deploy as deploy branch
    participant Pages as GitHub Pages
    
    User->>Actions: Run "prepare" action
    Actions->>Actions: Create delivery/* branch
    Actions->>deploy: Open PR to deploy
    Actions->>deploy: Request Copilot review
    
    User->>deploy: Review PR + get approvals
    
    User->>Actions: Run "merge" action
    Actions->>deploy: Merge PR via rebase
    
    Actions->>deploy: Trigger Job C: Deploy
    deploy->>Actions: Build + Push to Pages
    deploy->>Pages: Deploy app
    
    Actions->>main: Trigger Job B: Sync
    main->>main: Create sync/* branch
    main->>main: Cherry-pick commits
    main->>deploy: Create sync PR to main
    
    User->>deploy: Approve sync PR
    deploy->>main: Merge sync PR (rebase)
    
    Note over main,deploy: Both branches<br/>synchronized!
```

**Timeline: ~15 minutes**
- T+0m: User runs "prepare" action
- T+1m: PR created with Copilot review
- T+5m: Copilot feedback appears
- T+8m: User gets human approvals
- T+10m: User runs "merge" action
- T+12m: Deploy + Sync jobs run
- T+15m: Branches synchronized

### Multiple Deliveries in Flight

```mermaid
sequenceDiagram
    participant T1 as Delivery #1<br/>feature-auth
    participant T2 as Delivery #2<br/>feature-dark-mode
    participant main as main
    participant deploy as deploy
    
    T1->>T1: Prepare → PR #40
    T2->>T2: Prepare → PR #41
    
    T1->>T1: Get approvals
    T1->>deploy: Merge #40 to deploy
    
    deploy->>main: Auto-sync PR #42
    
    T2->>T2: Get approvals
    T2->>deploy: Merge #41 to deploy
    
    deploy->>main: Auto-sync PR #43
    
    main->>deploy: Approve & merge #42
    main->>deploy: Approve & merge #43
    
    Note over main,deploy: Both features<br/>delivered & synced!
```

---

## Workflow Conditions & Logic

### When Does Each Job Run?

```mermaid
graph TD
    A["Trigger Event"] --> B{Event Type}
    
    B -->|workflow_dispatch| C["Job A: Delivery"]
    B -->|push to deploy| D["Job B: Sync"]
    B -->|push to deploy| E["Job C: Deploy"]
    
    C --> C1["Actions:<br/>prepare / status / merge"]
    D --> D1["Sync main &<br/>deploy branches"]
    E --> E1["Build & Deploy<br/>to Pages"]
    
    style C fill:#fd7e14,color:#fff
    style D fill:#6f42c1,color:#fff
    style E fill:#28a745,color:#fff
```

### Job Concurrency

```mermaid
graph TD
    A["Job A: Delivery"] -->|Sequential| B["One at a time<br/>Prevents conflicts"]
    
    C["Job B: Sync"] -->|Sequential| D["One at a time<br/>Prevents conflicts"]
    
    E["Job C: Deploy"] -->|Cancel in-progress| F["Latest cancels older<br/>Saves compute time"]
    
    style B fill:#28a745,color:#fff
    style D fill:#28a745,color:#fff
    style F fill:#ffc107,color:#333
```

---

## Troubleshooting

```mermaid
graph TD
    A["Problem"] --> B{Issue Type}
    
    B -->|"PR not created"| C["Check:<br/>Branch protection rules<br/>Actions token permissions<br/>delivery/* branch allowed"]
    
    B -->|"Copilot review not<br/>requested"| D["Check:<br/>Copilot license<br/>Repository quota<br/>Actions run logs"]
    
    B -->|"Merge fails"| E["Check:<br/>All checks pass<br/>1+ approval obtained<br/>Branch protection"]
    
    B -->|"Sync PR has<br/>unexpected changes"| F["Review:<br/>Compare against delivery PR<br/>Manual resolve conflicts<br/>Don't merge if wrong"]
    
    B -->|"Branches diverged"| G["Prevent:<br/>Never direct push<br/>Always use workflow<br/>Enforce branch protection"]
    
    C --> H["Solution"]
    D --> H
    E --> H
    F --> H
    G --> H
```

---

## File Structure

```mermaid
graph TD
    A[".github/workflows/"] --> B["ci-cd.yml<br/>Main workflow"]
    
    C["docs/deployment/"] --> D["ci-cd-guide.md<br/>This guide"]
    C --> E["hosting.md<br/>Pages setup"]
    
    F["tests/"] --> G["seo.test.mjs<br/>Workflow test"]
    
    B --> H["Job A: Delivery<br/>Manual actions"]
    B --> I["Job B: Sync<br/>Auto on deploy push"]
    B --> J["Job C: Deploy<br/>Auto on deploy push"]
    
    H --> H1["prepare"]
    H --> H2["status"]
    H --> H3["merge"]
```

---

## Examples: Running via GitHub CLI

**Prepare delivery**:
```bash
gh workflow run ci-cd.yml \
  -f action=prepare \
  -f delivery_name=release-2024-01 \
  -f description="Q1 release" \
  --repo owner/repo
```

**Check status**:
```bash
gh workflow run ci-cd.yml \
  -f action=status \
  -f delivery_pr=42 \
  --repo owner/repo
```

**Merge delivery**:
```bash
gh workflow run ci-cd.yml \
  -f action=merge \
  -f delivery_pr=42 \
  --repo owner/repo
```

---

## Verifying It Works

After first delivery, verify these steps completed:

✅ Delivery branch created (delivery/*)  
✅ PR opened to deploy  
✅ Copilot review requested  
✅ Human review and approval  
✅ PR auto-merged to deploy  
✅ Deploy job ran (pages deployed)  
✅ Sync job ran (sync PR created)  
✅ Sync PR reviewed and approved  
✅ Sync PR auto-merged to main  
✅ Both branches have same HEAD  
✅ Release created on deploy  

---

## Key Benefits

```mermaid
graph LR
    A["Unified CI/CD"] -->|"Single File"| B["Easier to maintain"]
    A -->|"Clear Separation"| C["3 distinct jobs"]
    A -->|"Auto-Merge"| D["No manual PR merge"]
    A -->|"Auto-Sync"| E["Branches never diverge"]
    A -->|"Conflict Resolution"| F["Auto-resolve common conflicts"]
    A -->|"Copilot Integration"| G["Automatic code review"]
    A -->|"Safe Concurrency"| H["No race conditions"]
    
    style B fill:#28a745,color:#fff
    style C fill:#28a745,color:#fff
    style D fill:#28a745,color:#fff
    style E fill:#28a745,color:#fff
    style F fill:#28a745,color:#fff
    style G fill:#28a745,color:#fff
    style H fill:#28a745,color:#fff
```

---

## Next Steps

1. **Enable branch protection** on `main` and `deploy` (PR-only)
2. **Test "prepare" action** with a small delivery
3. **Review delivery PR** when created
4. **Test "merge" action** to auto-merge
5. **Verify sync PR** created and auto-merged
6. **Confirm both branches** synchronized
7. **Deploy confidence!** 🚀

---

**Last Updated**: 2024-12-04 | **Status**: Production Ready
