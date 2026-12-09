/**
 * The other vehicles on the road, as the drive simulation sees them: where they are
 * and how big, so the car never changes lane into one or drives into the back of
 * one (brief: smooth and impossible to crash). The traffic chunk (traffic/Traffic.tsx)
 * fills and moves the list; this module stays tiny so the main chunk can read it.
 */
export type ModelId = 'taxi' | 'mpv' | 'ev' | 'van' | 'bus';

export type Vehicle = {
  id: number;
  model: ModelId;
  colour: string;
  police: boolean;
  /** Distance along the road of the vehicle's centre (m). */
  s: number;
  /** m/s */
  v: number;
  /** Lane change from → to, t in [0, 1] over `duration` s. */
  from: number;
  to: number;
  t: number;
  duration: number;
  /** Speed it would like to drive at (m/s). */
  wanted: number;
  length: number;
  braking: boolean;
  /** −1 left, +1 right, 0 off. */
  indicator: number;
};

export const traffic = {
  vehicles: [] as Vehicle[],
  /** The traffic chunk is in and has placed what golden frames need. */
  ready: false,
};

const ease = (t: number) => t * t * t * (t * (t * 6 - 15) + 10);

/** The (fractional) lane a vehicle is in now. */
export function vehicleLane(v: Vehicle): number {
  if (v.from === v.to) return v.to;
  return v.from + (v.to - v.from) * ease(Math.min(1, v.t));
}

/** True if a vehicle is in or moving through lane `lane`. */
export function inLane(v: Vehicle, lane: number): boolean {
  return Math.abs(vehicleLane(v) - lane) < 0.75 || Math.round(v.to) === lane;
}

/** The car's own length (CT200h, about 4.35 m), centred on `drive.s`. */
export const CAR_LENGTH = 4.35;

/**
 * The nearest vehicle ahead in any of `lanes`, from a front bumper at `front`: the
 * gap to its rear (m) and its speed, or null.
 */
export function leadIn(front: number, lanes: readonly number[], except?: Vehicle): { gap: number; v: number; vehicle: Vehicle } | null {
  let best: { gap: number; v: number; vehicle: Vehicle } | null = null;
  for (const o of traffic.vehicles) {
    if (o === except) continue;
    const rear = o.s - o.length / 2;
    const gap = rear - front;
    if (gap < -0.5 || (best && gap >= best.gap)) continue;
    if (!lanes.some((l) => inLane(o, l))) continue;
    best = { gap: Math.max(0, gap), v: o.v, vehicle: o };
  }
  return best;
}

/** True if any vehicle in `lane` overlaps road distances [a, b]. */
export function laneBusy(lane: number, a: number, b: number, except?: Vehicle): boolean {
  for (const o of traffic.vehicles) {
    if (o === except || !inLane(o, lane)) continue;
    if (o.s + o.length / 2 > a && o.s - o.length / 2 < b) return true;
  }
  return false;
}
