// Markdown renderer for Ask Pulse answers, built on `marked` (pinned dependency).
// Model output can echo sender names and other data, so it is stricter than docsRender:
// raw HTML is shown as text, images become their alt text, and only http(s) links are kept.
import { Marked } from 'marked';

const esc = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

const marked = new Marked({
  gfm: true,
  breaks: true,
  renderer: {
    html({ text }) {
      return esc(text);
    },
    image({ text }) {
      return esc(text);
    },
    link({ href, tokens }) {
      const inner = this.parser.parseInline(tokens);
      if (!/^https?:\/\//i.test(href)) return inner;
      return `<a href="${esc(href)}" target="_blank" rel="noopener noreferrer">${inner}</a>`;
    },
    code({ text }) {
      return `<pre><code>${esc(text)}</code></pre>\n`;
    },
  },
});

export function renderAnswer(md: string): string {
  return (marked.parse(md.replace(/\r\n?/g, '\n'), { async: false }) as string).trim();
}
