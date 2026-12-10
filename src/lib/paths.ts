/**
 * URLs under the site's base path. The drive lives at the root of its own subdomain
 * (hk-night-drive.c45p4r.dev), but with `base` set in astro.config.mjs the home link and
 * every file in public/ would follow it, so a move under a path stays a config change.
 * Never write a root-absolute URL ('/models/…') in the code; go through these.
 */
const BASE = import.meta.env.BASE_URL.replace(/\/?$/, '/');

/** The home page, with a trailing slash. */
export const HOME = BASE;

/** A file in public/ by its path there ('models/cabin.glb'; a leading slash is ignored). */
export function publicUrl(path: string): string {
  return BASE + path.replace(/^\/+/, '');
}

/**
 * Local storage keys, named for the project, so they never clash with anything else
 * that shares an origin with the drive (the root domain serves it too, for now).
 */
export function storageKey(name: string): string {
  return `hk-night-drive:${name}`;
}
