// In-app documentation tree (spec 069 D2). Pure: no React, no import.meta.
// Titles are the navigation labels (Capra TabNav: short, never wrapped, 32 characters at most); each page's own
// heading comes from its Markdown.
export type DocPage = { slug: string; title: string; file: string };
export type DocGroup = { key: string; title: string; pages: DocPage[] };

export const DOCS_TREE: DocGroup[] = [
  {
    key: 'getting-started',
    title: 'Getting started',
    pages: [
      { slug: 'index', title: 'Pulse documentation', file: 'README.md' },
      { slug: 'install', title: 'Install Pulse', file: 'install.md' },
      { slug: 'first-run', title: 'First run', file: 'first-run.md' },
    ],
  },
  {
    key: 'using-pulse',
    title: 'Using Pulse',
    pages: [
      { slug: 'screens', title: 'The screens', file: 'screens.md' },
      { slug: 'policies', title: 'Policies', file: 'policies.md' },
      { slug: 'thresholds', title: 'Thresholds', file: 'thresholds.md' },
      { slug: 'retire-a-sender', title: 'Retire a sender', file: 'retire-a-sender.md' },
      { slug: 'ask-pulse', title: 'Ask Pulse', file: 'ask-pulse.md' },
    ],
  },
  {
    key: 'alerts',
    title: 'Alerts',
    pages: [
      { slug: 'channels', title: 'Notification channels', file: 'channels.md' },
      { slug: 'routing', title: 'Alert routing', file: 'routing.md' },
      { slug: 'alert-payload', title: 'Alert payload', file: 'alert-payload.md' },
    ],
  },
  {
    key: 'how-pulse-works',
    title: 'How Pulse works',
    pages: [
      { slug: 'architecture', title: 'Architecture', file: 'architecture.md' },
      { slug: 'stream-pack', title: 'The Stream pack', file: 'stream-pack.md' },
      { slug: 'sender-names', title: 'Sender names', file: 'sender-names.md' },
      { slug: 'sender-keys', title: 'Choosing sender keys', file: 'sender-keys.md' },      { slug: 'search-chain', title: 'Search chain', file: 'search-chain.md' },
      { slug: 'incidents', title: 'Incident lifecycle', file: 'incidents.md' },
    ],
  },
  {
    key: 'administration',
    title: 'Administration',
    pages: [
      { slug: 'deploy', title: 'What Deploy writes', file: 'deploy.md' },
      { slug: 'upgrading', title: 'Upgrading', file: 'upgrading.md' },
      { slug: 'permissions', title: 'Permissions', file: 'permissions.md' },
      { slug: 'data-storage', title: 'Data and storage', file: 'data-storage.md' },
      { slug: 'remove-pulse', title: 'Removing Pulse', file: 'remove-pulse.md' },
    ],
  },
  {
    key: 'troubleshooting',
    title: 'Troubleshooting',
    pages: [
      { slug: 'health-check', title: 'Health check', file: 'health-check.md' },
      { slug: 'health-and-runs', title: 'Health and Search runs', file: 'health-and-runs.md' },
      { slug: 'diagnostics', title: 'Diagnostics bundle', file: 'diagnostics.md' },
      { slug: 'common-problems', title: 'Common problems', file: 'common-problems.md' },
    ],
  },
  {
    key: 'reference',
    title: 'Reference',
    pages: [
      { slug: 'glossary', title: 'Glossary', file: 'glossary.md' },
      { slug: 'saved-searches', title: 'Saved searches', file: 'saved-searches.md' },
      { slug: 'pack-variables', title: 'Pack variables', file: 'pack-variables.md' },
    ],
  },
];

export function allDocPages(): DocPage[] {
  return DOCS_TREE.flatMap((g) => g.pages);
}

export function docPage(slug: string): DocPage | undefined {
  return allDocPages().find((p) => p.slug === slug);
}
