import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { test } from 'node:test';
import { XMLParser } from 'fast-xml-parser';
import { loadConfigFromFile } from 'vite';
import { parse } from 'yaml';

const configPath = fileURLToPath(new URL('../vite.config.ts', import.meta.url));

async function loadMetadataPlugin(siteUrl) {
  const previous = process.env.VITE_SITE_URL;
  process.env.VITE_SITE_URL = siteUrl;
  try {
    const result = await loadConfigFromFile({ command: 'build', mode: 'production' }, configPath, undefined, 'silent');
    return result.config.plugins.flat().find((plugin) => plugin?.name === 'search-metadata');
  } finally {
    if (previous === undefined) delete process.env.VITE_SITE_URL;
    else process.env.VITE_SITE_URL = previous;
  }
}

test('production metadata and sitemap use the configured deployment URL', async () => {
  const plugin = await loadMetadataPlugin('https://example.com/planner/a&b');
  const tags = await plugin.transformIndexHtml();
  const expected = 'https://example.com/planner/a&b/';
  assert.equal(tags.find((tag) => tag.attrs?.rel === 'canonical').attrs.href, expected);
  assert.equal(tags.find((tag) => tag.attrs?.property === 'og:url').attrs.content, expected);
  const application = JSON.parse(tags.find((tag) => tag.attrs?.type === 'application/ld+json').children);
  assert.equal(application['@type'], 'WebApplication');
  assert.equal(application.name, 'My Planner');
  assert.equal(application.url, expected);
  const assets = [];
  plugin.generateBundle.call({ emitFile: (asset) => assets.push(asset) });
  const sitemap = assets.find((asset) => asset.fileName === 'sitemap.xml');
  assert.deepEqual(new XMLParser().parse(sitemap.source).urlset.url.map((item) => item.loc), [expected, `${expected}guide/`]);
  const guide = assets.find((asset) => asset.fileName === 'guide/index.html');
  assert.match(guide.source, /My Planner User Guide \| Leave and Holiday Planning/);
  assert.match(guide.source, /<h1>My Planner User Guide<\/h1>/);
  assert.match(guide.source, /id="getting-started"/);
  assert.match(guide.source, /href="https:\/\/github\.com\/ajayg2808\/My-Planner"/);
  assert.match(guide.source, /src="\.\/calendar\.png"/);
  assert.match(guide.source, /src="\.\/calendar\.png"[^>]*width="\d+"[^>]*height="\d+"/);
  assert.ok(assets.some((asset) => asset.fileName === 'guide/calendar.png'));
  const imageNames = [...guide.source.matchAll(/<img[^>]+src="\.\/([^"/]+\.png)"[^>]*>/g)];
  assert.equal(imageNames.length, 15);
  for (const [image, name] of imageNames) {
    assert.match(image, /alt="[^"]+"/);
    assert.match(image, /width="\d+"[^>]*height="\d+"/);
    assert.ok(assets.some((asset) => asset.fileName === `guide/${name}`), `Missing guide image: ${name}`);
  }
});

test('unconfigured builds do not emit a canonical URL or sitemap', async () => {
  const plugin = await loadMetadataPlugin('');
  assert.deepEqual(await plugin.transformIndexHtml(), []);
  const assets = [];
  plugin.generateBundle.call({ emitFile: (asset) => assets.push(asset) });
  assert.ok(assets.some((asset) => asset.fileName === 'guide/index.html'));
  assert.ok(!assets.some((asset) => asset.fileName === 'sitemap.xml'));
  assert.doesNotMatch(assets.find((asset) => asset.fileName === 'guide/index.html').source, /rel="canonical"/);
});

test('deployment URL rejects credentials, queries and fragments', async () => {
  for (const url of ['https://user:secret@example.com/', 'https://example.com/?private=1', 'https://example.com/#fragment']) {
    await assert.rejects(loadMetadataPlugin(url), /VITE_SITE_URL/);
  }
});

test('Pages workflow passes its configured base URL to the build', async () => {
  const workflow = parse(await readFile(new URL('../.github/workflows/ci-cd.yml', import.meta.url), 'utf8'));
  const steps = workflow.jobs.deploy.steps;
  const pages = steps.findIndex((step) => step.uses === 'actions/configure-pages@v5');
  const build = steps.findIndex((step) => step.run === 'npm run build');
  assert.ok(pages >= 0 && pages < build);
  assert.equal(steps[pages].id, 'pages');
  assert.equal(steps[build].env.VITE_SITE_URL, '${{ steps.pages.outputs.base_url }}');
});