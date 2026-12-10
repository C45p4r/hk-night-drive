/**
 * State shared between the page's HTML (visor, About this drive dialog, view toggle)
 * and the 3D island. Both import this module, so they share one instance in the client bundle.
 *
 * The scene keeps its per-frame simulation in plain objects and publishes a
 * snapshot here a few times a second; nothing here should be written every frame.
 */
import { atom, map } from 'nanostores';
import { storageKey } from '../lib/paths';

/** The About this drive dialog is open on the HUD (the music ducks under it). */
export const $about = atom(false);

/** The visor card under the pointer or keyboard focus; its 3D card slides out a little. */
export const $visorHover = atom<string | null>(null);

// ---------------------------------------------------------------------------
// View: the 3D drive, or Simple view (Lite: the still poster, with the visor card).

export type View = 'drive' | 'simple';
export type ViewReason = '' | 'chosen' | 'reduced-motion' | 'no-webgl' | 'slow';

const VIEW_KEY = storageKey('view');
const root = typeof document === 'undefined' ? null : document.documentElement;

/** Read what the inline head script decided before first paint. */
export const $view = atom<View>(root?.dataset.view === 'simple' ? 'simple' : 'drive');
export const $viewReason = atom<ViewReason>((root?.dataset.viewReason as ViewReason) ?? '');
/** True once the canvas has drawn its first frame (the poster then fades out). */
export const $driveLive = atom(false);
/** True once the cabin (the Blender model, or the code blockout in its place) is in the scene. */
export const $cabinReady = atom(false);
/** True once the cockpit's controls and screens (cockpit/, their own chunk) are live on the cabin model. */
export const $cockpitReady = atom(false);
/**
 * Sound on: the music and the car's own sounds (audio/). Off on every visit until the
 * visitor turns it on with a click or key press (the intro's choice, the phone, the
 * Sound button or M), since browsers only let audio start from one.
 */
export const $sound = atom(false);

function applyViewAttributes() {
  if (!root) return;
  root.dataset.view = $view.get();
  root.dataset.viewReason = $viewReason.get();
  root.dataset.drive = $driveLive.get() ? 'live' : 'loading';
}

/** The visitor picked a view with the Simple view toggle. Remembered for next time. */
export function chooseView(view: View) {
  try {
    localStorage.setItem(VIEW_KEY, view);
  } catch {
    // Private mode or blocked storage: the choice just isn't remembered.
  }
  $viewReason.set(view === 'simple' ? 'chosen' : '');
  $view.set(view);
}

/** The scene couldn't start (no WebGPU or WebGL 2). Not remembered. */
export function fallBackToSimple(reason: ViewReason) {
  $viewReason.set(reason);
  $view.set('simple');
}

// ---------------------------------------------------------------------------
// Reduce motion: the drive without exterior shots, smear, sway or bumps.

const MOTION_KEY = storageKey('motion');

function initialReduceMotion(): boolean {
  let stored: string | null = null;
  try {
    stored = localStorage.getItem(MOTION_KEY);
  } catch {
    // Blocked storage: fall back to the OS setting.
  }
  if (stored === 'reduced') return true;
  if (stored === 'full') return false;
  return typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches;
}

/** On from the visitor's last choice, else from the OS setting (which also opens on Simple view). */
export const $reduceMotion = atom(root ? initialReduceMotion() : false);

/** The visitor turned Reduce motion on or off. Remembered for next time. */
export function chooseReduceMotion(on: boolean) {
  try {
    localStorage.setItem(MOTION_KEY, on ? 'reduced' : 'full');
  } catch {
    // Not remembered.
  }
  $reduceMotion.set(on);
}

if (root) {
  $reduceMotion.subscribe((on) => (root.dataset.motion = on ? 'reduced' : 'full'));
  $view.listen(applyViewAttributes);
  $viewReason.listen(applyViewAttributes);
  $driveLive.listen(applyViewAttributes);
}

// ---------------------------------------------------------------------------
// Drive snapshot for the HUD, cluster readouts and tests.

export type Gear = 'P' | 'R' | 'N' | 'D' | 'B';
export type DriveMode = 'ECO' | 'NORMAL' | 'SPORT';
export type Phase = 'cruise' | 'exiting' | 'parked' | 'rejoining';
/** Lanes are numbered left to right: 1 is the exit lane, 2–4 the mainline (road/layout.ts). */
export type Lane = 1 | 2 | 3 | 4;

export const $drive = map({
  speedKmh: 0,
  lane: 2 as Lane,
  gear: 'D' as Gear,
  mode: 'NORMAL' as DriveMode,
  autopilot: true,
  phase: 'cruise' as Phase,
  /** Metres to the next gantry, or -1 when none is ahead in this loop. */
  gantryMetres: -1,
  /** Turn signal for a lane change under way: −1 left, 1 right, 0 none. */
  signal: 0,
});

export type Backend = 'webgpu' | 'webgl' | '';
export type Tier = 'ultra' | 'high' | 'medium';
/** `scale`: the governor's extra render-resolution factor below Medium (1 = the tier's own). */
export const $renderInfo = map({ backend: '' as Backend, tier: 'high' as Tier, scale: 1 });
