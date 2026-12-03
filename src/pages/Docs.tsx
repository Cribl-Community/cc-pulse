// In-app documentation (spec 069, Built-in Doc template): page navigation · reading column · "On this page" rail.
// The page navigation is a vertical Capra TabNav (a menu of links; groups list their pages inline), not a Tree:
// Tree is a multi-select control and shows a checkbox on every row.
import { useEffect, useLayoutEffect, useMemo, useRef, useState, type MouseEvent } from 'react';
import { createPortal } from 'react-dom';
import { Navigate, useLocation, useNavigate, useParams } from 'react-router-dom';
import { IconButton, Prose, TabNav, TableOfContents, notProseClassName, type TabNavItemType } from '@capra/core';
import { Check, Copy } from '@capra/icons';
import { DOCS_TREE, docPage, type DocPage } from '../lib/docsTree';
import { renderDoc } from '../lib/docsRender';
import { DOC_IMAGES, DOC_SOURCES } from '../lib/docsContent';

/** The route of a doc page: the index is /docs, every other page /docs/<slug>. */
export const docPath = (slug: string) => (slug === 'index' ? '/docs' : `/docs/${slug}`);

const NAV_ITEMS: TabNavItemType[] = DOCS_TREE.map((g) => ({
  key: g.key,
  name: g.title,
  subItems: g.pages.map((p) => ({ key: p.slug, name: p.title, href: docPath(p.slug) })),
}));

/** TabNav's active key for a page: "<group>::<page>". */
export const navKey = (slug: string) => `${DOCS_TREE.find((g) => g.pages.some((p) => p.slug === slug))?.key ?? ''}::${slug}`;

export function Docs() {
  const { slug } = useParams();
  const page = docPage(slug ?? 'index');
  if (!page || slug === 'index') return <Navigate to="/docs" replace />;
  return <DocsPage page={page} />;
}

function CopyButton({ text }: { text: string }) {
  const [copied, setCopied] = useState(false);
  useEffect(() => {
    if (!copied) return;
    const t = setTimeout(() => setCopied(false), 1500);
    return () => clearTimeout(t);
  }, [copied]);
  return (
    <IconButton icon={copied ? Check : Copy} aria-label={copied ? 'Copied' : 'Copy code'} variant="tertiary" size="sm"
      onClick={() => { void navigator.clipboard?.writeText(text).then(() => setCopied(true), () => undefined); }} />
  );
}

function DocsPage({ page }: { page: DocPage }) {
  const navigate = useNavigate();
  const { pathname, hash } = useLocation();
  const contentRef = useRef<HTMLDivElement>(null);
  const doc = useMemo(() => renderDoc(DOC_SOURCES[page.file] ?? `# ${page.title}\n\nThis page is missing.`, { images: DOC_IMAGES }), [page]);
  const [codeBlocks, setCodeBlocks] = useState<{ host: HTMLElement; text: string }[]>([]);

  // Each code block gets a line-number gutter and a copy button (rendered into the block with a portal).
  useLayoutEffect(() => {
    const root = contentRef.current;
    if (!root) return;
    const found: { host: HTMLElement; text: string }[] = [];
    root.querySelectorAll<HTMLElement>('.pulse-code').forEach((block) => {
      const text = block.querySelector('code')?.textContent ?? '';
      if (!block.querySelector('.pulse-code-gutter')) {
        const gutter = document.createElement('div');
        gutter.className = 'pulse-code-gutter';
        gutter.setAttribute('aria-hidden', 'true');
        gutter.textContent = text.split('\n').map((_, i) => String(i + 1)).join('\n');
        block.prepend(gutter);
      }
      let host = block.querySelector<HTMLElement>('.pulse-code-copy');
      if (!host) {
        host = document.createElement('div');
        host.className = `pulse-code-copy ${notProseClassName}`;
        block.append(host);
      }
      found.push({ host, text });
    });
    setCodeBlocks(found);
  }, [doc.html]);

  // Top of the page on a page change; the heading when the URL has a hash.
  useEffect(() => {
    const id = hash ? decodeURIComponent(hash.slice(1)) : '';
    const target = id ? document.getElementById(id) : null;
    if (target) { target.scrollIntoView({ block: 'start' }); return; }
    contentRef.current?.closest('.main')?.scrollTo?.(0, 0);
    window.scrollTo(0, 0);
  }, [page.slug, hash]);

  // One handler for every link in the reading column: in-app links go through the router, external ones open a new tab.
  const onClick = (e: MouseEvent<HTMLDivElement>) => {
    if (e.defaultPrevented || e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
    const a = (e.target as HTMLElement).closest?.('a');
    const href = a?.getAttribute('href');
    if (!a || !href) return;
    if (/^[a-z][a-z0-9+.-]*:/i.test(href) || href.startsWith('//')) {
      e.preventDefault();
      window.open(a.href, '_blank', 'noopener,noreferrer');
      return;
    }
    e.preventDefault();
    navigate(href.startsWith('#') ? `${pathname}${href}` : href);
  };

  return (
    <div className="docs">
      <div className="docs-nav">
        <TabNav tabPlacement="vertical" aria-label="Documentation pages" items={NAV_ITEMS} activeKey={navKey(page.slug)} wrap={false} />
      </div>
      <div className="docs-reading" ref={contentRef} onClick={onClick}>
        <Prose as="article">
          <div key={page.file} dangerouslySetInnerHTML={{ __html: doc.html }} />
        </Prose>
        {codeBlocks.map((b, i) => createPortal(<CopyButton text={b.text} />, b.host, `copy-${page.slug}-${i}`))}
      </div>
      <aside className="docs-toc">
        <TableOfContents key={page.slug} contentRef={contentRef} startingLevel={2} endingLevel={3} />
      </aside>
    </div>
  );
}
