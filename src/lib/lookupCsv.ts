// The CSV text a Pulse lookup upload sends (spec 043 D1: the manifest hashes exactly this text).
// It builds the same string as publishLookup in api.ts; scripts/test-search-manifest.mjs checks the two agree.
const csvCell = (v: unknown) => `"${String(v ?? '').replace(/"/g, '""')}"`;
export const lookupCsv = (header: string[], rows: unknown[][]) =>
  [header.join(','), ...rows.map((r) => r.map(csvCell).join(','))].join('\n') + '\n';
