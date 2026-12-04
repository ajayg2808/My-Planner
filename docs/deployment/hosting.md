# Hosting and Deployment

[Project overview](../../README.md) | [Development](../development/setup-and-architecture.md) | [Data and transfers](../reference/data-and-transfer.md)

## Production build

From the project directory:

```sh
npm ci
npm run build
npm run preview
```

Publish the contents of `dist/` with a static host. Vite uses a relative base path so the application can be hosted at a site root or under a subdirectory. The build generates a standalone `/guide/` page from the same Markdown as the in-app guide, so direct links work on GitHub Pages without a single-page-app fallback.

The production service worker caches previously loaded same-origin resources. Deployments should update the service worker cache version when assets change; the included GitHub Pages workflow does this using the commit SHA. Browser data is tied to the origin, so export a backup before moving an existing installation to another origin.

## GitHub Pages

In a standalone repository, enable **Settings > Pages > Source: GitHub Actions**. The included [CI/CD workflow](../../.github/workflows/ci-cd.yml) coordinates delivery from `main` to `deploy` and handles deployment. See the [CI/CD guide](./ci-cd-guide.md) for workflow details, branch setup, and usage instructions.

## Search indexing

The Pages workflow uses the deployed site URL to generate the canonical link, application structured data, and `sitemap.xml`. For another static host, set `VITE_SITE_URL` to the public site URL when running `npm run build`, for example `VITE_SITE_URL=https://example.com/planner/ npm run build` in a POSIX shell. Without it, the build omits site-specific metadata and the sitemap rather than pointing to the wrong host.

Verify the site in [Google Search Console](https://search.google.com/search-console/) and submit the deployed sitemap URL, such as `https://example.com/planner/sitemap.xml`. Search engines read `robots.txt` only from the domain root, so a GitHub Pages project site cannot set it for the whole `github.io` host. The site does not require a robots file to be crawlable. The sitemap includes the planner and the directly accessible guide.

Indexing and search rankings are not guaranteed. Check Search Console for indexing issues and maintain useful, accurate content over time.

The repository's **Settings > Environments > github-pages > Deployment branches and tags** must allow `deploy`. If using selected branches and tags, add a branch rule for `deploy` and retain any other required rules. If the environment allows only protected branches, protect `deploy` or update the environment policy. After changing the policy, rerun the failed deployment job. Environment rules are repository settings and cannot be changed by this workflow.

After a successful deployment, the workflow creates a `major.minor.fix` release with generated release notes. It counts commits since the nearest reachable version tag:

| Commits | Version change |
| --- | --- |
| 1-5 | Increment fix. |
| 6-25 | Increment minor and reset fix. |
| More than 25 | Increment major and reset minor and fix. |

If no version tag exists, it starts from `0.0.0` and counts all reachable commits. Tags with or without a `v` prefix are recognized; new tags use `major.minor.fix`. Redeploying a released commit does not create a duplicate release.