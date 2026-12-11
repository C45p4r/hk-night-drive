/**
 * The exterior shots on the road (brief: Cinematic direction): a few seconds outside the
 * car at the big moments, then back to the driver's seat.
 *
 * - `join`: a drone pull-up over the harbour as the drive starts on the Corridor (after
 *   the car park intro, or a few seconds in for a returning visitor; once a visit).
 * - `pullover`: a side tracking shot as the car eases into the lay-by.
 * - `rejoin`: a rear chase shot as it merges back into traffic.
 *
 * Rules: never in Simple view, under Reduce motion, with About this drive open or while
 * the car park intro plays; any key, click or tap ends a shot at once (Shot.astro). The
 * shots chunk (Shots.tsx) decides when, moves the camera and shows the car from outside;
 * this module only holds the state, so the page and the drive can share it cheaply.
 */
import { trip } from '../routes/trip';
import { atom } from 'nanostores';
import { introActive } from '../intro/state';
import { $about, $reduceMotion, $view } from '../state';

export type ShotKind = 'join' | 'pullover' | 'rejoin';

/** How long each shot runs (s). The pull-over may end sooner, once the car has stopped. */
export const SHOT_LENGTH: Record<ShotKind, number> = { join: 4.2, pullover: 3.6, rejoin: 3.4 };

/** The shot playing now, or '' in the driver's seat. */
export const $shot = atom<ShotKind | ''>('');

export const shot = {
  /** Seconds into the current shot. */
  t: 0,
  /** True once the shots chunk has the car's exterior ready to show. */
  ready: false,
};

/** Whether a shot may start now. */
export function shotsAllowed(): boolean {
  return shot.ready && $view.get() === 'drive' && !$reduceMotion.get() && !$about.get() && !introActive() && !trip.leg;
}

/** Start a shot if the rules allow one. */
export function playShot(kind: ShotKind): boolean {
  if (!shotsAllowed() || $shot.get()) return false;
  shot.t = 0;
  $shot.set(kind);
  return true;
}

/** Back to the driver's seat (the shot ran out, or a key, click or tap skipped it). */
export function endShot() {
  if ($shot.get()) $shot.set('');
}

// Anything that rules shots out ends the one playing.
const stop = () => {
  if (!shotsAllowed()) endShot();
};
$about.listen(stop);
$reduceMotion.listen(stop);
$view.listen(stop);
