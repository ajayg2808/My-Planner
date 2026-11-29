# My Planner — Requirements

## 1. Purpose

**My Planner** is a **year-at-a-glance planner** for deciding *when* to take time off — leaves, vacations, travel, and
long weekends — well ahead of time.

The product answers one question: **"Where are my best opportunities to take time off this year, and
how much balance do I have left?"**

Reference product: [offdays.io](https://app.offdays.io/)

## 2. Scope

### In Scope

- Planning multi-day absences across a full calendar year
- Tracking leave balances (entitlement, planned, taken, remaining)
- Public holiday awareness and long-weekend / bridge-day discovery
- Visual year overview for a single user and, optionally, a shared team view

### Out of Scope (Explicit Non-Goals)

| Not this | Why |
| --- | --- |
| Task / to-do manager | No work items, checklists, or sub-tasks |
| Event or meeting calendar | No hour-level scheduling, no invites |
| Reminder / notification app | No "ping me at 9am" behaviour |
| Daily agenda or time tracking | Planning granularity is **a day**, never a time slot |
| HR approval workflow (v1) | My Planner records intent; approvals are external |

**Rule of thumb:** if it concerns *today or this week*, it does not belong here. This planner deals in
months and quarters.

## 3. Core Concepts

| Concept | Definition |
| --- | --- |
| **Plan Year** | A calendar or fiscal year that owns all entries and balances |
| **Entry** | A continuous date range marked with a day-off type (e.g. 12–19 Aug, Vacation) |
| **Type** | Category of absence: Vacation, Leave, Travel, Sick, Public Holiday, Work-from-anywhere, Custom |
| **Balance** | Per-type allowance for the year, with carry-over support |
| **Non-working day** | Weekend or public holiday — never consumes balance |
| **Bridge day** | A single working day between a holiday and a weekend |
| **Region profile** | Country/state used to load the public holiday set |

## 4. Functional Requirements

### FR-1 Year Overview

- Display all 12 months of the plan year in a single scrollable/zoomable grid (month columns, day rows
  or equivalent).
- Colour-code every day by its type; distinguish weekends, public holidays, and planned entries.
- Support switching between years and navigating to the previous/next year.
- Provide a compact alternative view (list of entries sorted by date).

### FR-2 Entry Management

- Create an entry by selecting a date range (click-drag on the grid, or explicit start/end dates).
- Assign a type, an optional half-day flag on start/end, and an optional note/destination.
- Edit, split, move, and delete entries.
- Prevent overlapping entries of the same type; warn on any overlap.
- Mark an entry as **Tentative** vs **Confirmed**; tentative entries are visually distinct and may be
  excluded from balance totals via a setting.

### FR-3 Balance Tracking

- Configure per-type annual entitlement (e.g. 30 vacation days) and carry-over from the prior year.
- Compute **used**, **planned**, and **remaining** days automatically.
- Count only working days; weekends and public holidays are skipped.
- Support half-days (0.5 increments).
- Warn when planned days exceed the remaining balance.

### FR-4 Public Holidays

- Load a public holiday set for a selected country/region and year.
- Allow adding, hiding, or overriding individual holidays (company shutdowns, floating holidays).
- Allow defining the working week (e.g. Mon–Fri, or Sun–Thu).

### FR-5 Opportunity Finder

- Automatically highlight **bridge days** and suggest the best leave combinations, ranked by
  *days off gained per leave day spent*.
- Allow the user to accept a suggestion, which creates the corresponding entry.
- Show a per-quarter summary of remaining opportunities.

### FR-6 Insights

- Year summary: total days off, days by type, balance remaining, longest break.
- Distribution by month/quarter to reveal clustering or unused periods.
- Optional: countdown to the next planned time off.

### FR-7 Sharing & Team View (Optional / Phase 2)

- Read-only share link for a personal year plan.
- Team view: overlay multiple members' plans on one year grid to spot coverage gaps and clashes.
- Privacy control: share only "away / available", not the type or note.

### FR-8 Import / Export

- Export the year plan as `.ics` (all-day events) and `.csv`.
- Export the year grid as PDF/PNG for printing.
- Import public holidays and, optionally, existing entries from `.csv`.

### FR-9 Data & Settings

- Per-user settings: plan year start month, region, working week, first day of week, date format,
  types and their colours.
- Data is persisted locally first; cloud sync is optional.

## 5. Non-Functional Requirements

| ID | Requirement |
| --- | --- |
| NFR-1 | Year view renders in under 1 second for a full year of entries |
| NFR-2 | Fully usable offline; sync is additive, not required |
| NFR-3 | Responsive — usable on desktop, readable on mobile |
| NFR-4 | Keyboard navigable; WCAG AA contrast; colour never the sole carrier of meaning |
| NFR-5 | All dates stored timezone-independent (date-only, no time component) |
| NFR-6 | Leave data is personal data — encrypted at rest if synced, no third-party sharing |
| NFR-7 | Zero-setup start: a usable plan within 60 seconds of first launch |

## 6. User Stories

- As a planner, I want to see the whole year at once so that I can choose when to take my vacation.
- As a planner, I want to know how many leave days I have left so that I do not over-book.
- As a planner, I want the app to tell me which single days off give me the longest breaks.
- As a traveller, I want to block travel dates separately from leave so that balances stay accurate.
- As a team member, I want to see when colleagues are away so that I can avoid clashing.
- As a user, I want to export my plan to my calendar so that it appears alongside my other commitments.

## 7. Acceptance Criteria (v1)

1. A user can create, edit, and delete a dated entry with a type and see it on the year grid.
2. Weekends and public holidays never consume balance.
3. Remaining balance is always consistent with the entries shown.
4. At least one bridge-day suggestion is surfaced for a region with public holidays.
5. The year plan can be exported to `.ics` and re-imported into a standard calendar app.
6. The app works with no network connection after first load.

## 8. Open Questions

- Calendar year only, or configurable fiscal year start?
- Should tentative entries count against balance by default?
- Is the team view single-tenant (shared file/link) or account-based?
- Which public holiday source — bundled dataset or external API?

---
**Last Updated**: 2026-11-24
