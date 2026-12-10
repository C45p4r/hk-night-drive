/**
 * Golden-frame presets (`?golden=3` etc., with `?seed=1997&tier=high|medium`): put
 * the car at an exact spot on the seeded road and freeze time, the clock and camera
 * motion, so Playwright captures the same frame every run. Not available on the production site.
 *
 * - 1: the car park intro, standing about 35° off the car's front-left corner before
 *   the first click (the intro holds still, its tubes unflickering)
 * - 2: start-up, mid needle sweep, pulled over at the lay-by
 * - 3: cruising in autopilot's lane (lane 2), the final advance gantry (FADS) 150 m ahead (the T_12831 overlay frame)
 * - 3b: the same, 40 m from the gantry so its panels read
 * - 4: halfway through a lane change on the mainline (lane 2 to 3), 80 m before the gantry
 * - 5: pulled over at the lay-by, About this drive open on the HUD (open `/?golden=5#about`)
 * - 6: the joining shot (drone pull-up) 2.6 s in, cruising in lane 2 before the 1 km sign
 * - 7: the lay-by tracking shot 2 s in, pulled over at the lay-by
 * - 8: the chase shot 1 s in, pulled over at the lay-by
 */
import { car, clock } from './car';
import { isProductionHost } from './dev/gate';
import { GANTRY_S, HOME_LANE, LAYBY_S, LOOP } from './road/layout';
import { drive, placeCar, type DrivePreset } from './sim';

const LOOP_START = 2 * LOOP;

const PRESETS: Record<string, DrivePreset> = {
  '2': { s: LOOP_START + LAYBY_S, kmh: 0, from: 1, to: 1, t: 1, pulledOver: true },
  '3': { s: LOOP_START + GANTRY_S - 150, kmh: 70, from: HOME_LANE, to: HOME_LANE, t: 1 },
  '3b': { s: LOOP_START + GANTRY_S - 40, kmh: 70, from: HOME_LANE, to: HOME_LANE, t: 1 },
  '4': { s: LOOP_START + GANTRY_S - 80, kmh: 70, from: HOME_LANE, to: HOME_LANE + 1, t: 0.5 },
  '5': { s: LOOP_START + LAYBY_S, kmh: 0, from: 1, to: 1, t: 1, pulledOver: true },
  '6': { s: LOOP_START + GANTRY_S - 1150, kmh: 70, from: HOME_LANE, to: HOME_LANE, t: 1 },
  '7': { s: LOOP_START + LAYBY_S, kmh: 0, from: 1, to: 1, t: 1, pulledOver: true },
  '8': { s: LOOP_START + LAYBY_S, kmh: 0, from: 1, to: 1, t: 1, pulledOver: true },
};

/** Golden frames inside an exterior shot: which, and how many seconds in (shots/Shots.tsx holds it there). */
export const GOLDEN_SHOTS: Record<string, readonly ['join' | 'pullover' | 'rejoin', number]> = {
  '6': ['join', 2.6],
  '7': ['pullover', 2],
  '8': ['rejoin', 1],
};

export function goldenFrame(): string | null {
  if (typeof location === 'undefined' || isProductionHost()) return null;
  const id = new URLSearchParams(location.search).get('golden');
  return id && (id in PRESETS || id === '1') ? id : null;
}

/** Applies the preset for `?golden=`. Returns false when there isn't one. */
export function applyGoldenPreset(): boolean {
  const id = goldenFrame();
  if (!id) return false;
  if (id === '1') drive.frozen = true;
  else placeCar(PRESETS[id]);
  // Every frame shows the same time, and frame 2 holds the start-up 1.2 s in (needle on its way back, splash up, phone lit).
  clock.fixed = new Date(2026, 11, 4, 1, 30);
  if (id === '2') {
    car.power = 'starting';
    car.startT = 1.2;
  }
  return true;
}

/** Frames to let settle (tiles, textures, tier resolution) before the capture is flagged ready. */
export const GOLDEN_SETTLE_FRAMES = 45;
