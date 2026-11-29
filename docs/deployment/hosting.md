# Hosting and Deployment

[Project overview](../../README.md) | [Development](../development/setup-and-architecture.md) | [Data and transfers](../reference/data-and-transfer.md)

## Production build

From the project directory:

```sh
npm ci
npm run build
npm run preview
```

Publish the contents of `dist/` with a static host. Vite uses a relative base path so the application can be hosted at a site root or under a subdirectory. Direct links to the in-app `/guide` route require the host to serve `index.html` as a fallback; GitHub Pages does not provide a general single-page-app fallback. Navigation to the guide from the app still works.

The production service worker caches previously loaded same-origin resources. Deployments should update the service worker cache version when assets change; the included GitHub Pages workflow does this using the commit SHA. Browser data is tied to the origin, so export a backup before moving an existing installation to another origin.

## GitHub Pages

In a standalone repository, enable **Settings > Pages > Source: GitHub Actions**. The included [deployment workflow](../../.github/workflows/deploy.yml) builds and deploys pushes to the `deploy` branch and can also be started manually. It builds the complete application, including the Markdown user guide.

The repository's **Settings > Environments > github-pages > Deployment branches and tags** must allow `deploy`. If using selected branches and tags, add a branch rule for `deploy` and retain any other required rules. If the environment allows only protected branches, protect `deploy` or update the environment policy. After changing the policy, rerun the failed deployment job. Environment rules are repository settings and cannot be changed by this workflow.

After a successful deployment, the workflow creates a `major.minor.fix` release with generated release notes. It counts commits since the nearest reachable version tag:

| Commits | Version change |
| --- | --- |
| 1-5 | Increment fix. |
| 6-25 | Increment minor and reset fix. |
| More than 25 | Increment major and reset minor and fix. |

If no version tag exists, it starts from `0.0.0` and counts all reachable commits. Tags with or without a `v` prefix are recognized; new tags use `major.minor.fix`. Redeploying a released commit does not create a duplicate release.