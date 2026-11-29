# Setup and Development

[Project overview](../../README.md) | [User guide](../uder-guide/user-guide.md) | [Deployment](../deployment/hosting.md)

## Setup

Install Node.js 20 and npm. From the project directory:

```sh
npm ci
npm run dev
```

Open the address printed by Vite. The app stores data in the browser, and different origins (including different ports) have separate storage.

## Commands

| Command | Purpose |
| --- | --- |
| `npm run dev` | Start the development server. |
| `npm run typecheck` | Run TypeScript checks. |
| `npm test` | Run the automated tests. |
| `npm run build` | Type-check and build the production bundle in `dist/`. |
| `npm run preview` | Serve the production build locally. |

The service worker registers only in production builds. Vite preserves symlink paths for development environments that use directory junctions, and excludes backup CSV files in `data/` from its file watcher.

## Project structure

```text
src/
  domain/      Planning logic and types
  data/        Storage, imports, exports, and holiday profiles
  state/       React context and application state
  components/  Planner views and dialogs
  styles/      Application styles
docs/          Project documentation and the in-app user guide
public/        Static assets, manifest, and service worker
tests/         Automated regression tests
```

Domain modules do not import from the data or state layers. Components use the application state and repository APIs rather than writing to Dexie directly. Dates use `YYYY-MM-DD`; date calculations use UTC.

## Requirements and implementation

The full requirements are in [Requirement.md](../Requirement.md). Key implementation areas include:

| Area | Implementation |
| --- | --- |
| Year and list views | [YearGrid.tsx](../../src/components/YearGrid.tsx), [EntryListPanel.tsx](../../src/components/EntryListPanel.tsx) |
| Entries | [EntryDialog.tsx](../../src/components/EntryDialog.tsx) |
| Balances | [balance.ts](../../src/domain/balance.ts), [BalancesPanel.tsx](../../src/components/BalancesPanel.tsx) |
| Holidays | [holidayProfiles.ts](../../src/data/holidayProfiles.ts), [HolidaysDialog.tsx](../../src/components/HolidaysDialog.tsx) |
| Suggested days off and insights | [opportunities.ts](../../src/domain/opportunities.ts), [insights.ts](../../src/domain/insights.ts) |
| Sharing and team views | [share.ts](../../src/data/share.ts), [TeamView.tsx](../../src/components/TeamView.tsx) |
| Import and export | [TransferDialog.tsx](../../src/components/TransferDialog.tsx), [transfer.ts](../../src/data/transfer.ts) |
| Settings | [SettingsDialog.tsx](../../src/components/SettingsDialog.tsx) |
| Offline support | [sw.js](../../public/sw.js) |

The calendar uses keyboard navigation and multiple visual indicators so that color is not the only signal.