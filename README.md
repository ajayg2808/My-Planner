# My Planner

My Planner is a year-at-a-glance tool for planning time off, holidays, and longer breaks. It runs in your browser and stores your plan locally, with no account or server required.

## Features

- Plan entries across a year or review them in a list.
- Track leave categories, balances, holidays, and festivals.
- Find suggested days off and explore planning insights.
- Share a read-only plan and compare team availability.
- Import and export data, calendars, and reports.
- Use previously loaded parts of the app offline.

## Getting started

Install [Node.js](https://nodejs.org/) 20 and npm, then run these commands from the project directory:

```sh
npm ci
npm run dev
```

Open the local address printed by Vite. See the [development guide](docs/development/setup-and-architecture.md) for additional commands and project structure.

## Documentation

- [User guide](docs/uder-guide/user-guide.md): using the planner, with screenshots.
- [Development guide](docs/development/setup-and-architecture.md): setup, commands, architecture, and requirements.
- [Data and transfers](docs/reference/data-and-transfer.md): local storage, backups, sharing, and formats.
- [Hosting and deployment](docs/deployment/hosting.md): hosting, GitHub Pages, and releases.
- [Requirements](docs/Requirement.md): detailed project requirements.

The user guide is also available inside the app. Direct links to its `/guide` route require the host to serve the app's `index.html` for that route; Vite's development and preview servers do this automatically.
