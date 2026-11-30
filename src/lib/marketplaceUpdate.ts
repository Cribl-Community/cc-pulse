// "A newer version of this app is on the Cribl Marketplace" (spec 043 D5, §8). Ported from Pack Generator.
// The anonymous catalog lists only APPROVED versions; in the App Platform frame every external call goes
// through the platform proxy, so marketplace.cribl.io is declared in config/proxies.yml with this one path.
// No imports: testable without a DOM.

export const MARKETPLACE_HOST = 'marketplace.cribl.io';
export const MARKETPLACE_CATALOG_PATH = '/api/v1/apps/dispensary';

export interface MarketplaceListing {
  name: string;
  version: string;
  status?: string;
  displayName?: string;
  date?: number;
}

export interface MarketplaceUpdate {
  appId: string;
  installed: string;
  latest: string;
  displayName: string;
  publishedAt: number | null;
}

/** X.Y.Z numeric compare; a non-semver string never compares as newer (returns null). */
export function compareVersions(a: string, b: string): number | null {
  const parse = (v: string) => (/^\d+\.\d+\.\d+$/.test(v.trim()) ? v.trim().split('.').map(Number) : null);
  const x = parse(a);
  const y = parse(b);
  if (!x || !y) return null;
  for (let i = 0; i < 3; i++) if (x[i] !== y[i]) return x[i] - y[i];
  return 0;
}

/** Only catalog builds (`cc-…` ids) running inside Cribl check. */
export function shouldCheckMarketplace(appId: string, inCribl: boolean): boolean {
  return inCribl === true && /^cc-[a-z0-9-]+$/.test(appId);
}

/** The proxied catalog URL inside the frame, the direct one elsewhere. */
export function marketplaceCatalogUrl(criblApiBase: string | null | undefined): string {
  const base = (criblApiBase || '').replace(/\/+$/, '');
  return base ? `${base}/proxy/${MARKETPLACE_HOST}${MARKETPLACE_CATALOG_PATH}` : `https://${MARKETPLACE_HOST}${MARKETPLACE_CATALOG_PATH}`;
}

/** The approved listing for `appId` (case-insensitive). */
export function findListing(catalog: unknown, appId: string): MarketplaceListing | null {
  if (!Array.isArray(catalog)) return null;
  const id = appId.toLowerCase();
  for (const raw of catalog) {
    if (!raw || typeof raw !== 'object') continue;
    const e = raw as Record<string, unknown>;
    if (typeof e.name !== 'string' || e.name.toLowerCase() !== id || typeof e.version !== 'string') continue;
    if (e.status != null && e.status !== 'approved') continue;
    return {
      name: e.name,
      version: e.version,
      status: typeof e.status === 'string' ? e.status : undefined,
      displayName: typeof e.displayName === 'string' ? e.displayName : undefined,
      date: typeof e.date === 'number' ? e.date : undefined,
    };
  }
  return null;
}

/** An update when the approved version is strictly newer than the running one. */
export function decideMarketplaceUpdate(catalog: unknown, appId: string, installed: string): MarketplaceUpdate | null {
  const listing = findListing(catalog, appId);
  if (!listing) return null;
  const cmp = compareVersions(listing.version, installed);
  if (cmp == null || cmp <= 0) return null;
  return { appId, installed, latest: listing.version, displayName: listing.displayName || appId, publishedAt: listing.date ?? null };
}

/** Fetch the catalog and decide. NEVER throws: offline, 403, bad JSON, timeout all answer null. */
export async function checkMarketplaceUpdate(opts: {
  appId: string;
  installed: string;
  criblApiBase: string | null | undefined;
  fetchImpl?: typeof fetch;
  timeoutMs?: number;
}): Promise<MarketplaceUpdate | null> {
  try {
    const f = opts.fetchImpl ?? (typeof fetch === 'function' ? fetch : null);
    if (!f) return null;
    const ctl = typeof AbortController === 'function' ? new AbortController() : null;
    let timer: ReturnType<typeof setTimeout> | null = null;
    const timeout = new Promise<null>((resolve) => {
      timer = setTimeout(() => { ctl?.abort(); resolve(null); }, opts.timeoutMs ?? 15_000);
    });
    const run = (async () => {
      const r = await f(marketplaceCatalogUrl(opts.criblApiBase), { headers: { accept: 'application/json' }, signal: ctl?.signal });
      if (!r.ok) return null;
      return decideMarketplaceUpdate(await r.json(), opts.appId, opts.installed);
    })().catch(() => null);
    try {
      return await Promise.race([run, timeout]);
    } finally {
      if (timer) clearTimeout(timer);
    }
  } catch {
    return null;
  }
}

/** Where the popup sends people. `instanceBase` is the Cribl origin without `/api/v1`. */
export function marketplaceUpdateLinks(instanceBase: string | null, appId: string): { installedApps: string | null; listing: string } {
  return {
    installedApps: instanceBase ? `${instanceBase.replace(/\/+$/, '')}/apps` : null,
    listing: `https://marketplace.cribl.io/apps/${encodeURIComponent(appId)}`,
  };
}
