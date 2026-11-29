import assert from 'node:assert/strict';
import { after, before, test } from 'node:test';
import { createServer as createHttpServer } from 'node:http';
import { fileURLToPath } from 'node:url';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { createServer } from 'vite';

let server;
let UserGuide;
let guideRoute;
let TopBarBrand;

before(async () => {
  server = await createServer({
    root: fileURLToPath(new URL('..', import.meta.url)),
    server: { middlewareMode: true, hmr: { server: createHttpServer() }, watch: null },
  });
  ({ default: UserGuide } = await server.ssrLoadModule('/src/components/MarkdownGuide.tsx'));
  guideRoute = await server.ssrLoadModule('/src/data/guideRoute.ts');
  ({ TopBarBrand } = await server.ssrLoadModule('/src/components/TopBar.tsx'));
});

after(async () => { await server?.close(); });

test('guide renders Markdown sections, screenshots, and a Back button', () => {
  const html = renderToStaticMarkup(createElement(UserGuide, {
    onBack: () => {},
    today: '2026-11-29',
    range: { year: 2026, start: '2026-01-01', end: '2026-12-31', label: '2026' },
  }));
  assert.match(html, /<h1>My Planner<\/h1>/);
  assert.doesNotMatch(html, /class="topbar__tagline"/);
  assert.match(html, /<h1>User guide<\/h1>/);
  assert.match(html, /<button[^>]*>Back<\/button>/);
  assert.match(html, /<nav[^>]*aria-label="Guide sections"/);
  for (const id of ['getting-started', 'calendar-and-entries', 'categories-and-balances',
    'holidays-and-festivals', 'suggested-days-off', 'settings-and-insights',
    'backups-and-sharing', 'frequently-asked-questions']) {
    assert.ok(html.includes(`id="${id}"`), `Missing section: ${id}`);
  }
  const images = [...html.matchAll(/<img [^>]*src="[^"]+\.png"[^>]*>/g)];
  assert.equal(images.length, 6);
  for (const [image] of images) {
    assert.match(image, /src="[^"]+\.png"/);
    assert.match(image, /alt="[^"]+"/);
  }
});

test('planner branding still shows the remaining days', () => {
  const html = renderToStaticMarkup(createElement(TopBarBrand, {
    today: '2026-11-29',
    range: { year: 2026, start: '2026-01-01', end: '2026-12-31', label: '2026' },
  }));
  assert.match(html, /33 days remaining/);
});

test('guide routes support direct links and deployment subpaths', () => {
  assert.equal(guideRoute.guidePathForPlanner('/'), '/guide');
  assert.equal(guideRoute.guidePathForPlanner('/planner/'), '/planner/guide');
  assert.equal(guideRoute.guidePathForPlanner('/planner/index.html'), '/planner/guide');
  assert.equal(guideRoute.plannerPathForGuide('/guide'), '/');
  assert.equal(guideRoute.plannerPathForGuide('/planner/guide'), '/planner/');
  assert.equal(guideRoute.plannerPathForGuide('/myguide'), '/myguide');
  assert.equal(guideRoute.isGuidePath('/guide'), true);
  assert.equal(guideRoute.isGuidePath('/planner/guide'), true);
  assert.equal(guideRoute.isGuidePath('/guidebook'), false);
});