// The in-app documentation sources (spec 069): every docs/*.md as raw text and every docs/images/* as a URL,
// bundled by Vite. Keys are file names relative to docs/ (e.g. 'README.md', 'stream-pack.md', '02-stream-pack.svg').
const md = import.meta.glob('../../docs/**/*.md', { query: '?raw', import: 'default', eager: true }) as Record<string, string>;
const img = import.meta.glob('../../docs/images/*', { query: '?url', import: 'default', eager: true }) as Record<string, string>;

const strip = (prefix: string, rec: Record<string, string>) =>
  Object.fromEntries(Object.entries(rec).map(([k, v]) => [k.slice(k.indexOf(prefix) + prefix.length), v]));

/** Markdown text by file name relative to docs/. */
export const DOC_SOURCES: Record<string, string> = strip('/docs/', md);
/** Image URL by file name relative to docs/images/. */
export const DOC_IMAGES: Record<string, string> = strip('/docs/images/', img);
