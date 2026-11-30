// Spec 068: Setup is one page with views (Stream / Search / Overview). A first run is guided: Stream → Next → Search → Next → Deploy.
// These helpers move a Playwright page through the guide without clicking a TabNav link (a link needs the app's RouterProvider).
// Each view says what it is for under the title; the helpers wait for that line.
const SUB = { stream: 'The worker groups Pulse watches', search: 'Scheduled detection and notifications in Cribl Search', overview: 'One plan for the whole fleet' };
export const waitView = (page, view) => page.getByText(SUB[view], { exact: true }).waitFor({ timeout: 5000 });
export async function nextStep(page, to) {
  await page.getByRole('button', { name: 'Next', exact: true }).click();
  if (to) await waitView(page, to);
}
export async function previousStep(page, to) {
  await page.getByRole('button', { name: 'Previous', exact: true }).click();
  if (to) await waitView(page, to);
}
/** Stream (step 1) → Overview (step 3), where Deploy everything is. */
export async function toDeploy(page) {
  await nextStep(page, 'search');
  await nextStep(page, 'overview');
  await page.getByRole('button', { name: 'Deploy everything', exact: true }).waitFor({ timeout: 5000 });
}
/** Overview (step 3) → Stream (step 1), where the worker groups table is. */
export async function toStream(page) {
  await previousStep(page, 'search');
  await previousStep(page, 'stream');
}
/** Overview (step 3) → Search (step 2). */
export async function toSearch(page) {
  await previousStep(page, 'search');
}

const ORDER = ['stream', 'search', 'overview'];
/** Which view is showing (the guide only). */
export async function currentView(page) {
  for (const v of ORDER) if (await page.getByText(SUB[v], { exact: true }).count()) return v;
  return null;
}
/** Walk the guide's Previous / Next to a view. */
export async function goTo(page, view) {
  for (let i = 0; i < 4; i++) {
    const cur = await currentView(page);
    if (cur === view) return;
    const d = ORDER.indexOf(view) - ORDER.indexOf(cur);
    await (d > 0 ? nextStep(page, ORDER[ORDER.indexOf(cur) + 1]) : previousStep(page, ORDER[ORDER.indexOf(cur) - 1]));
  }
}
