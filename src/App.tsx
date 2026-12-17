import { lazy, Suspense } from 'react';
import { BrowserRouter, Link, Navigate, Route, Routes, useHref, useLocation, useNavigate, useParams } from 'react-router-dom';
import { Alert, Badge, RouterProvider, Spinner, Text, VerticalNavigation } from '@capra/core';
import { Book, Cog, DatabaseOutlined, HistoryOutlined, HomeOutlined, IdCard, WorkersOutlined } from '@capra/icons';
import { PulseProvider, TimeScopeProvider } from './state';
import { ErrorBoundary } from './components/ErrorBoundary';
import { NoveltyProvider, newCount, useNoveltyCtx } from './noveltyContext';
import { importWithRetry } from './lib/lazyRetry';
import { Unwired } from './components/Unwired';
import { hostMode } from './lib/host';
import { MarketplaceUpdate } from './components/MarketplaceUpdate';
import { SetupGuide } from './components/SetupGuide';
import { useScopeNotice } from './scopeContext';
import { setupPath, type SettingsTab } from './lib/nav';
import pulseMark from './assets/pulse-mark.svg';

const Overview = lazy(() => importWithRetry(() => import('./pages/Overview')).then((m) => ({ default: m.Overview })));
const Groups = lazy(() => importWithRetry(() => import('./pages/Groups')).then((m) => ({ default: m.Groups })));
const GroupDetail = lazy(() => importWithRetry(() => import('./pages/Groups')).then((m) => ({ default: m.GroupDetail })));
const Assets = lazy(() => importWithRetry(() => import('./pages/Assets')).then((m) => ({ default: m.Assets })));
const Asset = lazy(() => importWithRetry(() => import('./pages/Asset')).then((m) => ({ default: m.Asset })));
const Settings = lazy(() => importWithRetry(() => import('./pages/Settings')).then((m) => ({ default: m.Settings })));
const Incidents = lazy(() => importWithRetry(() => import('./pages/Incidents')).then((m) => ({ default: m.Incidents })));
const Identity = lazy(() => importWithRetry(() => import('./pages/Identity')).then((m) => ({ default: m.Identity })));
const Docs = lazy(() => importWithRetry(() => import('./pages/Docs')).then((m) => ({ default: m.Docs })));

/* Spec 013 §1: five primary items; config lives under the Settings footer item as tabs. */
const NAV = [
  { to: '/', label: 'Overview', icon: HomeOutlined },
  { to: '/incidents', label: 'Incidents', icon: HistoryOutlined },
  { to: '/senders', label: 'Senders', icon: DatabaseOutlined },
  { to: '/groups', label: 'Worker groups', icon: WorkersOutlined },
  { to: '/sender-names', label: 'Sender names', icon: IdCard },
];

/** Old config routes (still linked from alerts and docs) → their Settings tab, keeping the query string. */
export function LegacyRedirect({ tab }: { tab: SettingsTab }) {
  const { search } = useLocation();
  return <Navigate to={`/settings/${tab}${search}`} replace />;
}

/** Spec 068: the Alerts page is Setup's Search view — /alerts lands there. */
export function LegacyAlertsRedirect() {
  return <Navigate to={setupPath('search')} replace />;
}

/** Spec 041: /deploy no longer has a tab — land on Setup, keeping the query string. */
export function LegacyDeployRedirect() {
  const { search } = useLocation();
  return <Navigate to={`/settings/setup${search}`} replace />;
}

/** Spec 045: the Assets page is now Senders — old /assets and /assets/:asset links land on /senders…, keeping the query string. */
export function LegacySendersRedirect() {
  const { asset } = useParams();
  const { search } = useLocation();
  return <Navigate to={`/senders${asset ? `/${encodeURIComponent(asset)}` : ''}${search}`} replace />;
}

/** The Identity page is now Sender names — old /identity links (alerts, docs, bookmarks) land there, keeping the query string. */
export function LegacyIdentityRedirect() {
  const { search } = useLocation();
  return <Navigate to={`/sender-names${search}`} replace />;
}

/** The route table. Hook-free so tests can read it with createRoutesFromChildren. */
export function AppRoutes() {
  return (
    <Routes>
      <Route path="/" element={<Overview />} />
      <Route path="/groups" element={<Groups />} /><Route path="/groups/:group" element={<GroupDetail />} />
      <Route path="/senders" element={<Assets />} /><Route path="/senders/:sender" element={<Asset />} />
      <Route path="/assets" element={<LegacySendersRedirect />} />
      <Route path="/assets/:asset" element={<LegacySendersRedirect />} />
      <Route path="/incidents" element={<Incidents />} /><Route path="/sender-names" element={<Identity />} />
      <Route path="/identity" element={<LegacyIdentityRedirect />} />
      <Route path="/settings" element={<LegacyRedirect tab="general" />} />
      <Route path="/settings/:tab" element={<Settings />} />
      <Route path="/thresholds" element={<LegacyRedirect tab="thresholds" />} />
      <Route path="/policies" element={<LegacyRedirect tab="policies" />} />
      <Route path="/alerts" element={<LegacyAlertsRedirect />} />
      <Route path="/deploy" element={<LegacyDeployRedirect />} />
      <Route path="/docs/:slug?" element={<Docs />} />
      <Route path="*" element={<Navigate to="/" replace />} />
    </Routes>
  );
}

export function Shell() {
  const { pathname } = useLocation();
  const navigate = useNavigate();
  const notice = useScopeNotice();
  const active = (to: string) => (to === '/' ? pathname === '/' : pathname.startsWith(to));
  // Spec 082 D9: the count of new sources, from the shell's one novelty pass (NoveltyProvider).
  const newSources = newCount(useNoveltyCtx().items).sources;
  return (
    <RouterProvider navigate={(to) => navigate(to)} useHref={useHref}>
      <div className="shell">
        <div className="shell-nav">
        <VerticalNavigation>
          <div className="nav-brand">
            <img src={pulseMark} alt="" className="nav-brand-mark" />
            <Text variant="heading-xs">Pulse</Text>
          </div>
          <VerticalNavigation.ItemList>
            {NAV.map((n) => <VerticalNavigation.Item key={n.to} as={Link} to={n.to} icon={<n.icon />} label={n.label} isActive={active(n.to)}
              rightElement={n.to === '/sender-names' && newSources > 0
                ? <Badge appearance="info" count={newSources} aria-label={`${newSources} new source${newSources === 1 ? '' : 's'}`} /> : undefined} />)}
          </VerticalNavigation.ItemList>
          <VerticalNavigation.Footer>
            <VerticalNavigation.Item as={Link} to="/settings/general" icon={<Cog />} label="Settings" isActive={active('/settings')} />
            <VerticalNavigation.Item as={Link} to="/docs" icon={<Book />} label="Documentation" isActive={active('/docs')} />
          </VerticalNavigation.Footer>
        </VerticalNavigation>
        </div>
        <main className="main">
          {notice && <Alert appearance="info" onDismiss>{notice}</Alert>}
          <Suspense fallback={<Spinner />}>
            <ErrorBoundary key={pathname}>
              <AppRoutes />
            </ErrorBoundary>
          </Suspense>
        </main>
        <MarketplaceUpdate />
      </div>
    </RouterProvider>
  );
}

export default function App() {
  if (hostMode() === 'unwired') return <Unwired />;
  // The outer boundary catches what the page boundary cannot (the providers, the nav, the update banner): without it
  // an error there unmounts the whole app and leaves a blank frame. It sits outside the router, so no in-app link.
  return (
    <ErrorBoundary outsideRouter>
      <BrowserRouter basename={window.CRIBL_BASE_PATH}><TimeScopeProvider><PulseProvider><NoveltyProvider><SetupGuide><Shell /></SetupGuide></NoveltyProvider></PulseProvider></TimeScopeProvider></BrowserRouter>
    </ErrorBoundary>
  );
}
