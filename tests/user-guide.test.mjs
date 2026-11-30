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
let SharedPlanView;

before(async () => {
  server = await createServer({
    root: fileURLToPath(new URL('..', import.meta.url)),
    server: { middlewareMode: true, hmr: { server: createHttpServer() }, watch: null },
  });
  ({ default: UserGuide } = await server.ssrLoadModule('/src/components/MarkdownGuide.tsx'));
  guideRoute = await server.ssrLoadModule('/src/data/guideRoute.ts');
  ({ TopBarBrand } = await server.ssrLoadModule('/src/components/TopBar.tsx'));
  ({ SharedPlanView } = await server.ssrLoadModule('/src/components/SharedPlanView.tsx'));
});

after(async () => { await server?.close(); });

test('guide renders Markdown sections, screenshots, and a Back button', () => {
  const html = renderToStaticMarkup(createElement(UserGuide, {
    onBack: () => {},
    today: '2026-11-29',
    range: { year: 2026, start: '2026-01-01', end: '2026-12-31', label: '2026' },
  }));
  assert.match(html, /class="topbar__brand-name">My Planner<\/span>/);
  assert.doesNotMatch(html, /class="topbar__tagline"/);
  assert.match(html, /<h1>My Planner User Guide<\/h1>/);
  assert.equal((html.match(/<h1>/g) ?? []).length, 1);
  assert.match(html, /<button[^>]*>Back<\/button>/);
  assert.match(html, /<nav[^>]*aria-label="Guide sections"/);
  assert.match(html, /Created by/);
  assert.match(html, /href="https:\/\/github\.com\/ajayg2808"/);
  assert.match(html, /href="https:\/\/github\.com\/ajayg2808\/My-Planner"/);
  for (const id of ['getting-started', 'calendar-and-entries', 'categories-and-balances',
    'holidays-and-festivals', 'bridge-days', 'settings-and-insights',
    'backups-and-sharing', 'frequently-asked-questions']) {
    assert.ok(html.includes(`id="${id}"`), `Missing section: ${id}`);
  }
  assert.match(html, /Off on selected weeks/);
  assert.match(html, /<strong>2nd<\/strong> and <strong>4th<\/strong> for Saturday/);
  const images = [...html.matchAll(/<img [^>]*src="[^"]+\.png"[^>]*>/g)];
  assert.equal(images.length, 15);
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

test('shared plans include the project footer', () => {
  const html = renderToStaticMarkup(createElement(SharedPlanView, {
    plan: { name: 'Example', year: 2026, detailed: false, types: [], entries: [] },
  }));
  assert.match(html, /Created by/);
  assert.match(html, /href="https:\/\/github\.com\/ajayg2808"/);
  assert.match(html, /href="https:\/\/github\.com\/ajayg2808\/My-Planner"/);
});

test('shared plans retain weekend colors when an entry spans them', () => {
  const html = renderToStaticMarkup(createElement(SharedPlanView, {
    plan: {
      name: 'Example', year: 2026, detailed: true, workingWeek: [1, 2, 3, 4, 5],
      types: [{ id: 'leave', name: 'Leave', color: '#123456' }],
      entries: [{ typeId: 'leave', start: '2026-01-02', end: '2026-01-05', status: 'tentative' }],
    },
  }));
  const cells = [...html.matchAll(/<div role="gridcell"[^>]+aria-label="([^"]+)"[^>]*>/g)];
  const cell = (date) => cells.find((match) => match[1].includes(date))?.[0] ?? '';
  for (const date of ['2026-01-03', '2026-01-04']) {
    assert.match(cell(date), /is-weekend/);
    assert.doesNotMatch(cell(date), /is-entry|is-tentative|style=/);
    assert.match(cell(date), /Leave/);
  }
  for (const date of ['2026-01-02', '2026-01-05']) {
    assert.match(cell(date), /is-entry/);
    assert.match(cell(date), /is-tentative/);
    assert.match(cell(date), /background:#123456/);
  }
});

test('shared plans respect custom working days and preserve legacy link behavior', () => {
  const plan = {
    name: 'Example', year: 2026, detailed: true,
    types: [{ id: 'leave', name: 'Leave', color: '#123456' }],
    entries: [{ typeId: 'leave', start: '2026-01-03', end: '2026-01-04', status: 'confirmed' }],
  };
  const render = (value) => renderToStaticMarkup(createElement(SharedPlanView, { plan: value }));
  const cell = (html, date) => [...html.matchAll(/<div role="gridcell"[^>]+aria-label="([^"]+)"[^>]*>/g)]
    .find((match) => match[1].includes(date))?.[0] ?? '';
  const custom = render({ ...plan, workingWeek: [1, 2, 3, 4, 5, 6] });
  assert.match(cell(custom, '2026-01-03'), /is-entry/);
  assert.doesNotMatch(cell(custom, '2026-01-03'), /is-weekend/);
  assert.match(cell(custom, '2026-01-04'), /is-weekend/);
  assert.doesNotMatch(cell(custom, '2026-01-04'), /is-entry|style=/);
  assert.match(cell(render(plan), '2026-01-03'), /is-weekend.*is-entry/);
  assert.match(cell(render({ ...plan, workingWeek: {} }), '2026-01-03'), /is-weekend.*is-entry/);
  const partial = render({ ...plan, workingWeek: [1, 2, 3, 4, 5], weekOffRules: [{ weekday: 6, weeks: [2, 4] }] });
  assert.doesNotMatch(cell(partial, '2026-01-03'), /is-weekend/);
  assert.match(cell(partial, '2026-01-03'), /is-entry/);
  assert.match(cell(partial, '2026-01-10'), /is-weekend/);
  const malformed = render({ ...plan, workingWeek: [1, 2, 3, 4, 5], weekOffRules: [{ weekday: 6, weeks: ['x'] }] });
  assert.match(cell(malformed, '2026-01-03'), /is-weekend/);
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