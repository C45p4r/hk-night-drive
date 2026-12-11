/**
 * Where everything goes in the car park intro, in car park coordinates: metres, x east,
 * y up, z south, the car's bay at the origin (the car reversed in, nose to the aisle,
 * facing north).
 *
 * - The walk: from the aisle, about 35° off the car's front-left corner, toward the car
 *   along that line, round the bonnet and down the right-hand side to the driver's door.
 * - Sitting in: from beside the open door, through it and down into the seat.
 * - The drive out: out of the bay turning right into the aisle, east to the spiral ramp,
 *   down it three quarters of a turn to the ground floor, north to the exit barrier,
 *   out across the pavement and left into the street.
 */
import { CatmullRomCurve3, Matrix4, Quaternion, Vector3 } from 'three/webgpu';

/** The driver's eye in car space (three.js axes: +Y up, −Z forward), right-hand drive. */
export const EYE_IN_CAR = new Vector3(0.37, 1.1, 0.2);
/** The CT200h's wheelbase (m). */
export const WHEELBASE = 2.6;
/** Eye height when walking (m). */
const WALK_EYE = 1.62;

/** Floor to floor (m): the ground floor is this far below the car's level. */
export const STOREY = 2.9;

/** The spiral ramp: centre (x, z), the lane's radius, and the turn it makes (radians). */
export const RAMP = { x: 10, z: 0, radius: 5.5, from: -Math.PI / 2, to: Math.PI } as const;
/** The ground floor's exit lane runs north along this x, through the barrier and the exit. */
export const EXIT_X = RAMP.x - RAMP.radius;
/** The barrier's arm (z), and the line of the building's north face, where the exit opens (z). */
export const BARRIER_Z = -9.5;
export const FACADE_Z = -13.6;
/** The street's westbound (near) lane centre (z). */
export const STREET_Z = -19;

/** A pose along the drive: position (the car's origin, on the ground), heading (0 north, π/2 east) and pitch (nose up +). */
export type Pose = { p: Vector3; heading: number; pitch: number };

type Sample = { s: number; x: number; y: number; z: number; heading: number };

/** The drive out of the car park, sampled every 0.25 m, with distance along it. */
class DrivePath {
  readonly samples: Sample[] = [];
  private x = 0;
  private y = 0;
  private z = 0;
  private heading = 0;
  private s = 0;

  constructor() {
    this.push();
  }

  private push() {
    this.samples.push({ s: this.s, x: this.x, y: this.y, z: this.z, heading: this.heading });
  }

  private advance(x: number, y: number, z: number, heading: number) {
    this.s += Math.hypot(x - this.x, y - this.y, z - this.z);
    Object.assign(this, { x, y, z, heading });
    this.push();
  }

  straight(length: number) {
    const n = Math.ceil(length / 0.25);
    const [x0, z0] = [this.x, this.z];
    for (let i = 1; i <= n; i++) {
      const d = (length * i) / n;
      this.advance(x0 + Math.sin(this.heading) * d, this.y, z0 - Math.cos(this.heading) * d, this.heading);
    }
    return this;
  }

  /** A turn of `angle` radians (positive to the right) on `radius`, dropping `drop` metres on the way. */
  turn(angle: number, radius: number, drop = 0) {
    const dir = Math.sign(angle);
    // The turn's centre: `radius` to the right (or left) of the heading.
    const cx = this.x + Math.cos(this.heading) * radius * dir;
    const cz = this.z + Math.sin(this.heading) * radius * dir;
    const a0 = Math.atan2(this.z - cz, this.x - cx);
    const [y0, h0] = [this.y, this.heading];
    const n = Math.ceil((Math.abs(angle) * radius) / 0.25);
    for (let i = 1; i <= n; i++) {
      const t = i / n;
      const a = a0 + angle * t;
      this.advance(cx + Math.cos(a) * radius, y0 - drop * t, cz + Math.sin(a) * radius, h0 + angle * t);
    }
    return this;
  }

  get length() {
    return this.s;
  }

  /** The samples either side of `s`, and how far between them. */
  private find(s: number): [Sample, Sample, number] {
    const list = this.samples;
    let i = Math.min(list.length - 2, Math.max(0, Math.floor((s / this.s) * (list.length - 1))));
    while (i > 0 && list[i].s > s) i--;
    while (i < list.length - 2 && list[i + 1].s < s) i++;
    const a = list[i];
    const b = list[i + 1];
    return [a, b, Math.min(1, Math.max(0, (s - a.s) / Math.max(1e-6, b.s - a.s)))];
  }

  private yAt(s: number): number {
    const [a, b, t] = this.find(s);
    return a.y + (b.y - a.y) * t;
  }

  /** The pose `s` metres along (clamped), pitched by the heights under its front and rear wheels. */
  at(s: number, out: Pose): Pose {
    const [a, b, t] = this.find(s);
    out.p.set(a.x + (b.x - a.x) * t, a.y + (b.y - a.y) * t, a.z + (b.z - a.z) * t);
    out.heading = a.heading + (b.heading - a.heading) * t;
    out.pitch = Math.atan2(this.yAt(s + WHEELBASE / 2) - this.yAt(s - WHEELBASE / 2), WHEELBASE);
    return out;
  }

  /** Distance along the path where it first reaches z ≤ `z` after `from` metres. */
  whereZ(z: number, from = 0): number {
    for (const p of this.samples) if (p.s >= from && p.z <= z) return p.s;
    return this.s;
  }
}

const rampTurn = RAMP.to - RAMP.from;
export const drivePath = new DrivePath()
  // Out of the bay, turning right into the aisle.
  .straight(0.4)
  .turn(Math.PI / 2, 5.1)
  // East along the aisle to the ramp.
  .straight(RAMP.x - 5.1)
  // Down the spiral, three quarters of a turn.
  .turn(rampTurn, RAMP.radius, STOREY)
  // North through the barrier and out of the building.
  .straight(15.0)
  // Left into the near lane of the street, and away west.
  .turn(-Math.PI / 2, 4)
  .straight(40);

/** Where the car stops for the barrier (its nose short of the arm), and where its nose clears the building. */
export const BARRIER_STOP = drivePath.whereZ(BARRIER_Z + 0.8 + 2.17, 20);
export const NOSE_OUT = drivePath.whereZ(FACADE_Z + 2.17 - 0.3, 20);

const turnBy = (h: number) => new Matrix4().makeRotationY(-h);

/** The car's matrix in the car park for a pose (car space: +Y up, −Z forward). */
export function carMatrix(pose: Pose, out: Matrix4): Matrix4 {
  return out.copy(turnBy(pose.heading)).multiply(new Matrix4().makeRotationX(pose.pitch)).setPosition(pose.p);
}

// ---------------------------------------------------------------------------
// On foot: the walk to the door and sitting in, as position curves with a look target
// per stretch.

export const walkCurve = new CatmullRomCurve3(
  [
    new Vector3(-4.0, WALK_EYE, -5.75),
    new Vector3(-2.3, WALK_EYE, -3.75),
    new Vector3(-0.95, WALK_EYE, -3.25),
    new Vector3(0.6, WALK_EYE, -3.2),
    new Vector3(1.65, WALK_EYE, -2.15),
    new Vector3(1.8, WALK_EYE, -0.84),
    new Vector3(1.62, WALK_EYE, 0.66),
  ],
  false,
  'centripetal',
);

/** Where the walker looks at each point along the walk (0 … 1): the car's face, then its flank, then the door. */
export const WALK_LOOK: [number, Vector3][] = [
  [0, new Vector3(0, 0.62, -0.9)],
  [0.32, new Vector3(0.1, 0.55, -1.6)],
  [0.55, new Vector3(1.0, 0.75, -1.8)],
  [0.78, new Vector3(1.05, 0.9, -0.44)],
  [1, new Vector3(0.88, 0.95, -0.34)],
];

/** From beside the open door, down into the seat (the eye's own spot last). */
export const sitCurve = new CatmullRomCurve3(
  [new Vector3(1.62, WALK_EYE, 0.66), new Vector3(1.38, 1.46, 0.12), new Vector3(0.98, 1.22, 0.0), new Vector3(0.62, 1.12, 0.14), EYE_IN_CAR.clone()],
  false,
  'centripetal',
);

/** Where the eye looks while sitting in (0 … 1), before it settles on the road ahead. */
export const SIT_LOOK: [number, Vector3][] = [
  [0, new Vector3(0.88, 0.95, -0.34)],
  [0.45, new Vector3(0.55, 0.85, -0.84)],
  [0.8, new Vector3(0.37, 0.95, -1.64)],
];

/** Interpolates a look target along a list of (t, point). */
export function lookAlong(list: [number, Vector3][], t: number, out: Vector3): Vector3 {
  let i = 0;
  while (i < list.length - 2 && list[i + 1][0] < t) i++;
  const [t0, a] = list[i];
  const [t1, b] = list[Math.min(i + 1, list.length - 1)];
  const k = t1 > t0 ? Math.min(1, Math.max(0, (t - t0) / (t1 - t0))) : 1;
  const e = k * k * (3 - 2 * k);
  return out.copy(a).lerp(b, e);
}

/** A camera orientation looking from `from` to `to`, level (no roll). */
export function lookRotation(from: Vector3, to: Vector3, out: Quaternion): Quaternion {
  const m = new Matrix4().lookAt(from, to, new Vector3(0, 1, 0));
  return out.setFromRotationMatrix(m);
}

// ---------------------------------------------------------------------------
// The tracking shot: low on the far side of the street, panning with the car as it
// noses out of the exit and turns toward Central.

export const SHOT = {
  /** Seconds. */
  duration: 3.2,
  from: new Vector3(EXIT_X - 6.5, -STOREY + 0.42, STREET_Z - 3.2),
  to: new Vector3(EXIT_X - 8.2, -STOREY + 0.42, STREET_Z - 2.9),
  hfov: 52,
};
