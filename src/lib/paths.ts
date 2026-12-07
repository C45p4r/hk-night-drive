/**
 * URLs under the site's base path. The drive will move from the domain's root to
 * c45p4r.dev/hk-night-drive (CLAUDE.md): with `base` set in astro.config.mjs, the
 * home link and every file in public/ follow it, so the move is a config change.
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
 * Local storage keys, named for the project: once the drive shares c45p4r.dev with
 * the portfolio at its root, the two share one storage.
 */
export function storageKey(name: string): string {
  return `hk-night-drive:${name}`;
}
