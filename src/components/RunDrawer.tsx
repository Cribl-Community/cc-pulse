/* Spec 078 D8/D11: one Search run, read-only. readRun(id) (GET only), then the timeline, the D9 findings, the query
   (collapsed), forbidden notes for every 403 path, Download for support and the Cribl Search link. */
import { useEffect, useMemo, useState } from 'react';
import { AgentPrompt, Alert, Button, Collapse, Conversation, Drawer, Spinner, Tag, Text } from '@capra/core';
import { useNavigate } from 'react-router-dom';
import { apiBase } from '../lib/host';
import { complete } from '../lib/ai';
import { usePulse } from '../state';
import { aiIsOff, askAboutRun } from '../lib/runAi';
import { diagnoseRun, readRun, redactRun, runDigest, runTimeline, type AiMessage, type RunEvidence } from '../lib/runDoctor';
import type { SearchLoad } from '../lib/cadence';
import type { SourceCensus } from '../lib/census';
import { formatTs, type Tz } from '../lib/timescope';
import {
  downloadSupport, followsLabel, forbiddenNotes, isNotRecognised, jobQuery, searchJobHref, SEARCH_DIAG_STEPS,
} from '../lib/runDrawer';

type Props = { jobId: string | null; onClose: () => void; load: SearchLoad; census?: SourceCensus[]; tz: Tz; demo?: boolean };

export function RunDrawer({ jobId, onClose, load, census, tz, demo = false }: Props) {
  const navigate = useNavigate();
  const [run, setRun] = useState<RunEvidence | null>(null);
  const [err, setErr] = useState('');
  const [dl, setDl] = useState<{ busy: boolean; msg?: string; bad?: boolean }>({ busy: false });

  const { ai } = usePulse();
  const [turns, setTurns] = useState<AiMessage[]>([]);
  const [q, setQ] = useState('');
  const [busy, setBusy] = useState(false);
  const [aiErr, setAiErr] = useState('');

  useEffect(() => {
    setTurns([]); setAiErr(''); setQ('');
    setRun(null); setErr(''); setDl({ busy: false });
    if (!jobId || demo) return;
    let live = true;
    readRun(jobId).then((r) => { if (live) setRun(r); }, (e: unknown) => { if (live) setErr(e instanceof Error ? e.message : String(e)); });
    return () => { live = false; };
  }, [jobId, demo]);

  const findings = useMemo(() => (run ? diagnoseRun(run, { load, ...(census ? { census } : {}) }) : []), [run, load, census]);
  const timeline = useMemo(() => (run ? runTimeline(run) : []), [run]);
  const notes = forbiddenNotes(run?.forbidden);
  const query = run ? jobQuery(run.job) : '';
  const unknown = findings.some(isNotRecognised);

  async function ask(question?: string) {
    if (!run || busy || (turns.length > 0 && !question?.trim())) return;
    setBusy(true); setAiErr(''); setQ('');
    try {
      const digest = runDigest(redactRun(run), findings, { load, ...(census ? { census } : {}) });
      setTurns(await askAboutRun(complete, ai, digest, turns, question?.trim()));
    } catch (e) {
      setAiErr(e instanceof Error ? e.message : String(e));
    } finally { setBusy(false); }
  }

  async function download() {
    if (!jobId) return;
    setDl({ busy: true });
    try {
      const name = await downloadSupport(jobId, apiBase(), (u, i) => fetch(u, i), document as never, URL);
      setDl({ busy: false, msg: `Saved ${name}. If no file appears in Downloads, use the Cribl Search link below.` });
    } catch (e) {
      setDl({ busy: false, bad: true, msg: `Could not download the support bundle: ${e instanceof Error ? e.message : String(e)}` });
    }
  }

  const downloadButton = (primary: boolean) => (
    <Button variant={primary ? 'primary' : 'secondary'} size="sm" pending={dl.busy} onClick={() => void download()}>Download for support</Button>
  );

  return (
    <Drawer isOpen={!!jobId} onClose={onClose} title={`Search run · ${jobId ?? ''}`} width={640}>
      <div className="stack">
        {demo && <Text color="subtle">The demo has no Search runs to read.</Text>}
        {!demo && !run && !err && <div className="row"><Spinner size="sm" /><Text color="subtle">Reading the run…</Text></div>}
        {err && <Alert appearance="warning" title="Could not read this run">{err}</Alert>}
        {notes.map((n) => <Alert key={n} appearance="warning" title="Not read">{n}</Alert>)}

        {run && (
          <section className="stack">
            <Text variant="body-md-semibold">Timeline</Text>
            {timeline.length
              ? <ol className="stack">{timeline.map((e, i) => <li key={i}><Text>{`${formatTs(e.at / 1000, tz)} · ${e.what}`}</Text></li>)}</ol>
              : <Text color="subtle">The run has no times to show.</Text>}
          </section>
        )}

        {run && (
          <section className="stack">
            <Text variant="body-md-semibold">Findings</Text>
            {!findings.length && <Text color="subtle">Nothing wrong found in this run.</Text>}
            {findings.map((f) => {
              const follows = followsLabel(f, findings);
              return (
                <div key={f.id} className="stack">
                  <div className="row">
                    <Text variant="body-md-semibold">{f.title}</Text>
                    <Tag color={f.confidence === 'confirmed' ? 'danger' : 'warning'}>{f.confidence === 'confirmed' ? 'Confirmed' : 'Likely'}</Tag>
                    {follows && <Tag color="default">{follows}</Tag>}
                  </div>
                  <Text color="subtle">{f.cause}</Text>
                  {f.evidence.length > 0 && (
                    <pre className="mono">{f.evidence.map((e) => (e.time ? `${e.time}  ${e.line}` : e.line)).join('\n')}</pre>
                  )}
                  <div className="row">
                    {f.fix && <Button variant="secondary" size="sm" onClick={() => navigate(f.fix!.to)}>{f.fix.label}</Button>}
                    {isNotRecognised(f) && downloadButton(true)}
                  </div>
                </div>
              );
            })}
          </section>
        )}

        {run && (
          <Collapse title="Query" defaultExpanded={false}>
            {query ? <pre className="mono">{query}</pre> : <Text color="subtle">The job record has no query text.</Text>}
          </Collapse>
        )}

        <section className="stack">
          <Text variant="body-md-semibold">Support</Text>
          {!unknown && <div className="row">{downloadButton(false)}</div>}
          {dl.msg && <Text color={dl.bad ? 'attention' : 'subtle'}>{dl.msg}</Text>}
          {jobId && (
            <Text>
              <a href={searchJobHref(jobId)} target="_top">Open this job in Cribl Search</a>
              {`, then ${SEARCH_DIAG_STEPS}, to download the same bundle by hand.`}
            </Text>
          )}
        </section>

        <section className="stack" id="run-ask-ai">
          <Text variant="body-md-semibold">Ask AI about this run</Text>
          {aiIsOff(ai)
            ? <Text color="subtle">AI is off. Add a key for {ai.provider} in Settings → General, or switch to Cribl AI, to ask about this run.</Text>
            : run && (
              <div style={{ height: 320 }}>
                <Conversation footer={<AgentPrompt state={busy ? 'processing' : 'default'} value={q} onChange={setQ} onSubmit={(v) => void ask(v)} placeholder="Ask about this run…" />}>
                  <div className="stack">
                    {turns.length === 0 && (
                      <div className="row">
                        <Button variant="secondary" size="sm" pending={busy} onClick={() => void ask()}>Explain this run</Button>
                        <Text color="subtle">Sends a redacted summary to your AI provider. Answers are text only; nothing is changed.</Text>
                      </div>
                    )}
                    {turns.map((m, i) => <div key={i} className="pre"><Text color={m.role === 'user' ? 'subtle' : undefined}>{m.content}</Text></div>)}
                    {aiErr && <Alert appearance="warning" title="Ask AI failed">{aiErr}</Alert>}
                  </div>
                </Conversation>
              </div>
            )}
        </section>
      </div>
    </Drawer>
  );
}
