export type HostTheme = 'light' | 'dark';
let last: HostTheme | undefined;
/** The last theme the Cribl shell pushed (undefined before the first CRIBL_APP_LAYOUT); the diagnostics bundle reads it. */
export const hostTheme = (): HostTheme | undefined => last;
/** Applies the Cribl shell's theme (CRIBL_APP_LAYOUT postMessage) to this document. */
export function installThemeBridge(onTheme?: (theme: HostTheme) => void): () => void {
  const onMessage = (event: MessageEvent) => {
    if (event.source !== window.parent) return;
    const data = event.data as { type?: string; theme?: HostTheme } | null;
    if (data?.type !== 'CRIBL_APP_LAYOUT') return;
    if (data.theme !== 'light' && data.theme !== 'dark') return;
    document.body.classList.toggle('dark', data.theme === 'dark');
    last = data.theme;
    onTheme?.(data.theme);
  };
  window.addEventListener('message', onMessage);
  return () => window.removeEventListener('message', onMessage);
}
