import { XMLBuilder } from 'fast-xml-parser';
import { readFileSync, readdirSync } from 'node:fs';
import { resolve } from 'node:path';
import { Children, createElement, type ReactNode } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import ReactMarkdown from 'react-markdown';
import { defineConfig, loadEnv, type Plugin } from 'vite';
import react from '@vitejs/plugin-react';

function renderStaticGuide(siteUrl: string | undefined, markdown: string, images: Map<string, { width: number; height: number }>): string {
  const sections: { id: string; label: string }[] = [];
  const content = renderToStaticMarkup(createElement(ReactMarkdown, {
    components: {
      h2: ({ children }: { children?: ReactNode }) => {
        const label = Children.toArray(children).map((child) => typeof child === 'string' ? child : '').join('');
        const id = label.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
        sections.push({ id, label });
        return createElement('h2', { id }, children);
      },
      img: ({ src, alt }: { src?: string; alt?: string }) => createElement('img', {
        src, alt: alt ?? '', loading: 'lazy', decoding: 'async', ...images.get(src ?? ''),
      }),
    },
  }, markdown));
  const title = 'My Planner User Guide | Leave and Holiday Planning';
  const description = 'Learn how to plan leave, manage holidays and balances, find bridge days, and back up your planner.';
  const guideUrl = siteUrl ? new URL('guide/', siteUrl).href : undefined;
  const page = createElement('html', { lang: 'en' },
    createElement('head', null,
      createElement('meta', { charSet: 'UTF-8' }),
      createElement('meta', { name: 'viewport', content: 'width=device-width, initial-scale=1.0' }),
      createElement('meta', { name: 'description', content: description }),
      createElement('meta', { property: 'og:type', content: 'article' }),
      createElement('meta', { property: 'og:title', content: title }),
      createElement('meta', { property: 'og:description', content: description }),
      guideUrl && createElement('meta', { property: 'og:url', content: guideUrl }),
      guideUrl && createElement('link', { rel: 'canonical', href: guideUrl }),
      createElement('link', { rel: 'icon', type: 'image/svg+xml', href: '../my-planner.svg' }),
      createElement('link', { rel: 'stylesheet', href: '../guide-static.css' }),
      createElement('title', null, title),
    ),
    createElement('body', null,
      createElement('header', { className: 'guide-header' },
        createElement('a', { className: 'guide-brand', href: '../' },
          createElement('img', { src: '../my-planner.svg', alt: '', width: 32, height: 32 }), 'My Planner'),
        createElement('a', { className: 'guide-back', href: '../' }, 'Back to planner'),
      ),
      createElement('div', { className: 'guide-layout' },
        createElement('nav', { className: 'guide-index', 'aria-label': 'Guide sections' },
          createElement('strong', null, 'On this page'),
          createElement('ul', null, sections.map((section) =>
            createElement('li', { key: section.id }, createElement('a', { href: `#${section.id}` }, section.label))))),
        createElement('main', { className: 'guide-content', dangerouslySetInnerHTML: { __html: content } }),
      ),
      createElement('footer', { className: 'app-footer' },
        createElement('a', { href: 'https://github.com/ajayg2808', target: '_blank', rel: 'noopener noreferrer' },
          'Created by ', createElement('strong', null, 'ajayg2808')),
        createElement('a', { href: 'https://github.com/ajayg2808/My-Planner', target: '_blank', rel: 'noopener noreferrer' }, 'GitHub repository'),
      ),
    ),
  );
  return `<!doctype html>\n${renderToStaticMarkup(page)}\n`;
}

function searchMetadata(siteUrl: string | undefined): Plugin {
  return {
    name: 'search-metadata',
    apply: 'build',
    transformIndexHtml() {
      if (!siteUrl) return [];
      const application = {
        '@context': 'https://schema.org',
        '@type': 'WebApplication',
        name: 'My Planner',
        url: siteUrl,
        description: 'Plan leave, holidays and longer breaks, track balances, and find bridge days.',
        applicationCategory: 'ProductivityApplication',
        operatingSystem: 'Any',
        browserRequirements: 'Requires JavaScript and a modern browser',
      };
      return [
        { tag: 'link', attrs: { rel: 'canonical', href: siteUrl }, injectTo: 'head' },
        { tag: 'meta', attrs: { property: 'og:url', content: siteUrl }, injectTo: 'head' },
        { tag: 'script', attrs: { type: 'application/ld+json' }, children: JSON.stringify(application).replace(/</g, '\\u003c'), injectTo: 'head' },
      ];
    },
    generateBundle() {
      const guideDirectory = resolve(process.cwd(), 'docs/uder-guide');
      const markdown = readFileSync(resolve(guideDirectory, 'user-guide.md'), 'utf8');
      const images = new Map<string, { width: number; height: number }>();
      for (const filename of readdirSync(guideDirectory).filter((name) => name.endsWith('.png'))) {
        const source = readFileSync(resolve(guideDirectory, filename));
        images.set(`./${filename}`, { width: source.readUInt32BE(16), height: source.readUInt32BE(20) });
        this.emitFile({ type: 'asset', fileName: `guide/${filename}`, source });
      }
      this.emitFile({ type: 'asset', fileName: 'guide/index.html', source: renderStaticGuide(siteUrl, markdown, images) });
      if (!siteUrl) return;
      const builder = new XMLBuilder({ ignoreAttributes: false, format: true });
      const xml = builder.build({
        '?xml': { '@_version': '1.0', '@_encoding': 'UTF-8' },
        urlset: { '@_xmlns': 'http://www.sitemaps.org/schemas/sitemap/0.9', url: [{ loc: siteUrl }, { loc: new URL('guide/', siteUrl).href }] },
      });
      this.emitFile({ type: 'asset', fileName: 'sitemap.xml', source: xml });
    },
  };
}

// Relative base keeps the build portable: works on GitHub Pages project sites,
// user sites, and when opened from any sub-path.
export default defineConfig(({ mode }) => {
  const configuredUrl = loadEnv(mode, process.cwd(), 'VITE_').VITE_SITE_URL;
  let siteUrl: string | undefined;
  if (configuredUrl) {
    const url = new URL(configuredUrl);
    if (!['http:', 'https:'].includes(url.protocol) || url.username || url.password || url.search || url.hash) {
      throw new Error('VITE_SITE_URL must be an HTTP(S) site URL without credentials, query, or fragment.');
    }
    if (!url.pathname.endsWith('/')) url.pathname += '/';
    siteUrl = url.href;
  }
  return {
    base: './',
    plugins: [react(), searchMetadata(siteUrl)],
    // The repository lives behind a directory junction; without this Vite resolves
    // sources to the link target and cannot find them during dev.
    resolve: {
      preserveSymlinks: true,
    },
    server: {
      watch: {
        ignored: ['**/data/*.csv'],
      },
    },
    build: {
      outDir: 'dist',
      sourcemap: false,
    },
  };
});
