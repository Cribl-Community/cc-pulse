/* A small YAML reader for the pack's config files (block maps/sequences, plain/quoted scalars, block scalars,
   simple flow collections). It only has to give equal values for equal YAML, whatever the quoting or folding. */

export type Y = null | boolean | number | string | Y[] | { [k: string]: Y };

const blank = (l: string) => /^\s*(#.*)?$/.test(l);
const indentOf = (l: string) => l.length - l.trimStart().length;

function plain(s: string): Y {
  if (s === '' || s === '~' || s === 'null') return null;
  if (s === 'true') return true;
  if (s === 'false') return false;
  if (/^[-+]?(\d+\.?\d*|\.\d+)([eE][-+]?\d+)?$/.test(s)) return Number(s);
  return s;
}
const stripComment = (s: string) => s.replace(/\s+#.*$/, '').trimEnd();

function quoted(s: string): string {
  if (s[0] === '"') { try { return JSON.parse(s) as string; } catch { return s.slice(1, -1); } }
  return s.slice(1, -1).replace(/''/g, "'");
}
/** Index just past the closing quote of the quoted string starting at 0, or -1. */
function quoteEnd(s: string): number {
  const q = s[0];
  for (let i = 1; i < s.length; i++) {
    if (q === '"' && s[i] === '\\') { i++; continue; }
    if (s[i] === q) { if (q === "'" && s[i + 1] === "'") { i++; continue; } return i + 1; }
  }
  return -1;
}
/** Splits "key: rest" → [key, rest], or null when the text is not a mapping entry. */
function keySplit(s: string): [string, string] | null {
  if (s[0] === '"' || s[0] === "'") {
    const e = quoteEnd(s);
    if (e < 0 || !/^\s*:(\s|$)/.test(s.slice(e))) return null;
    return [quoted(s.slice(0, e)), s.slice(e).replace(/^\s*:/, '').trim()];
  }
  if (/^[[{]/.test(s) || s.startsWith('- ') || s === '-') return null;
  const m = /^(.*?):(\s+|$)/.exec(s);
  return m ? [m[1].trim(), s.slice(m[0].length)] : null;
}

function flow(src: string): Y {
  let i = 0;
  const ws = () => { while (i < src.length && /\s/.test(src[i])) i++; };
  const scalar = (isKey: boolean): Y => {
    ws();
    if (src[i] === '"' || src[i] === "'") { const e = quoteEnd(src.slice(i)); const t = src.slice(i, i + e); i += e; return quoted(t); }
    const st = i;
    while (i < src.length && !(',]}'.includes(src[i]) || (isKey && src[i] === ':' && /\s|$/.test(src[i + 1] ?? ' ')))) i++;
    return plain(src.slice(st, i).trim());
  };
  const value = (): Y => {
    ws();
    if (src[i] === '[') {
      i++; const out: Y[] = [];
      for (;;) { ws(); if (src[i] === ']') { i++; return out; } out.push(value()); ws(); if (src[i] === ',') i++; else if (src[i] !== ']') return out; }
    }
    if (src[i] === '{') {
      i++; const out: { [k: string]: Y } = {};
      for (;;) {
        ws(); if (src[i] === '}') { i++; return out; }
        const k = scalar(true); ws();
        if (src[i] === ':') { i++; out[String(k)] = value(); } else out[String(k)] = null;
        ws(); if (src[i] === ',') i++; else if (src[i] !== '}') return out;
      }
    }
    return scalar(false);
  };
  return value();
}

const balanced = (v: string) => { let d = 0; for (const c of v) { if ('[{'.includes(c)) d++; else if (']}'.includes(c)) d--; } return d <= 0; };

export function parseYaml(text: string): Y {
  const lines = text.replace(/\r\n?/g, '\n').split('\n');
  let p = 0;
  const skip = () => { while (p < lines.length && blank(lines[p])) p++; };

  /** The scalar after "key:" / "- ", with its continuation lines (indented deeper than `ind`). */
  const inline = (rest: string, ind: number): Y => {
    if (/^[|>]/.test(rest)) {
      const fold = rest[0] === '>', chomp = /-/.test(rest) ? 'strip' : /\+/.test(rest) ? 'keep' : 'clip';
      const body: string[] = [];
      while (p < lines.length && (lines[p].trim() === '' || indentOf(lines[p]) > ind)) body.push(lines[p++]);
      while (body.length && body[body.length - 1].trim() === '') body.pop();
      const pad = Math.min(...body.filter((l) => l.trim()).map(indentOf), Infinity);
      const rows = body.map((l) => (l.trim() ? l.slice(pad) : ''));
      let s = fold ? rows.reduce((a, r, k) => (k === 0 ? r : a + (r === '' || rows[k - 1] === '' ? (r === '' ? '' : '\n') : r.startsWith(' ') ? '\n' : ' ') + r), '') : rows.join('\n');
      if (chomp !== 'strip' && rows.length) s += '\n';
      return s;
    }
    let s = rest;
    const first = rest[0];
    const needsClose = (v: string) => (first === '"' || first === "'") ? quoteEnd(v) < 0 : (first === '[' || first === '{') && !balanced(v);
    for (;;) {
      skip();
      const more = p < lines.length && indentOf(lines[p]) > ind;
      if (!more && !(s && needsClose(s))) break;
      if (!more) break;
      s += ' ' + lines[p++].trim();
    }
    if (first === '"' || first === "'") { const e = quoteEnd(s); return quoted(e > 0 ? s.slice(0, e) : s); }
    if (first === '[' || first === '{') return flow(stripComment(s));
    return plain(stripComment(s));
  };
  let block: (ind: number) => Y = () => null; // set below: block, map and seq call each other
  const child = (ind: number, rest: string): Y => {
    if (rest !== '' && !rest.startsWith('#')) return inline(rest, ind);
    skip();
    if (p >= lines.length) return null;
    const n = indentOf(lines[p]);
    if (n > ind || (n === ind && /^-(\s|$)/.test(lines[p].trim()))) return block(n);
    return null;
  };
  const map = (ind: number): Y => {
    const out: { [k: string]: Y } = {};
    for (;;) {
      skip();
      if (p >= lines.length || indentOf(lines[p]) !== ind) break;
      const kv = keySplit(lines[p].trim());
      if (!kv || /^-(\s|$)/.test(lines[p].trim())) break;
      p++;
      out[kv[0]] = child(ind, kv[1]);
    }
    return out;
  };
  const seq = (ind: number): Y => {
    const out: Y[] = [];
    for (;;) {
      skip();
      if (p >= lines.length || indentOf(lines[p]) !== ind || !/^-(\s|$)/.test(lines[p].trim())) break;
      const rest = lines[p].trim().slice(1).trimStart();
      if (rest === '' || rest.startsWith('#')) { p++; out.push(child(ind, '')); continue; }
      if (keySplit(rest)) {
        const col = lines[p].length - rest.length;
        lines[p] = ' '.repeat(col) + rest;
        out.push(map(col));
      } else { p++; out.push(inline(rest, ind)); }
    }
    return out;
  };
  block = (ind: number): Y => {
    skip();
    if (p >= lines.length) return null;
    const t = lines[p].trim();
    return t === '-' || t.startsWith('- ') ? seq(indentOf(lines[p])) : keySplit(t) ? map(indentOf(lines[p])) : (p++, inline(stripComment(t), ind - 1));
  };
  skip();
  return p >= lines.length ? null : block(indentOf(lines[p]));
}
