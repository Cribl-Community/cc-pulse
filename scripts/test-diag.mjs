// Spec 061 unit tests: zipStore (CRC-32, round trip through the system unzip), the privacy helpers (email masking,
// name hashing, secret redaction), the CSV reader, the file name and the in-memory client error buffer.
import { execFileSync } from 'node:child_process';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import assert from 'node:assert/strict';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const tmp = mkdtempSync(join(tmpdir(), 'pulse-diag-'));
const load = async (src, tag) => {
  const out = join(tmp, `${tag}.mjs`);
  execFileSync(join(root, 'node_modules/.bin/esbuild'), [join(root, src), '--bundle', '--format=esm', '--platform=neutral',
    '--define:import.meta.env.DEV=false', `--outfile=${out}`, '--log-level=error'], { stdio: 'pipe' });
  return import(out);
};
let n = 0;
const t = (name, fn) => { fn(); n++; console.log(`ok ${name}`); };
try {
  const Z = await load('src/lib/zip.ts', 'zip');
  const P = await load('src/lib/diagPrivacy.ts', 'privacy');
  const E = await load('src/lib/clientErrors.ts', 'errors');
  globalThis.window = { CRIBL_API_URL: 'https://org.example.invalid/api/v1', addEventListener() {}, removeEventListener() {} };
  const D = await load('src/lib/diag.ts', 'diag');

  t('crc32 of "123456789" is cbf43926', () => assert.equal(Z.crc32(new TextEncoder().encode('123456789')).toString(16), 'cbf43926'));
  t('zipStore: an empty archive is the 22-byte end record', () => assert.equal(Z.zipStore([]).length, 22));
  t('zipStore round trip through unzip (UTF-8 body, binary, nested dir)', () => {
    const files = [{ name: 'README.md', data: '# hi\n' }, { name: 'search/x.json', data: '{"m":"o…@corp.example ✓ é"}' }, { name: 'b.bin', data: new Uint8Array([0, 1, 254, 255]) }];
    const zp = join(tmp, 'a.zip');
    writeFileSync(zp, Z.zipStore(files, new Date('2026-11-29T12:47:10Z')));
    assert.match(execFileSync('unzip', ['-t', zp], { encoding: 'utf8' }), /No errors detected/);
    for (const f of files) {
      const want = typeof f.data === 'string' ? Buffer.from(f.data, 'utf8') : Buffer.from(f.data);
      assert.ok(execFileSync('unzip', ['-p', zp, f.name]).equals(want), f.name);
    }
  });

  t('maskEmails: first letter + … @domain, idempotent, URLs untouched', () => {
    const s = 'to ops.lead@corp.example and a@b.io; see https://x.example/a@ (no domain)';
    const m = P.maskEmails(s);
    assert.equal(m, 'to o…@corp.example and a…@b.io; see https://x.example/a@ (no domain)');
    assert.equal(P.maskEmails(m), m);
  });
  t('nameHash: h:<8 hex>, stable per salt, different across salts', () => {
    assert.match(P.nameHash('web-1', 's1'), /^h:[0-9a-f]{8}$/);
    assert.equal(P.nameHash('web-1', 's1'), P.nameHash('web-1', 's1'));
    assert.notEqual(P.nameHash('web-1', 's1'), P.nameHash('web-1', 's2'));
  });
  t('nameHasher: whole tokens only, longest first, kept config ids stay, JSON-escaped CSV too', () => {
    const { hide, map } = P.nameHasher(['web-1', 'web-10', 'g1', 'x'], 'salt', ['g1']);
    const txt = '"asset":"web-1" web-10 stopped (g1). web-1. "csv":"asset\\nweb-1,o…@c.io\\n" web-100 http:web-1x';
    const out = hide(txt);
    assert.ok(!/web-1[^0x]/.test(out.replace('web-100', '')), out);
    assert.ok(out.includes(map.get('web-10')) && out.includes('(g1)') && out.includes('web-100') && out.includes('web-1x'), out);
    assert.equal((out.match(new RegExp(map.get('web-1'), 'g')) ?? []).length, 3, out);
    assert.ok(!map.has('x'), 'one-letter names are ignored');
  });
  t('redactSecrets: secret-looking string values go, booleans stay', () => {
    const r = P.redactSecrets({ id: 'wh', url: 'https://hook/SECRET', authToken: 'T', nested: [{ password: 'p', ok: 1 }], ai: { apiKeySet: true } });
    assert.deepEqual(r, { id: 'wh', url: '[redacted]', authToken: '[redacted]', nested: [{ password: '[redacted]', ok: 1 }], ai: { apiKeySet: true } });
  });

  t('parseCsv: quotes, doubled quotes, CRLF, trailing newline', () =>
    assert.deepEqual(D.parseCsv('a,b\r\n"x,1","say ""hi"""\n2,\n'), [['a', 'b'], ['x,1', 'say "hi"'], ['2', '']]));
  t('diagFileName: pulse-diag-<org>-<YYYYMMDD-HHMM>.zip (UTC)', () =>
    assert.equal(D.diagFileName('main-clever', Date.parse('2026-11-29T09:05:59Z')), 'pulse-diag-main-clever-20261129-0905.zip'));
  t('orgName: the first label of the Cribl host', () => assert.equal(D.orgName(), 'org'));
  t('looksEmpty flags the spec 057 symptom only', () => {
    assert.ok(D.looksEmpty('Pulse [P ]:  Alerts this run: .  Results: x Incident: …/incidents?asset='));
    assert.ok(!D.looksEmpty('Pulse [P3 noc]: web-1 stopped sending to http:in_x (g1).'));
  });

  t('client errors: capped at 50, oldest dropped, path without query', () => {
    E.clearClientErrors();
    for (let i = 0; i < 60; i++) E.recordApiError('GET', `/m/g/x?i=${i}`, 500, `boom ${i}`);
    const all = E.clientErrors();
    assert.equal(all.length, E.CLIENT_ERRORS_MAX);
    assert.equal(all[0].message, 'boom 10');
    assert.equal(all[49].path, '/m/g/x');
    E.recordThrown('boundary', new Error('render broke'));
    assert.equal(E.clientErrors().at(-1).kind, 'boundary');
    assert.match(E.clientErrors().at(-1).message, /Error: render broke/);
  });
  t('client errors: onerror and unhandledrejection are captured once', () => {
    E.clearClientErrors();
    const h = {};
    const w = { addEventListener: (k, f) => { h[k] = f; }, removeEventListener: (k) => { delete h[k]; } };
    const off = E.installClientErrorCapture(w);
    h.error({ error: new TypeError('x is undefined') });
    h.unhandledrejection({ reason: 'nope' });
    assert.deepEqual(E.clientErrors().map((e) => e.kind), ['onerror', 'unhandledrejection']);
    off();
    assert.equal(Object.keys(h).length, 0);
  });
  console.log(`diag tests OK (${n})`);
} finally {
  rmSync(tmp, { recursive: true, force: true });
}
