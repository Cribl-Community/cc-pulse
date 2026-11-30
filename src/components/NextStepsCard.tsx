import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { Button, Card, Text } from '@capra/core';
import { InfoOutlined, WarningOutlined } from '@capra/icons';
import type { Nudge } from '../lib/guidance';

/** `onAction` returns true when the page handled the action itself; otherwise the card navigates to action.to. */
export function NextStepsCard({ items, onDismiss, onAction }: {
  items: Nudge[]; onDismiss: (n: Nudge) => Promise<void>; onAction?: (n: Nudge) => boolean | void;
}) {
  const navigate = useNavigate();
  const [failed, setFailed] = useState<Record<string, boolean>>({});
  if (!items.length) return null;
  const dismiss = async (n: Nudge) => {
    setFailed((f) => ({ ...f, [n.id]: false }));
    try { await onDismiss(n); } catch { setFailed((f) => ({ ...f, [n.id]: true })); }
  };
  const act = (n: Nudge) => { if (onAction?.(n) === true) return; if (n.action?.to) navigate(n.action.to); };
  return (
    <div className="span-12"><Card>
      <Card.Header><Card.Title>Next steps</Card.Title></Card.Header>
      <Card.Content>
        <div className="stack">{items.map((n) => (
          <div key={n.id} className="row" data-nudge={n.id}>
            {n.tone === 'warning' ? <WarningOutlined size="sm" /> : <InfoOutlined size="sm" />}
            <div className="stack-sm">
              <Text variant="body-md-semibold">{n.title}</Text>
              <Text variant="body-sm-normal" color="subtle">{n.body}</Text>
              {failed[n.id] && <Text variant="body-xs-normal" color="warning">Could not save — try again</Text>}
            </div>
            <span className="sp" />
            {n.action && <Button variant="secondary" size="sm" onClick={() => act(n)}>{n.action.label}</Button>}
            {n.dismissible && <Button variant="tertiary" size="sm" onClick={() => void dismiss(n)}>Dismiss</Button>}
          </div>))}</div>
      </Card.Content>
    </Card></div>
  );
}
