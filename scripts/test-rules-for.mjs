// Unit tests for rulesFor in src/lib/identity.ts (spec 071 F3)
import { readFileSync, mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { execFileSync } from 'node:child_process';
import assert from 'node:assert/strict';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const tmp = mkdtempSync(join(tmpdir(), 'pulse-rf-'));
const out = join(tmp, 'identity.mjs');
execFileSync(join(root, 'node_modules/.bin/esbuild'), [
  join(root, 'src/lib/identity.ts'), '--bundle', '--format=esm', `--outfile=${out}`,
], { stdio: 'pipe' });
const I = await import(out);

const asEv = (s) => ({ ...s.fields, _raw: s.raw, src_ip: s.src_ip });
const exact = (list, text, e) =>
  Array.isArray(list) && list.length > 0 && list.every((c) => I.applyRule(c.spec, e) === text);

const pan = readFileSync(join(root, 'scripts/fixtures/capture-pan-071.ndjson'), 'utf8')
  .trim()
  .split('\n')
  .map((l) => JSON.parse(l));
const sm = I.samplesFromCapture(pan);
const ePan = asEv(sm[0]);
const serial = sm[0].raw.split(',')[2];
const selPan = { text: serial, start: sm[0].raw.indexOf(serial) };
const lPan = I.rulesFor(selPan, ePan, sm);
assert.ok(exact(lPan, serial, ePan) && lPan[0]?.spec === 'csv:2', `PAN serial → csv:2 first (${lPan.map((c) => c.spec).join(', ')})`);

const forti = Array.from({ length: 6 }, (_, i) => ({
  raw: `date=2026-12-01 time=10:00:0${i} devname="FG-PAR-0${i % 3}" devid="FGT60F${i % 3}" type="traffic" srcip=10.0.0.${i}`,
  fields: { host: 'localhost' },
  src_ip: '10.9.9.9',
}));
const eF = asEv(forti[0]);
const selF = { text: 'FG-PAR-00', start: forti[0].raw.indexOf('FG-PAR-00') };
const lF = I.rulesFor(selF, eF, forti);
assert.ok(exact(lF, 'FG-PAR-00', eF) && lF[0]?.spec === 'kv:devname', `devname → kv:devname first (${lF.map((c) => c.spec).join(', ')})`);

const win = Array.from({ length: 6 }, (_, i) => ({
  raw: `An account was logged on. Logon Type: 3`,
  fields: { Computer: `WS-0${i % 3}`, EventCode: '4624' },
  src_ip: '',
}));
const eW = asEv(win[0]);
const lW = I.rulesFor({ text: 'WS-00', field: 'Computer' }, eW, win);
assert.ok(exact(lW, 'WS-00', eW) && lW[0]?.spec === 'field:Computer', `field click → field:Computer first (${lW.map((c) => c.spec).join(', ')})`);

const free = Array.from({ length: 6 }, (_, i) => ({
  raw: `login ok from node nd${i % 3}x7 after 12 ms`,
  fields: {},
  src_ip: '',
}));
const eR = asEv(free[0]);
const selR = { text: 'nd0x7', start: free[0].raw.indexOf('nd0x7') };
const lR = I.rulesFor(selR, eR, free);
assert.ok(exact(lR, 'nd0x7', eR) && lR.some((c) => c.spec.startsWith('regex:')), `free text → regex (${lR.map((c) => c.spec).join(', ')})`);

const longRaw = 'prefix ' + 'x'.repeat(300) + ' suffix';
const longSel = { text: 'x'.repeat(300), start: 7 };
const longSample = [{ raw: longRaw, fields: {}, src_ip: '' }];
const eLong = asEv(longSample[0]);
const truncated = 'x'.repeat(253);
const lLong = I.rulesFor(longSel, eLong, longSample);
assert.ok(exact(lLong, truncated, eLong), 'selection capped at 253 characters');

const ranked = I.candidates(sm);
const c2 = ranked.find((c) => c.spec === 'csv:2')?.score;
assert.equal(ranked[0]?.score, c2, 'candidates() ranking unchanged (csv:2 ties top)');

console.log('rulesFor OK');