import { useEffect, useMemo, useRef, useState } from 'react';
import { Alert, Button, Skeleton, Text, TextField } from '@capra/core';
import { runSearch, type Row } from '../lib/api';
import { CaptureError, captureEvents } from '../lib/capture';
import { PRESETS, applyJsonFieldHint, jsonFieldHint, keyRuleHelp, candidates, describeRule, noSamplesText, resolve, rulesFor, samplesFromCapture, scanSamplesFinal, showNoSamplesCopy, type Candidate, type Sample } from '../lib/identity';
import { samplesQuery } from '../lib/kql';
import { capturePointOf } from '../lib/packSources';
import { noAfterPackText, probeSamplesQuery, sampleFromProbeRow } from '../lib/keyProbe';
import { usePulse } from '../state';

export function sampleFromRow(r: Row): Sample {
  let fields: Record<string, unknown> = {};
  try { fields = JSON.parse(String(r.fields_json ?? '{}')); } catch { /* keep empty */ }
  return { raw: String(r.raw_sample ?? ''), fields, src_ip: String(r.src_ip ?? '') };
}

function highlight(text: string, needle: string) {
  if (!needle || needle === '(source)') return text;
  const i = text.indexOf(needle);
  return i < 0 ? text : <>{text.slice(0, i)}<span className="mark">{needle}</span>{text.slice(i + needle.length)}</>;
}

/**
 * Spec 090 B1: the rule-building half of the Key Advisor. Live capture at the source's capture point, the probe-sample
 * fallback for pack sources, the field chips, 'Which rule finds …?', the rule text box and the names preview.
 * It owns no save: the caller holds the rule (`spec`) and applies it.
 * `ready` is false while the saved rule has not loaded (the rule box and chips stay off), `keysError` says why.
 * `sending` is whether the source is sending (a pack source with no live events reads the probe samples then).
 */
export function KeyRuleEditor({ group, input, spec, onSpec, demo, ready = true, keysError = false, sending = true, scanSamples }: {
  group: string; input: string; spec: string; onSpec: (spec: string) => void; demo: boolean;
  ready?: boolean; keysError?: boolean; sending?: boolean; scanSamples?: Sample[];
}) {
  const { settings, deployments } = usePulse();
  const src = { id: `${group}/${input}`, group, input };
  const specReady = ready;
  const setSpec = onSpec;
  const pack = useMemo(() => {
    const rec = deployments?.find((d) => d.group === src.group);
    const p = rec?.pack;
    return typeof p === 'string' ? p : undefined;
  }, [deployments, src.group]);
  // Spec 080 D13: the source's capture point. A pack source is captured after its pack, a global source as today.
  const point = useMemo(() => capturePointOf(src.input), [src.input]);
  const srcPack = point.pack;
  const [samples, setSamples] = useState<Sample[]>();
  const [err, setErr] = useState<string>();
  // Capture fallback copy (zero events, node-refused, any other failure). Kept off `err` so a
  // dataset result still renders the suggestion list, and a later search failure cannot replace it.
  const [captureMsg, setCaptureMsg] = useState<string>();
  const [origin, setOrigin] = useState<'live' | 'dataset' | 'check' | 'probe'>();
  // True only after live capture returned no events and the dataset query also returned none.
  const [bothEmpty, setBothEmpty] = useState(false);
  const [liveMeta, setLiveMeta] = useState<{ duration: number; n: number }>();
  const [listening, setListening] = useState<{ left: number; seen: number }>();
  const [lastCaptureS, setLastCaptureS] = useState(10);
  const [rulePick, setRulePick] = useState<{ text: string; list: Candidate[] }>();
  const gen = useRef(0);
  const timer = useRef<ReturnType<typeof setInterval> | undefined>(undefined);
  const stopTimer = () => { if (timer.current) { clearInterval(timer.current); timer.current = undefined; } };

  const loadDataset = async (ticket: number, message: string, opts?: { captureEmpty?: boolean }) => {
    if (ticket !== gen.current) return;
    const captureEmpty = opts?.captureEmpty === true;
    setCaptureMsg(message);
    setOrigin('dataset');
    setLiveMeta(undefined);
    setErr(undefined);
    setSamples(undefined);
    setBothEmpty(false);
    try {
      const rows: Row[] = await runSearch(samplesQuery(settings, src.input), '-24h', 'now', 120_000, 300);
      if (ticket !== gen.current) return;
      setSamples(rows.map(sampleFromRow));
      setBothEmpty(captureEmpty && rows.length === 0);
      setErr(undefined);
      setCaptureMsg(message);
    } catch (e) {
      if (ticket !== gen.current) return;
      setSamples([]);
      setBothEmpty(false);
      setCaptureMsg(message);
      setErr(e instanceof Error ? e.message : String(e));
    }
  };

  /**
   * Spec 080 D14: the after-pack capture was empty while the source is sending. Never capture before the pack:
   * read the probe samples (pulse.keysample, taken where Pulse runs), or say why there are none.
   */
  const loadProbeSamples = async (ticket: number, pack: string) => {
    if (ticket !== gen.current) return;
    setOrigin('probe');
    setLiveMeta(undefined);
    setErr(undefined);
    setSamples(undefined);
    setBothEmpty(false);
    setCaptureMsg(undefined);
    const endS = Math.floor(Date.now() / 1000);
    try {
      const rows: Row[] = await runSearch(probeSamplesQuery(settings.dataset, src.input, endS - 86400, endS), '-24h', 'now', 120_000, 25);
      if (ticket !== gen.current) return;
      setSamples(rows.map(sampleFromProbeRow));
      setCaptureMsg(rows.length ? undefined : noAfterPackText(pack));
    } catch (e) {
      if (ticket !== gen.current) return;
      setSamples([]);
      setCaptureMsg(noAfterPackText(pack));
      setErr(e instanceof Error ? e.message : String(e));
    }
  };

  const startCapture = (durationS: number) => {
    if (import.meta.env.DEV && demo) return;
    setLastCaptureS(durationS);
    const ticket = ++gen.current;
    stopTimer();
    setSamples(undefined);
    setErr(undefined);
    setCaptureMsg(undefined);
    setOrigin(undefined);
    setLiveMeta(undefined);
    setBothEmpty(false);
    setListening({ left: durationS, seen: 0 });
    const started = Date.now();
    const tick = setInterval(() => {
      if (ticket !== gen.current) return;
      const left = Math.max(0, durationS - Math.floor((Date.now() - started) / 1000));
      setListening((cur) => (ticket === gen.current && cur ? { left, seen: cur.seen } : cur));
      if (left <= 0 && timer.current === tick) stopTimer();
    }, 1000);
    timer.current = tick;
    const opts = durationS === 25 ? { durationS: 25, maxEvents: 100, point } : { durationS: 10, maxEvents: 100, point };
    const onEvent = (count: number) => {
      if (ticket !== gen.current) return;
      setListening((cur) => (ticket === gen.current && cur ? { ...cur, seen: count } : cur));
    };
    void (async () => {
      try {
        const events = await captureEvents(src.group, src.input, opts, onEvent);
        if (ticket !== gen.current) return;
        stopTimer();
        setListening(undefined);
        if (events.length) {
          setSamples(samplesFromCapture(events));
          setLiveMeta({ duration: durationS, n: events.length });
          setOrigin('live');
          setCaptureMsg(undefined);
          setErr(undefined);
          return;
        }
        if (srcPack && sending) { await loadProbeSamples(ticket, srcPack); return; }
        await loadDataset(ticket, `No events from ${src.input} in ${durationS} s.`, { captureEmpty: true });
      } catch (e) {
        if (ticket !== gen.current) return;
        stopTimer();
        setListening(undefined);
        if (e instanceof CaptureError && e.kind === 'node-refused') {
          await loadDataset(ticket, `A worker in ${src.group} refuses live capture (\`CRIBL_DISABLE_FEATURES=remote_capture\`).`);
          return;
        }
        await loadDataset(ticket, e instanceof Error ? e.message : String(e));
      }
    })();
  };

  useEffect(() => {
    if (scanSamples !== undefined) {
      // No events passes []. That list is not final: capture again, then query dataset samples.
      if (scanSamplesFinal(scanSamples)) {
        ++gen.current;
        stopTimer();
        setListening(undefined);
        setSamples(scanSamples);
        setErr(undefined);
        setCaptureMsg(undefined);
        setOrigin('check');
        setLiveMeta(undefined);
        setBothEmpty(false);
        return () => { gen.current += 1; stopTimer(); };
      }
    }
    if (import.meta.env.DEV && demo) {
      const ticket = ++gen.current;
      stopTimer();
      setListening(undefined);
      setSamples(undefined);
      setErr(undefined);
      setCaptureMsg(undefined);
      setOrigin(undefined);
      setLiveMeta(undefined);
      setBothEmpty(false);
      void (async () => {
        try {
          const rows: Row[] = (await import('../lib/demo')).samples(src.input);
          if (ticket !== gen.current) return;
          setSamples(rows.map(sampleFromRow));
          setErr(undefined);
        } catch (e) {
          if (ticket !== gen.current) return;
          setErr(e instanceof Error ? e.message : String(e));
          setSamples([]);
        }
      })();
      return () => { gen.current += 1; stopTimer(); };
    }
    startCapture(10);
    return () => { gen.current += 1; stopTimer(); };
  }, [src.id, demo, scanSamples]); // eslint-disable-line react-hooks/exhaustive-deps

  const cands = useMemo(() => (samples ? candidates(samples) : []), [samples]);
  const jsonHint = useMemo(() => (samples && specReady ? jsonFieldHint(spec, samples) : undefined), [samples, spec, specReady]);
  const preview = useMemo(() => (samples ?? []).slice(0, 8).map((s) => ({ s, r: resolve({ ...s.fields, _raw: s.raw, src_ip: s.src_ip }, spec) })), [samples, spec]);
  const distinct = new Set(preview.map((p) => p.r.asset)).size;
  const emptyCopy = noSamplesText({ input: src.input, durationS: lastCaptureS, pack });
  const ruleList = (list: Candidate[], key: string) => (
    <div className="stack-sm">{list.slice(0, 5).map((c) => (
      <button key={`${key}-${c.spec}`} type="button" className={`cand ${spec === c.spec ? 'on' : ''}`} disabled={!specReady} onClick={() => setSpec(c.spec)}>
        <span className="stack-sm" style={{ gap: 2 }}><Text variant="body-sm-semibold">{c.label}</Text>
          <span className="mono muted">{c.examples.join(', ')}</span><Text variant="body-xs-normal" color="subtle">{c.note}</Text></span>
        <span className="stack-sm" style={{ alignItems: 'flex-end', gap: 4 }}><span className="meter"><i style={{ width: `${Math.round(c.coverage * 100)}%` }} /></span>
          <Text variant="body-xs-normal" color="subtle">{Math.round(c.coverage * 100)}% of events</Text></span>
      </button>))}</div>
  );

  return (
    <div className="stack">
      {listening && <Text>{`Listening to ${src.input} on ${src.group} for ${listening.left} s…`}</Text>}
      {listening && <Text variant="body-xs-normal" color="subtle">{`${listening.seen} events`}</Text>}
      {origin === 'live' && liveMeta && <Text variant="body-xs-normal" color="subtle">{`Live, ${liveMeta.duration} s, ${liveMeta.n} events`}</Text>}
      {origin === 'live' && <Text variant="body-xs-normal" color="subtle">{`Live sample from ${src.group} (not stored)`}</Text>}
      {origin === 'check' && <Text variant="body-xs-normal" color="subtle">{`Check sample from ${src.group} (not stored)`}</Text>}
      {origin === 'dataset' && <Text variant="body-xs-normal" color="subtle">Samples from the dataset, last 24 h</Text>}
      {origin === 'probe' && srcPack && samples && samples.length > 0 && <Text variant="body-xs-normal" color="subtle">{`No live events after pack ${srcPack}. Samples from Measure keys, after the pack, last 24 h`}</Text>}
      {captureMsg && <Alert appearance="warning">{captureMsg}{err && !(samples && samples.length) ? <div>{err}</div> : null}</Alert>}
      {!(import.meta.env.DEV && demo) && <div className="row">
        <Button size="sm" variant="secondary" onClick={() => startCapture(10)}>Capture again</Button>
        <Button size="sm" variant="secondary" onClick={() => startCapture(25)}>Capture 25 s</Button>
      </div>}
      <Text variant="heading-xs">Suggested from {samples ? `${samples.length} samples` : 'samples'}</Text>
      {!samples ? <Skeleton /> : samples.length ? ruleList(cands, 'suggest')
        : err && !captureMsg ? <Alert appearance="warning" title="Samples not available">{err}</Alert>
        : err ? null
        : origin === 'probe' ? null
        : showNoSamplesCopy(emptyCopy, bothEmpty) ? <Text color="subtle">{emptyCopy}</Text> : null}

      <Text variant="heading-xs">Or a known format</Text>
      <div className="chips">{PRESETS.map((p) => <button key={p.spec} className="chip" title={p.hint} disabled={!specReady} onClick={() => setSpec(p.spec)}>{p.label}</button>)}</div>
      <TextField label="Key rule" value={specReady ? spec : ''} onChange={setSpec} disabled={!specReady} helperText={specReady ? keyRuleHelp(spec) : keysError ? 'Saved sender keys did not load.' : 'Loading saved sender keys…'} />
      {jsonHint && <Alert appearance="warning">
        <div className="stack-sm">
          <Text>{jsonHint.text}</Text>
          {jsonHint.replacement && <div><Button onClick={() => setSpec(applyJsonFieldHint(spec, jsonHint))}>{`Use ${jsonHint.replacement}`}</Button></div>}
        </div>
      </Alert>}

      {preview.length > 0 && <div className="stack-sm"><Text variant="heading-xs">Preview on samples</Text>
        <Text variant="body-xs-normal" color="subtle">{distinct} distinct sender{distinct === 1 ? '' : 's'} in {preview.length} samples</Text>
        {preview.slice(0, 4).map(({ s, r }, i) => <div key={i} className="stack-sm" style={{ gap: 4 }}>
          <div className="row"><Text variant="body-sm-semibold">{r.asset}</Text><Text variant="body-xs-normal" color="subtle">via {describeRule(r.src)}</Text></div>
          <div className="sample mono" onMouseUp={(ev) => {
            const rawSel = window.getSelection()?.toString() ?? '';
            if (!rawSel.trim() || !samples?.length) return;
            const text = rawSel.slice(0, 253);
            let start: number | undefined;
            const winSel = window.getSelection();
            if (winSel?.rangeCount) {
              const range = winSel.getRangeAt(0);
              const pre = document.createRange();
              pre.selectNodeContents(ev.currentTarget);
              pre.setEnd(range.startContainer, range.startOffset);
              start = pre.toString().length;
            }
            const e = { ...s.fields, _raw: s.raw, src_ip: s.src_ip };
            setRulePick({ text, list: rulesFor({ text, start }, e, samples) });
          }}>{highlight(s.raw.slice(0, 400), r.asset)}</div>
          {Object.keys(s.fields).length ? <div className="chips">{Object.entries(s.fields).map(([k, v]) => {
            const val = v === undefined || v === null ? '' : typeof v === 'object' ? JSON.stringify(v) : String(v);
            if (!val) return null;
            return <button key={k} type="button" className="chip" title={k} onClick={() => {
              if (!samples?.length) return;
              const text = val.slice(0, 253);
              const e = { ...s.fields, _raw: s.raw, src_ip: s.src_ip };
              setRulePick({ text, list: rulesFor({ text, field: k }, e, samples) });
            }}><span className="mono">{k}=</span>{val.length > 48 ? `${val.slice(0, 45)}…` : val}</button>;
          })}</div> : null}
        </div>)}</div>}

      {rulePick && samples?.length ? <div className="stack-sm">
        <Text variant="heading-xs">{`Which rule finds ${rulePick.text}?`}</Text>
        {rulePick.list.length ? ruleList(rulePick.list, 'rule') : <Text color="subtle">No rule returns exactly that value on this sample.</Text>}
      </div> : null}
    </div>
  );
}
