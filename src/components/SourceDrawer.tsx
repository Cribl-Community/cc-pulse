import { useEffect, useState } from 'react';
import { Alert, Button, Drawer, Text } from '@capra/core';
import { listPackRoutes, runSearch } from '../lib/api';
import { captureMismatch, examplesQuery, type SourceKeys } from '../lib/keyProbe';
import { packReachInfo, packOfInput, type PackRoute } from '../lib/packSources';
import { beforePackText, captureOfSource } from '../lib/sourceDrawer';
import { hostMode } from '../lib/host';
import type { Sample } from '../lib/identity';
import type { ListenWin } from '../lib/listenStep';

type Examples = Record<string, { value: string; events: number }[]>;

/**
 * Spec 080 D10 (mockup C): one source's key options with their top 5 example values, a preview from the capture after
 * the pack, and for a pack source the explanation from a second capture before it. The before capture is read only by
 * captureMismatch; it is never ranked, recommended or applied.
 */
export function SourceDrawer({ source, dataset, win, onClose }: { source: SourceKeys; dataset: string; win: ListenWin | null; onClose: () => void }) {
  const [examples, setExamples] = useState<Examples>({});
  const [preview, setPreview] = useState<Sample[] | undefined>();
  const [message, setMessage] = useState('');
  const [origin, setOrigin] = useState<'capture' | 'probe'>('capture');
  const pack = packOfInput(source.input);

  const [again, setAgain] = useState(0);
  const [capturing, setCapturing] = useState(true);

  useEffect(() => {
    let alive = true;
    void (async () => {
      if (!win) return;
      const out: Examples = {};
      await Promise.all(source.options.filter((o) => o.matched > 0).map(async (o) => {
        try {
          const rows = await runSearch(examplesQuery(dataset, source.input, o.rule, win.startS, win.endS), String(win.startS), String(win.endS + 60), 120_000, 5);
          out[o.rule] = rows.map((r) => ({ value: String(r.key_value ?? ''), events: Number(r.events) || 0 }));
        } catch { out[o.rule] = []; }
      }));
      if (alive) setExamples(out);
    })();
    return () => { alive = false; };
  }, [source.input, source.worker_group]); // eslint-disable-line

  useEffect(() => {
    let alive = true;
    void (async () => {
      try {
        // Spec 088 D2: the capture the Sender keys step's Sample events panel shares while it is fresh (CAPTURE_FRESH_MS);
        // Capture again takes a new one. Demo mode: canned captures; live mode asks the worker group.
        const caps = await captureOfSource(source, { demo: hostMode() === 'demo', dataset }, again > 0);
        if (!alive) return;
        setPreview(caps.preview);
        setOrigin(caps.origin);
        setMessage('');
        if (pack && caps.before) {
          const hit = captureMismatch(caps.before, source.options);
          if (hit) {
            let routeId: string | undefined;
            try { routeId = packReachInfo((await listPackRoutes(source.worker_group, pack)) as PackRoute[], source.input).routeId; } catch { /* unnamed route */ }
            if (alive) setMessage(beforePackText(pack, hit.rule, routeId));
          }
        }
      } catch { if (alive) setPreview([]); }
      finally { if (alive) setCapturing(false); }
    })();
    return () => { alive = false; };
  }, [source.input, source.worker_group, again]); // eslint-disable-line

  return (
    <Drawer isOpen title={source.input} onClose={onClose} footer={<div className="row"><span className="sp" /><Button variant="secondary" onClick={onClose}>Close</Button></div>}>
      <div className="stack">
        <Text variant="body-sm-normal" color="subtle">{`${source.worker_group} · ${source.events.toLocaleString('en-US')} events · ${source.slots} min heard`}</Text>
        {message && <Alert appearance="warning" title="Changed by the pack">{message}</Alert>}
        {source.options.map((o) => (
          <div key={o.rule} className="stack-sm">
            <Text variant="body-sm-semibold">{`${o.rule} · ${o.senders.toLocaleString('en-US')} sender${o.senders === 1 ? '' : 's'}`}</Text>
            {(examples[o.rule] ?? []).length
              ? (examples[o.rule] ?? []).map((e) => <Text key={e.value} variant="body-sm-normal" color="subtle">{`${e.value} · ${e.events.toLocaleString('en-US')} events`}</Text>)
              : <Text variant="body-sm-normal" color="subtle">No example values yet.</Text>}
          </div>))}
        <div className="row">
          <Text variant="body-sm-semibold">Captured events</Text>
          <span className="sp" />
          <Button size="sm" variant="secondary" pending={capturing} onClick={() => { setCapturing(true); setAgain((n) => n + 1); }}>Capture again</Button>
        </div>
        {preview && <Text variant="body-sm-normal" color="subtle">{origin === 'probe'
          ? `${preview.length} probe sample${preview.length === 1 ? '' : 's'} from the last 24 h (the capture after pack ${pack ?? ''} was empty).`
          : `${preview.length} event${preview.length === 1 ? '' : 's'} captured${pack ? ` after pack ${pack}` : ''}.`}</Text>}
      </div>
    </Drawer>
  );
}
