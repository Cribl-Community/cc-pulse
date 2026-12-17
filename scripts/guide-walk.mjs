// Spec 080 D6: the Setup guide has five steps (Choose worker groups, Listen, Sender keys, Set up alerts, Deploy).
// These helpers move a Playwright page through it with Previous / Next, waiting for each view's line under the title.
// The Listen step's Next waits for listenReady, so a fixture carries an old KV setup/listen window (LISTEN_KV).
const SUB = {
  stream: 'The worker groups Pulse watches',
  listen: 'Pulse measures every sender key for a few minutes',
  keys: 'Choose the key that names the senders of each source',
  search: 'Scheduled detection and notifications in Cribl Search',
  overview: 'One plan for the whole fleet',
};
export const ORDER = ['stream', 'listen', 'keys', 'search', 'overview'];
/** A listen window that started long ago (KV setup/listen), so Next on Listen is open. */
export const LISTEN_KV = { 'setup/listen': { startS: 1_700_000_000, endS: 1_700_000_300 } };
export const waitView = (page, view) => page.getByText(SUB[view], { exact: true }).waitFor({ timeout: 10000 });
export async function nextStep(page, to) {
  await page.getByRole('button', { name: 'Next', exact: true }).click({ timeout: 10000 });
  if (to) await waitView(page, to);
}
export async function previousStep(page, to) {
  await page.getByRole('button', { name: 'Previous', exact: true }).click();
  if (to) await waitView(page, to);
}
export async function currentView(page) {
  for (const v of ORDER) if (await page.getByText(SUB[v], { exact: true }).count()) return v;
  return null;
}
/** Walk the guide's Previous / Next to a view. */
export async function goTo(page, view) {
  for (let i = 0; i < 8; i++) {
    const cur = await currentView(page);
    if (cur === view) return;
    const d = ORDER.indexOf(view) - ORDER.indexOf(cur);
    await (d > 0 ? nextStep(page, ORDER[ORDER.indexOf(cur) + 1]) : previousStep(page, ORDER[ORDER.indexOf(cur) - 1]));
  }
}
/** Any step → Deploy (the last step), where Deploy everything is. */
export async function toDeploy(page) {
  await goTo(page, 'overview');
  await page.getByRole('button', { name: 'Deploy everything', exact: true }).waitFor({ timeout: 5000 });
}
/** Any step → Set up alerts. */
export const toSearch = (page) => goTo(page, 'search');
/** Any step → Choose worker groups. */
export const toStream = (page) => goTo(page, 'stream');
/** A probe search job is a read (POST /search/jobs creates an ad-hoc search); the "no writes" checks leave it out. */
export const isProbeRead = (w) => /^POST \S*\/search\/jobs$/.test(w);
