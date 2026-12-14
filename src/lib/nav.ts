/* Spec 013 §1 navigation consolidation: the config pages live as tabs under /settings/<tab>, and their
   old top-level routes redirect there. Pure helpers, kept out of the .tsx files so those only export components. */

export type SettingsTab = 'general' | 'setup' | 'health' | 'thresholds' | 'policies';
export const SETTINGS_TABS: readonly { key: SettingsTab; name: string }[] = [
  { key: 'general', name: 'General' },
  { key: 'setup', name: 'Setup' },
  { key: 'health', name: 'Health' },
  { key: 'thresholds', name: 'Thresholds' },
  { key: 'policies', name: 'Policies' },
];
/** Old top-level routes that are now Settings tabs (links in alerts and docs still point at them). */
export const LEGACY_SETTINGS_ROUTES: readonly SettingsTab[] = ['thresholds', 'policies'];

export const isSettingsTab = (t: string | undefined): t is SettingsTab => SETTINGS_TABS.some((s) => s.key === t);

/** `/settings/<tab>` plus the query string, e.g. settingsPath('policies', '?tab=rules') → '/settings/policies?tab=rules'.
    An unknown tab goes to General. */
export function settingsPath(tab: string | undefined, search = ''): string {
  const q = search && !search.startsWith('?') ? `?${search}` : search;
  return `/settings/${isSettingsTab(tab) ? tab : 'general'}${q === '?' ? '' : q}`;
}

/* Spec 068: Setup is one page with three views: Overview, Stream (worker groups) and Search (alerts). The view is the
   `?view=` query, so a link or a redirect lands on it. Alerts is no longer a Settings tab: /settings/alerts and /alerts
   land on the Search view. */
export type SetupView = 'overview' | 'stream' | 'search';
export const SETUP_VIEWS: readonly { key: SetupView; name: string }[] = [
  { key: 'overview', name: 'Overview' },
  { key: 'stream', name: 'Stream' },
  { key: 'search', name: 'Search' },
];
export const isSetupView = (v: string | null | undefined): v is SetupView => SETUP_VIEWS.some((s) => s.key === v);

/** The view named by a query string; `fallback` when it names none (or an unknown one). */
export function setupViewOf(search: string, fallback: SetupView = 'overview'): SetupView {
  const v = new URLSearchParams(search).get('view');
  return isSetupView(v) ? v : fallback;
}

/** `/settings/setup` plus `?view=` (Overview has no query), e.g. setupPath('search') → '/settings/setup?view=search'. */
export function setupPath(view: SetupView = 'overview'): string {
  return view === 'overview' ? '/settings/setup' : `/settings/setup?view=${view}`;
}

/** The first-run guide (spec 068 D3): three steps, each one a view. */
export const GUIDE_STEPS: readonly { view: SetupView; title: string; subtitle: string }[] = [
  { view: 'stream', title: 'Choose worker groups', subtitle: 'Where Pulse listens' },
  { view: 'search', title: 'Set up alerts', subtitle: 'How often, and who is told' },
  { view: 'overview', title: 'Deploy', subtitle: 'Check, then deploy' },
];
export const guideIndex = (view: SetupView) => Math.max(0, GUIDE_STEPS.findIndex((g) => g.view === view));
