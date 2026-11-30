import { Children, useEffect, useRef, useState, type ReactNode } from 'react';
import ReactMarkdown from 'react-markdown';
import type { ISODate, PlanYearRange } from '../domain/types';
import { TopBarBrand } from './TopBar';
import { Footer } from './Footer';
import guide from '../../docs/uder-guide/user-guide.md?raw';

const screenshots = import.meta.glob<string>('../../docs/uder-guide/*.png', { eager: true, query: '?url', import: 'default' });

function headingId(children: ReactNode): string {
  return Children.toArray(children).map((child) => typeof child === 'string' ? child : '').join('')
    .toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
}

export default function UserGuide({ onBack, range, today }: { onBack: () => void; range: PlanYearRange; today: ISODate }) {
  const backRef = useRef<HTMLButtonElement>(null);
  const contentRef = useRef<HTMLElement>(null);
  const [sections, setSections] = useState<{ id: string; label: string }[]>([]);

  useEffect(() => {
    if (window.location.hash) {
      const target = document.getElementById(window.location.hash.slice(1));
      if (target) target.scrollIntoView();
    } else {
      window.scrollTo(0, 0);
    }
    backRef.current?.focus({ preventScroll: true });
    setSections([...contentRef.current?.querySelectorAll<HTMLHeadingElement>('h2[id]') ?? []].map((heading) => ({
      id: heading.id,
      label: heading.textContent ?? '',
    })));
  }, []);

  return (
    <div className="guide-page">
      <header className="guide-page__bar">
        <TopBarBrand range={range} today={today} showRemaining={false} />
        <button type="button" className="button" onClick={onBack} ref={backRef}>Back</button>
      </header>
      <div className="guide-page__layout">
        <nav className="guide-page__index" aria-label="Guide sections">
          <strong>On this page</strong>
          <ul>
            {sections.map((section) => <li key={section.id}><a href={`#${section.id}`}>{section.label}</a></li>)}
          </ul>
        </nav>
        <main className="guide-page__content" ref={contentRef}>
          <ReactMarkdown components={{
            h2: ({ children }) => <h2 id={headingId(children)}>{children}</h2>,
            img: ({ src, alt }) => {
              const path = src?.startsWith('./') ? `../../docs/uder-guide/${src.slice(2)}` : '';
              return <img src={screenshots[path] ?? src} alt={alt ?? ''} loading="lazy" decoding="async" />;
            },
          }}>
            {guide}
          </ReactMarkdown>
        </main>
      </div>
      <Footer />
    </div>
  );
}