/**
 * The car park intro's shared state (brief: First visit: the car park intro). It sits in
 * the drive chunk because the camera, the drive, the cockpit, the look and the page all
 * check it; the intro itself (Intro.tsx: the car park, the car's body, the walk and the
 * drive out) is a chunk of its own, loaded only when it plays.
 *
 * Who sees it: the first visit to the home page in the drive view (reduced motion and
 * portrait phones are in Simple view already). Returning visitors (localStorage
 * `hk-night-drive:intro`) and golden frames other than 1 go straight to the drive; `?intro=0`
 * skips it and `?intro=1` forces it. The head script in Base.astro decides before first
 * paint and sets `<html data-intro="title">`, so the title card is there from the start.
 *
 * Steps: title (the title card while it loads) → walk (to the car) → sit (in) → mirror
 * (drag it straight; the sound choice) → start (press START) → gear (shift to D) → out
 * (drive out of the car park) → shot (the tracking shot at the exit) → join (on the
 * Corridor, eyes adjusting) → off.
 *
 * The page's own scripts (the Skip intro button, the sound choice) import this too, so it
 * imports nothing heavy: no three.js, no simulation. When the intro ends early, the drive
 * (Driving.tsx) puts the car on the road.
 */
import { atom } from 'nanostores';
import { car } from '../car';
import { storageKey } from '../../lib/paths';
import { $view } from '../state';

export type IntroStep = 'off' | 'title' | 'walk' | 'sit' | 'mirror' | 'start' | 'gear' | 'out' | 'shot' | 'join';

const KEY = storageKey('intro');
const root = typeof document === 'undefined' ? null : document.documentElement;
const STEPS: IntroStep[] = ['title', 'walk', 'sit', 'mirror', 'start', 'gear', 'out', 'shot', 'join'];
const first = root?.dataset.intro as IntroStep | undefined;

export const $intro = atom<IntroStep>(first && STEPS.includes(first) ? first : 'off');
/** The caption under the scene: what to do next (read out politely to screen readers). */
export const $introCaption = atom('');
/** Whether the sound choice (sound on / stay silent) is showing. */
export const $introSoundChoice = atom(false);
/** True once the intro's scene is built and on screen, or when there's no intro (golden frames wait for it). */
export const $introReady = atom($intro.get() === 'off');

/** Levels the intro sets on the drive's look and lights (1 = the drive's own tune). */
export const introLook = { exposure: 1, ambient: 1, fill: 1 };

/** How far out of line the intro holds the rear-view mirror (radians, as its Euler pitch and yaw), for its reflection. */
export const introMirror = { yaw: 0, pitch: 0 };

/** Hooks the intro chunk fills in for the cockpit's controls. Each returns true if it took the press. */
export const introHooks = {
  shift: null as null | (() => boolean),
  /** The sound choice was answered. */
  answered: null as null | (() => void),
};

export const introActive = () => $intro.get() !== 'off';

/** The intro moves the car itself: the drive's simulation and keys wait. */
export const introOwnsDrive = () => {
  const s = $intro.get();
  return s !== 'off' && s !== 'join';
};

/**
 * The road, the city and the rain are out of sight (the car park is showing). Not under
 * the title card, which is opaque: drawing them there compiles their shaders, so the road
 * doesn't stall the frame when it first comes into view at the join.
 */
export const introHidesRoad = () => {
  const s = $intro.get();
  return s !== 'off' && s !== 'join' && s !== 'title';
};

/** The cockpit's controls don't answer the pointer while walking up or sitting in. */
export const introBlocksCockpit = () => {
  const s = $intro.get();
  return s === 'title' || s === 'walk' || s === 'sit' || s === 'shot';
};

function remember() {
  try {
    localStorage.setItem(KEY, 'done');
  } catch {
    // Not remembered: the intro plays again next visit.
  }
}

/** The intro is over (played through, skipped, or a page opened): the drive carries on from here. */
export function finishIntro() {
  if ($intro.get() === 'off') return;
  remember();
  $introCaption.set('');
  $introSoundChoice.set(false);
  Object.assign(introLook, { exposure: 1, ambient: 1, fill: 1 });
  $intro.set('off');
}

/**
 * Skip intro: straight to the drive, the car on and cruising (or parked at a page, if
 * one was opened), the sound as it is. Driving.tsx places the car.
 */
export function skipIntro() {
  if ($intro.get() === 'off') return;
  if (car.power !== 'on') {
    car.power = 'on';
    car.startT = 0;
  }
  finishIntro();
}

/** The visitor's answer to the sound choice (the page turns the sound on itself, inside the click). */
export function answerSound() {
  $introSoundChoice.set(false);
  introHooks.answered?.();
}

if (root) {
  // The car waits in its bay, switched off (Driving.tsx parks the simulation).
  if (introActive()) {
    car.power = 'off';
    car.startT = 0;
  }
  const mirror = () => {
    const s = $intro.get();
    if (s === 'off') delete root.dataset.intro;
    else root.dataset.intro = s;
  };
  $intro.listen(mirror);
  // Switching to Simple view ends it.
  $view.listen((view) => view !== 'drive' && skipIntro());
}
