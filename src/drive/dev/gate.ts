/**
 * Where the developer tools may run: the tune panel, stats and reference overlay show
 * in local dev and on preview builds with `?tune`. On the production site they stay
 * out of the page unless this browser has been unlocked by opening it once with
 * `?tune` (Caspar's call, 2026-12-11; `?tune=off` locks it again), so visitors never
 * load them. Golden-frame captures (`?golden=`) hide them everywhere.
 */

const UNLOCK = "hknd-tune";

export function isProductionHost(): boolean {
  if (typeof location === "undefined") return false;
  // c45p4r.dev itself and any subdomain of it (hk-night-drive.c45p4r.dev, www). Previews are on workers.dev.
  return /(^|\.)c45p4r\.dev$/.test(location.hostname);
}

/** On the live site: `?tune` unlocks the panel in this browser and `?tune=off` locks it; remembered between visits. */
function liveUnlocked(query: URLSearchParams): boolean {
  try {
    if (query.get("tune") === "off") {
      localStorage.removeItem(UNLOCK);
      return false;
    }
    if (query.has("tune")) localStorage.setItem(UNLOCK, "1");
    return localStorage.getItem(UNLOCK) === "1";
  } catch {
    return query.has("tune") && query.get("tune") !== "off";
  }
}

export function devToolsAllowed(): boolean {
  if (typeof location === "undefined") return false;
  const query = new URLSearchParams(location.search);
  if (query.has("golden")) return false;
  if (isProductionHost()) return liveUnlocked(query);
  return import.meta.env.DEV || query.has("tune");
}

/** Whether the panel starts shown: yes in dev and with `?tune` in the address; a remembered unlock on the live site starts hidden. */
export function panelStartsOpen(): boolean {
  if (typeof location === "undefined") return false;
  return (
    !isProductionHost() || new URLSearchParams(location.search).has("tune")
  );
}
