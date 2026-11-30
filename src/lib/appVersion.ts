// App id and version, injected at build time from package.json (see vite.config.ts).
// The fallbacks apply only where the define is absent (node tests).
export const APP_ID: string = typeof __APP_ID__ !== 'undefined' ? __APP_ID__ : 'cc-pulse'
export const APP_VERSION: string = typeof __APP_VERSION__ !== 'undefined' ? __APP_VERSION__ : '0.0.0'
