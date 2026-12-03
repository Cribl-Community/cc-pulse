// Markdown renderer for the in-app docs (spec 069 D4), built on `marked` (pinned dependency).
// Pure: no React, no import.meta. Links, images, headings and code fences are rewritten with marked's
// walkTokens and renderer hooks, never by post-processing the HTML.
import { Marked, type Token, type Tokens } from 'marked';
import { docPage } from './docsTree';

const esc = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
const unesc = (s: string) => s.replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&#39;/g, "'").replace(/&amp;/g, '&');
const isExternal = (href: string) => /^https?:\/\//i.test(href);

export function docHref(href: string): string {
  if (isExternal(href)) return href;
  if (href.startsWith('/')) return href;
  const m = /^(?:\.\/)?([A-Za-z0-9_-]+)\.md(#.*)?$/.exec(href);
  if (m) {
    const slug = m[1] === 'README' ? 'index' : m[1];
    if (docPage(slug)) return (slug === 'index' ? '/docs' : `/docs/${slug}`) + (m[2] ?? '');
  }
  return href;
}

type Opts = { images: Record<string, string> };

/** The visible text of a run of inline tokens (no markup). */
function plain(tokens: Token[] | undefined): string {
  return (tokens ?? [])
    .map((t) => {
      const g = t as Tokens.Generic;
      if (g.type === 'image') return g.text ?? '';
      if (g.tokens?.length) return plain(g.tokens);
      return unesc(g.text ?? g.raw ?? '');
    })
    .join('')
    .trim();
}

type HeadingToken = Tokens.Heading & { id?: string };

export function renderDoc(md: string, opts: Opts): { html: string; title: string } {
  let title = '';
  const ids = new Map<string, number>();

  const marked = new Marked({
    gfm: true,
    walkTokens(token) {
      if (token.type === 'heading') {
        const h = token as HeadingToken;
        const text = plain(h.tokens);
        if (h.depth === 1 && !title) title = text;
        let id = text.toLowerCase().replace(/[^\w\s-]/g, '').trim().replace(/\s+/g, '-') || 'section';
        const n = ids.get(id) ?? 0;
        ids.set(id, n + 1);
        if (n) id = `${id}-${n}`;
        h.id = id;
      } else if (token.type === 'link') {
        const l = token as Tokens.Link;
        l.href = docHref(l.href);
      } else if (token.type === 'image') {
        const im = token as Tokens.Image;
        const m = /^(?:\.\/)?(?:docs\/)?images\/(.+)$/.exec(im.href);
        if (m) im.href = opts.images[m[1]] ?? im.href;
      }
    },
    renderer: {
      heading(token) {
        const h = token as HeadingToken;
        return `<h${h.depth} id="${esc(h.id ?? '')}">${this.parser.parseInline(h.tokens)}</h${h.depth}>\n`;
      },
      link({ href, tokens }) {
        const ext = isExternal(href) ? ' target="_blank" rel="noopener noreferrer"' : '';
        return `<a href="${esc(href)}"${ext}>${this.parser.parseInline(tokens)}</a>`;
      },
      image({ href, text }) {
        return `<img src="${esc(href)}" alt="${esc(text)}">`;
      },
      code({ text, lang }) {
        const l = (lang ?? '').trim().split(/\s+/)[0];
        return `<div class="pulse-code" data-lang="${esc(l)}"><pre><code>${esc(text)}</code></pre></div>\n`;
      },
      // Raw HTML in the Markdown is shown as text, not injected.
      html({ text }) {
        return esc(text);
      },
      list({ ordered, start, items }) {
        const tag = ordered ? 'ol' : 'ul';
        const from = ordered && start !== '' && start !== 1 ? ` start="${start}"` : '';
        return `<${tag}${from}>${items.map((it) => this.listitem(it)).join('')}</${tag}>\n`;
      },
      listitem(item) {
        // Compact markup: a tight item's text and its nested list sit on separate lines inside <li>.
        const inner = item.tokens.map((t) => this.parser.parse([t])).join('\n');
        return `<li>${inner.replace(/\n$/, '')}</li>`;
      },
    },
  });

  const html = marked.parse(md.replace(/\r\n?/g, '\n'), { async: false }) as string;
  return { html: html.trim(), title };
}
