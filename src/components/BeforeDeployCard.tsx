import { Button, Card, Tag, Text } from '@capra/core';
import { RECOMMENDED_LOAD, cadenceOf, type InstalledLoad, type SearchLoad } from '../lib/cadence';
import { collapsedLine, destinations, installedText, loadLine, loadPhrase, onlyInProduct } from '../lib/beforeDeploy';

/** Spec 044 §3. Every action is a callback: the page renders the Modals, so this card never leaves the page. */
export function BeforeDeployCard({ load, chosen, installed, targets, email = '', routes, kept, deployed, groups, sources, rollCall, onChoose, onUseRecommended, onAddChannel, onEmail, onKeep }: {
  load: SearchLoad; chosen: boolean; installed: InstalledLoad | null; targets: string[]; routes: number; kept: boolean; deployed: boolean;
  /** settings.notify.email (spec 058 D2): a set email is a destination, so the tile stops warning in-product only. */
  email?: string;
  groups: number; sources: number; rollCall: { hour: number; tz: string };
  /** onEmail opens the Add channel modal on Email (spec 058 D2). */
  onChoose: () => void; onUseRecommended: () => void; onAddChannel: () => void; onEmail: () => void; onKeep: () => void;
}) {
  if (deployed) {
    return (
      <div className="span-12"><Card><Card.Content>
        <div className="row">
          <Text>{collapsedLine(load, targets, email)}</Text>
          <Text color="subtle">·</Text>
          <Button variant="tertiary" size="sm" onClick={onChoose}>change</Button>
        </div>
      </Card.Content></Card></div>
    );
  }
  const inProduct = onlyInProduct(targets, email);
  const alertsOpen = inProduct && !kept;
  const differs = installed != null && installed !== load;
  const runs = cadenceOf(RECOMMENDED_LOAD, rollCall).runsPerDay;
  return (
    <div className="span-12"><Card>
      <Card.Header><Card.Title>Before you deploy</Card.Title></Card.Header>
      <Card.Content>
        <div className="before-deploy-tiles">
          <div className={`before-deploy-tile${chosen ? '' : ' before-deploy-warn'}`}>
            <Text variant="body-md-semibold">How often Pulse checks</Text>
            {chosen
              ? <Text>{loadLine(load, rollCall)}</Text>
              : <div className="stack-sm">
                <div className="row"><Tag size="sm" color="warning">not chosen yet</Tag></div>
                <Text color="subtle">{`Recommended: ${loadPhrase(RECOMMENDED_LOAD)} (${runs} searches a day)`}</Text>
              </div>}
            {differs && <Text variant="body-sm-normal" color="subtle">{`Deployed now: ${installedText(installed)}`}</Text>}
            <div className="row wrap">
              <Button variant="secondary" size="sm" onClick={onChoose}>Choose…</Button>
              {!chosen && <Button variant="secondary" size="sm" onClick={onUseRecommended}>{`Use ${loadPhrase(RECOMMENDED_LOAD)}`}</Button>}
            </div>
          </div>
          <div className={`before-deploy-tile${alertsOpen ? ' before-deploy-warn' : ''}`}>
            <Text variant="body-md-semibold">Where alerts go</Text>
            <Text>{`${destinations(targets, email)} · ${routes} ${routes === 1 ? 'route' : 'routes'}`}</Text>
            {inProduct && <div className="row"><Tag size="sm" color={kept ? 'default' : 'warning'}>in-product only</Tag></div>}
            {alertsOpen && <Text color="subtle">Nobody is paged when a sender goes quiet; alerts show in Cribl only.</Text>}
            <div className="row wrap">
              <Button variant="secondary" size="sm" onClick={onAddChannel}>Add a channel…</Button>
              <Button variant="secondary" size="sm" onClick={onEmail}>Email me…</Button>
              {alertsOpen && <Button variant="secondary" size="sm" onClick={onKeep}>Keep in-product only</Button>}
            </div>
          </div>
          <div className="before-deploy-tile">
            <Text variant="body-md-semibold">What to watch</Text>
            <Text>{`${groups} ${groups === 1 ? 'group' : 'groups'} · ${sources} ${sources === 1 ? 'source' : 'sources'}`}</Text>
            <Text variant="body-sm-normal" color="subtle">Pick them in the table below.</Text>
          </div>
        </div>
      </Card.Content>
    </Card></div>
  );
}
