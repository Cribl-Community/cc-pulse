import { useEffect, useState } from 'react';
import { Button, Link, Text } from '@capra/core';
import { APP_ID, APP_VERSION } from '../lib/appVersion';
import { apiBase, hostMode, hostOrigin } from '../lib/host';
import { checkMarketplaceUpdate, marketplaceUpdateLinks, shouldCheckMarketplace, type MarketplaceUpdate } from '../lib/marketplaceUpdate';

const FIRST_MS = 5_000;
const EVERY_MS = 6 * 60 * 60 * 1000;

/** The version `?update=<version>` asks for in demo, else null. */
function demoUpdateVersion(search: string): string | null {
  const v = new URLSearchParams(search).get('update');
  return v && /^\d+\.\d+\.\d+$/.test(v) ? v : null;
}

/** A fake catalog for demo screenshots. */
function demoCatalog(version: string) {
  return [{ name: 'cc-pulse', version, status: 'approved', displayName: 'Pulse' }];
}

/** Spec 043 §8: fixed, bottom right, non-modal. Later hides it for this page load only (no storage). */
export function MarketplaceUpdate() {
  const [update, setUpdate] = useState<MarketplaceUpdate | null>(null);
  const [later, setLater] = useState(false);

  useEffect(() => {
    const mode = hostMode();
    const demo = mode === 'demo' ? demoUpdateVersion(window.location.search) : null;
    const live = mode === 'live' && shouldCheckMarketplace(APP_ID, true);
    if (!demo && !live) return;
    let dead = false;
    const run = async () => {
      const u = demo
        ? await checkMarketplaceUpdate({ appId: 'cc-pulse', installed: APP_VERSION, criblApiBase: null, fetchImpl: async () => new Response(JSON.stringify(demoCatalog(demo))) })
        : await checkMarketplaceUpdate({ appId: APP_ID, installed: APP_VERSION, criblApiBase: apiBase() });
      if (!dead) setUpdate(u);
    };
    const first = setTimeout(run, demo ? 0 : FIRST_MS);
    const every = setInterval(run, EVERY_MS);
    return () => { dead = true; clearTimeout(first); clearInterval(every); };
  }, []);

  if (!update || later) return null;
  const origin = hostOrigin() ?? window.location.origin;
  const links = marketplaceUpdateLinks(origin, 'cc-pulse');
  return (
    <div className="update-popup" role="status" aria-label="Update available">
      <Text variant="body-md-normal">
        {`Pulse ${update.latest} is in the Cribl Marketplace. You are running ${update.installed}. An Organization administrator upgrades it from Apps → Installed → ⋯ → Upgrade. After the upgrade, open Setup to review what changes.`}
      </Text>
      <div className="row wrap">
        <Link href={links.installedApps ?? '/apps'} target="_blank">Open Apps to update</Link>
        <Link href={links.listing} target="_blank">What's new</Link>
        <span className="sp" />
        <Button size="sm" variant="tertiary" onClick={() => setLater(true)}>Later</Button>
      </div>
    </div>
  );
}
