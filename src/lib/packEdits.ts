/* Spec 043 D7: tell whether the pack on a group was edited by the user. Pure: takes the files of the shipped pack
   and of the pack on the group (path → YAML text) and returns the differences by parsed value. */
import { parseYaml, type Y } from './miniYaml';

export type PackEdit = { file: string; path: string; shipped: unknown; onGroup: unknown };

/* ---------- .crbl = gzipped tar ---------- */

/** Reads the regular files of a tar archive into path → text. */
export function untar(tar: Uint8Array): Record<string, string> {
  const out: Record<string, string> = {};
  const dec = new TextDecoder();
  const str = (b: Uint8Array, a: number, n: number) => dec.decode(b.subarray(a, a + n)).replace(/\0.*$/s, '');
  let pos = 0, longName = '';
  while (pos + 512 <= tar.length) {
    const h = tar.subarray(pos, pos + 512);
    if (h.every((x) => x === 0)) break;
    const size = parseInt(str(h, 124, 12).trim() || '0', 8) || 0;
    const type = String.fromCharCode(h[156] || 48);
    const prefix = str(h, 345, 155);
    let name = str(h, 0, 100);
    if (prefix) name = `${prefix}/${name}`;
    const data = tar.subarray(pos + 512, pos + 512 + size);
    pos += 512 + Math.ceil(size / 512) * 512;
    if (type === 'L') { longName = dec.decode(data).replace(/\0.*$/s, ''); continue; }
    if (longName) { name = longName; longName = ''; }
    if (type === '0' || type === '\0') out[name.replace(/^\.\//, '')] = dec.decode(data);
  }
  return out;
}

/** Unpacks a .crbl export (gzip + tar) into path → text. */
export async function unpackCrbl(bytes: ArrayBuffer | Uint8Array): Promise<Record<string, string>> {
  const src = bytes instanceof Uint8Array ? bytes : new Uint8Array(bytes);
  const gz = src[0] === 0x1f && src[1] === 0x8b;
  if (!gz) return untar(src);
  const stream = new Blob([src as BlobPart]).stream().pipeThrough(new DecompressionStream('gzip'));
  return untar(new Uint8Array(await new Response(stream).arrayBuffer()));
}

/* ---------- comparison ---------- */

const PULSE_VARS = new Set(['PULSE_WORKER_GROUP', 'PULSE_KEYS']);
const isVarsFile = (f: string) => /(^|\/)vars\.yml$/.test(f);
/** Pulse's own writes: the value of the two variables it sets, and the label/description/tags its PATCH rewrites. */
const pulseOwn = (file: string, path: string) => {
  if (!isVarsFile(file)) return false;
  const m = /^([^.[]+)\.(\w+)$/.exec(path);
  return !!m && PULSE_VARS.has(m[1]) && ['value', 'label', 'description', 'tags'].includes(m[2]);
};

const isObj = (v: unknown): v is Record<string, unknown> => !!v && typeof v === 'object' && !Array.isArray(v);

function walk(a: unknown, b: unknown, path: string, out: { path: string; shipped: unknown; onGroup: unknown }[]) {
  if (Array.isArray(a) && Array.isArray(b)) {
    for (let i = 0; i < Math.max(a.length, b.length); i++) walk(a[i], b[i], `${path}[${i}]`, out);
  } else if (isObj(a) && isObj(b)) {
    for (const k of new Set([...Object.keys(a), ...Object.keys(b)])) walk(a[k], b[k], path ? `${path}.${k}` : k, out);
  } else if (a !== b && !(a == null && b == null)) out.push({ path, shipped: a, onGroup: b });
}

const parse = (t: string): Y | { raw: string } => { try { return parseYaml(t); } catch { return { raw: t }; } };

export function packEdits(shipped: Record<string, string>, onGroup: Record<string, string>): PackEdit[] {
  const rows: PackEdit[] = [];
  for (const file of [...new Set([...Object.keys(shipped), ...Object.keys(onGroup)])].sort()) {
    const d: { path: string; shipped: unknown; onGroup: unknown }[] = [];
    walk(file in shipped ? parse(shipped[file]) : undefined, file in onGroup ? parse(onGroup[file]) : undefined, '', d);
    for (const r of d) if (!pulseOwn(file, r.path)) rows.push({ file, ...r });
  }
  return rows;
}

/** The files a 409 from export?mode=merge_safe names as conflicting (any quoted/bare path in the answer). */
export function conflictFiles(body: string): string[] {
  const found = new Set<string>();
  for (const m of body.matchAll(/[\w@.\-/]+\.(?:ya?ml|json|csv|md|js|conf)\b/g)) found.add(m[0].replace(/^\.\//, ''));
  return [...found];
}

/** Edits among the `files` (suffix match; all files when empty) between the default_only and merge exports. */
export function editsIn(defaultOnly: Record<string, string>, merge: Record<string, string>, files: string[]): PackEdit[] {
  const pick = (r: Record<string, string>) => Object.fromEntries(Object.entries(r).filter(([k]) =>
    !files.length || files.some((f) => k === f || k.endsWith(`/${f}`) || f.endsWith(`/${k}`))));
  return packEdits(pick(defaultOnly), pick(merge));
}
