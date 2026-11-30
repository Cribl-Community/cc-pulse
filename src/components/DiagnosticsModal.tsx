// Spec 061 D1: the Download diagnostics… modal (Setup's Search card menu, the Health check header, the error page).
// Read-only: building the bundle makes GETs (plus the KV key list), never a search job, never a write. The zip is
// handed over as a Blob URL with <a download>, which App Platform allows from the iframe; nothing goes to storage.
import { useRef, useState } from 'react';
import { Alert, Button, Checkbox, Modal, Progress, Switch, Tag, Text, TextArea, type TagColor } from '@capra/core';
import { buildDiag, diagFileName, DIAG_SECTIONS, type DiagResult, type DiagSection, type SectionState } from '../lib/diag';
import { zipStore } from '../lib/zip';
import { hostMode } from '../lib/host';

const TONE: Record<SectionState, TagColor> = { waiting: 'default', reading: 'info', done: 'success', partial: 'warning', failed: 'danger', excluded: 'default' };
const LABEL: Record<SectionState, string> = { waiting: 'Waiting', reading: 'Reading…', done: 'Read', partial: 'Partly read', failed: 'Failed', excluded: 'Left out' };
const ALL = DIAG_SECTIONS.map((s) => s.id);

/** Saves bytes as a file: a Blob URL and a temporary <a download>, revoked a minute later. */
function saveBytes(bytes: Uint8Array, name: string) {
  const url = URL.createObjectURL(new Blob([bytes as Uint8Array<ArrayBuffer>], { type: 'application/zip' }));
  const a = document.createElement('a');
  a.href = url; a.download = name; a.rel = 'noopener';
  document.body.appendChild(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 60_000);
}

/** `rollupReadyAtS`: spec 063 D5, the rollup's warm-up end the page already knows (the bundle's Mode row). */
export function DiagnosticsModal({ onClose, rollupReadyAtS }: { onClose: () => void; rollupReadyAtS?: number }) {
  const [sections, setSections] = useState<DiagSection[]>(ALL);
  const [hideEmails, setHideEmails] = useState(true);
  const [hideNames, setHideNames] = useState(false);
  const [states, setStates] = useState<Partial<Record<DiagSection, SectionState>>>({});
  const [busy, setBusy] = useState(false);
  const [result, setResult] = useState<DiagResult | null>(null);
  const [err, setErr] = useState('');
  const [copy, setCopy] = useState<'' | 'copied' | 'blocked'>('');
  const [saved, setSaved] = useState('');
  const run = useRef(0);
  const demo = hostMode() === 'demo';

  // A changed option makes the bundle built so far stale: it is dropped, so Download always matches what is shown.
  const reset = () => { setResult(null); setStates({}); setCopy(''); setSaved(''); setErr(''); };
  const flip = (id: DiagSection) => { reset(); setSections((s) => (s.includes(id) ? s.filter((x) => x !== id) : [...s, id])); };

  const collect = async () => {
    const mine = ++run.current;
    reset(); setBusy(true);
    try {
      const r = await buildDiag({ hideEmails, hideNames, sections, rollupReadyAtS, onProgress: (id, st) => { if (run.current === mine) setStates((s) => ({ ...s, [id]: st })); } });
      if (run.current === mine) setResult(r);
    } catch (e) {
      if (run.current === mine) setErr(e instanceof Error ? e.message : String(e));
    } finally { if (run.current === mine) setBusy(false); }
  };
  const download = () => {
    if (!result) return;
    const name = diagFileName(result.org, Date.parse(result.generatedAt));
    try { saveBytes(zipStore(result.files, new Date(result.generatedAt)), name); setSaved(name); }
    catch (e) { setErr(`The download did not start: ${e instanceof Error ? e.message : String(e)}`); }
  };
  const copySummary = async () => {
    if (!result) return;
    try { await navigator.clipboard.writeText(result.summary); setCopy('copied'); }
    catch { setCopy('blocked'); }
  };

  const included = DIAG_SECTIONS.filter((s) => sections.includes(s.id));
  const landed = included.filter((s) => ['done', 'partial', 'failed'].includes(states[s.id] ?? '')).length;
  const pct = included.length ? Math.round((100 * landed) / included.length) : 0;
  const anyBad = included.some((s) => states[s.id] === 'failed' || states[s.id] === 'partial');
  const footer = result
    ? <><Button variant="secondary" onClick={onClose}>Close</Button>
      <Button variant="secondary" onClick={() => { void copySummary(); }}>Copy summary</Button>
      <Button onClick={download}>Download</Button></>
    : <><Button variant="secondary" onClick={onClose}>Cancel</Button>
      <Button disabled={busy || sections.length === 0} onClick={() => { void collect(); }}>{busy ? 'Collecting…' : 'Collect'}</Button></>;

  return (
    <Modal isOpen size="md" title="Download diagnostics" onClose={onClose} footer={footer}>
      <div className="stack">
        <Text variant="body-sm-normal" color="subtle">
          One zip to send to whoever supports you, with a summary and a triage guide an AI can follow. Pulse only reads:
          no search job is started and nothing is written. Secrets and notification target settings are never included.
        </Text>
        {demo && <Alert appearance="info" title="Demo data">There is no Cribl behind the demo, so the Cribl sections of the bundle come back empty.</Alert>}
        <div className="stack-sm" role="group" aria-label="Sections">
          <Text variant="body-sm-semibold">Sections</Text>
          {DIAG_SECTIONS.map((s) => {
            const st = states[s.id];
            return (
              <div key={s.id} className="row">
                <Checkbox checked={sections.includes(s.id)} disabled={busy} onChange={() => flip(s.id)}>{s.label}</Checkbox>
                <Text variant="body-xs-normal" color="subtle">{s.files}</Text>
                <span className="sp" />
                {st && st !== 'waiting' ? <Tag size="sm" color={TONE[st]}>{LABEL[st]}</Tag> : null}
              </div>);
          })}
        </div>
        <div className="stack-sm" role="group" aria-label="Privacy">
          <Text variant="body-sm-semibold">Privacy</Text>
          <div className="row">
            <Switch aria-label="Hide email addresses" checked={hideEmails} disabled={busy} onChange={(e) => { reset(); setHideEmails(e.target.checked); }} />
            <Text>Hide email addresses</Text>
            <Text variant="body-xs-normal" color="subtle">{'ops.lead@corp.example → o…@corp.example'}</Text>
          </div>
          <div className="row">
            <Switch aria-label="Hide sender and host names" checked={hideNames} disabled={busy} onChange={(e) => { reset(); setHideNames(e.target.checked); }} />
            <Text>Hide sender and host names</Text>
            <Text variant="body-xs-normal" color="subtle">a stable hash, the same in every file; group and input ids stay</Text>
          </div>
        </div>
        {(busy || result) && <Progress aria-label="Diagnostics progress" value={result ? 100 : pct}
          appearance={result ? (anyBad ? 'default' : 'success') : 'default'} />}
        {result && <Text variant="body-sm-normal">{`Ready: ${result.files.length} files from ${result.requests} read requests${anyBad ? '. Some sections were only partly read; their files say why.' : '.'}`}</Text>}
        {saved && <Text variant="body-sm-normal" color="subtle">{`Downloading ${saved}.`}</Text>}
        {copy === 'copied' && <Text variant="body-sm-normal" color="subtle">Summary copied to the clipboard.</Text>}
        {copy === 'blocked' && result && <div className="stack-sm">
          <Alert appearance="warning" title="The browser blocked the clipboard">Select the summary below and copy it by hand.</Alert>
          <TextArea label="Summary" value={result.summary} readOnly autoSize={{ minRows: 6, maxRows: 14 }} />
        </div>}
        {err && <Alert appearance="danger" title="Diagnostics failed">{err}</Alert>}
      </div>
    </Modal>
  );
}
