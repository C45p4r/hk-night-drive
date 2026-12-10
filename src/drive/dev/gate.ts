/**
 * Where the developer tools may run. They never run on the production site
 * (CLAUDE.md): the tune panel, stats and reference overlay show in local dev, and on
 * preview builds only with `?tune`. Golden-frame captures (`?golden=`) hide them.
 */

export function isProductionHost(): boolean {
  if (typeof location === 'undefined') return false;
  // c45p4r.dev itself and any subdomain of it (hk-night-drive.c45p4r.dev, www). Previews are on workers.dev.
  return /(^|\.)c45p4r\.dev$/.test(location.hostname);
}

export function devToolsAllowed(): boolean {
  if (typeof location === 'undefined' || isProductionHost()) return false;
  const query = new URLSearchParams(location.search);
  if (query.has('golden')) return false;
  return import.meta.env.DEV || query.has('tune');
}
