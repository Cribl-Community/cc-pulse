// T6: parseNamesCsv rejects empty received names and duplicate received keys in one paste.
import { mkdtempSync, readFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const tmp = mkdtempSync(join(tmpdir(), 'pulse-parse-csv-dup-'));
const pkg = JSON.parse(readFileSync(join(root, 'package.json'), 'utf8'));
const esbuild = await import('esbuild');
const out = join(tmp, 'senderNames.mjs');
await esbuild.build({
  entryPoints: [join(root, 'src/lib/senderNames.ts')],
  bundle: true,
  format: 'esm',
  platform: 'neutral',
  outfile: out,
  logLevel: 'silent',
  define: {
    'import.meta.env.BASE_URL': '"/"',
    'import.meta.env.DEV': 'false',
    __APP_ID__: JSON.stringify(pkg.name),
    __APP_VERSION__: JSON.stringify(pkg.version),
  },
});
const N = await import(out);

let fail = 0;
const ok = (cond, msg) => {
  console.log(`${cond ? '✔' : '✘'} ${msg}`);
  if (!cond) fail++;
};

const seen = [{ asset: 'fw-a', input: 'syslog:s' }, { asset: 'fw-b', input: 'syslog:s' }];

const emptyReceived = N.parseNamesCsv(',fw-01\n10.1.2.3,ok', {}, seen);
ok(emptyReceived.rows.length === 1 && emptyReceived.rows[0].asset === '10.1.2.3',
  'empty received is skipped; the next valid row is kept');
ok(emptyReceived.errors.some((e) => e.line === 1 && e.reason === 'empty'),
  'a leading-comma line is rejected with reason empty');

const dupReceived = N.parseNamesCsv('fw-a,first\nfw-b,other\nfw-a,second', {}, seen);
ok(dupReceived.rows.length === 2
  && dupReceived.rows[0].name === 'first'
  && dupReceived.rows[1].asset === 'fw-b',
  'duplicate received keeps the first mapping per key');
ok(dupReceived.errors.some((e) => e.line === 3 && e.reason === 'duplicate received'),
  'the later line for the same received name is flagged duplicate received');

process.exit(fail ? 1 : 0);