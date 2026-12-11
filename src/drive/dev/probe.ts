/**
 * A frame-time recorder for the golden-frame tests and performance checks, exposed
 * as `window.__drive` everywhere except the production site.
 */
import { trip } from '../routes/trip';
import { traffic } from '../traffic/state';
import { car } from '../car';
import { $drive, $renderInfo } from '../state';
import { lookHold } from '../look/clock';
import { drive } from '../sim';
import { spill } from '../look/cabinSpill';
import { tune } from '../tunables';
import { isProductionHost } from './gate';

const SIZE = 1800;
const frames = new Float32Array(SIZE);
let count = 0;

export function recordFrame(dt: number) {
  frames[count % SIZE] = dt;
  count++;
}

export type FrameStats = { frames: number; meanMs: number; p50Ms: number; p95Ms: number; p99Ms: number; maxMs: number; fps: number };

/** Frame times over the last (up to) 1800 frames, in milliseconds. */
export function frameStats(): FrameStats {
  const n = Math.min(count, SIZE);
  const sorted = Array.from(frames.subarray(0, n), (s) => s * 1000).sort((a, b) => a - b);
  const pick = (q: number) => (n ? sorted[Math.min(n - 1, Math.floor(q * n))] : 0);
  const mean = n ? sorted.reduce((a, b) => a + b, 0) / n : 0;
  const round = (v: number) => Math.round(v * 100) / 100;
  return {
    frames: n,
    meanMs: round(mean),
    p50Ms: round(pick(0.5)),
    p95Ms: round(pick(0.95)),
    p99Ms: round(pick(0.99)),
    maxMs: round(n ? sorted[n - 1] : 0),
    fps: round(mean ? 1000 / mean : 0),
  };
}

declare global {
  interface Window {
    __drive?: {
      frameStats: typeof frameStats;
      resetFrames: () => void;
      snapshot: () => Record<string, unknown>;
      /** The live tunables, for tests and debugging (same object the Leva panel writes). */
      tune: typeof tune;
      /** The drive simulation state (position, lane, speed), for tests and debugging. */
      sim: typeof drive;
      /** Holds the look clock (drizzle, wipers, grain) at a time in seconds; null lets it run. */
      holdLook: (seconds: number | null) => void;
      /** The R3F store (scene, camera, renderer), for debugging from tests. */
      three?: () => unknown;
      /** The sun visor projected to CSS px, for baking into the Lite poster. */
      visorShapes?: () => unknown;
      /** Screen position (CSS px) of the eye-space point behind photo pixel (px, py) at a depth. */
      projectPhoto?: (px: number, py: number, depth: number) => [number, number];
      /** The lights spilling into the cabin this frame: eye-space position and linear colour. */
      spill?: () => { p: number[]; c: number[] }[];
      /** The car's systems (power, mode, climate, …), live. */
      car: typeof car;
      /** Presses a cockpit control by its part name, as a click would (set by the cockpit chunk once it's live). */
      press?: (name: string) => boolean;
      /** The sound's nodes, once it's on (audio/Sound.tsx), for level checks. */
      sound?: unknown;
      /** The other vehicles (traffic/state.ts), live. */
      traffic?: unknown;
      /** Places a vehicle `ahead` metres from the car in `lane` (set by the traffic chunk once it's live). */
      spawnVehicle?: (model: string, lane: number, ahead: number, police?: boolean, colour?: string) => void;
      /** The trip off the Corridor (routes/trip.ts), live. */
      trip: typeof trip;
    };
  }
}

export function installProbe() {
  if (isProductionHost()) return;
  window.__drive = {
    frameStats,
    resetFrames: () => {
      count = 0;
    },
    snapshot: () => ({ ...$drive.get(), ...$renderInfo.get(), power: car.power, hazard: car.hazard }),
    car,
    tune,
    sim: drive,
    holdLook: (seconds) => {
      lookHold.at = seconds;
    },
    traffic,
    trip,
    spill: () => spill.position.map((p, i) => ({ p: p.value.toArray(), c: spill.color[i].value.toArray() })),
  };
}
