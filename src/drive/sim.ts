/**
 * The drive simulation. The car never really moves: it has a distance `s` along the
 * endless road and a (fractional) lane, and the world is drawn relative to it.
 *
 * - Autopilot cruises the through lane at `tune.drive.autopilotKmh` and takes no exits.
 * - W/S (↑/↓) accelerate and brake; A/D (←/→) change one lane per press, smoothly.
 * - Any key takes over; after `autopilotResumeS` without input, autopilot returns,
 *   easing back to the through lane where the lines allow it.
 * - Lane changes across the lane 4 / through-lane line only start if they finish
 *   before it turns continuous at the gantry.
 *
 * Phases: passing the gantry in a slip-road lane commits the car to the slip road
 * (`exiting`): it takes over the pedals and brakes to a stop at the lay-by (`parked`).
 * Setting off again (Esc, D, the P switch) is `rejoining`, under autopilot, which
 * merges back and returns to the through lane.
 *
 * Pulling over (P, the P switch, the hazard button) hands the car to autopilot, which
 * heads for the kerb lane and parks at the next lay-by. The drive mode sets the pace
 * (car.ts), and the car only sets off when it's on.
 */
import { Matrix4, Quaternion, Vector3 } from 'three/webgpu';
import { frameAt, type Frame } from './road/centreline';
import { canCrossToThrough, GANTRY_S, gantryAhead, LAYBY_S, lanePosition, LOOP, loopS } from './road/layout';
import { car, pace, startCar } from './car';
import type { Gear, Phase } from './state';
import { tune } from './tunables';

/** The driver's eye relative to the car's centre on the road: right-hand drive. */
export const EYE_RIGHT = 0.37;
/** No more lane changes this close to the lay-by (m). */
const PARK_LANE_LOCK = 40;

export const drive = {
  s: LOOP + 40,
  /** m/s */
  v: 70 / 3.6,
  /** Lane change: from → to over `duration` seconds; `t` in [0, 1]. */
  from: 5,
  to: 5,
  t: 1,
  duration: 1,
  /** Seconds since the drive started. */
  time: 0,
  lastInput: -Infinity,
  lastLaneChange: -Infinity,
  autopilot: true,
  /** −1 braking, 0 none, +1 accelerating. */
  pedal: 0,
  /** Acceleration (m/s²), smoothed, for the hybrid system indicator. */
  accel: 0,
  phase: 'cruise' as Phase,
  /** Where the car will stop (absolute metres) while exiting or parked. */
  parkS: 0,
  /** Frozen for golden frames: no time, no motion. */
  frozen: false,
  /** World → eye transform (eye space is the cabin's frame), recomputed each step. */
  worldToEye: new Matrix4(),
  /** The car body's orientation, following the road with a little lag. */
  attitude: new Quaternion(),
  attitudeReady: false,
};

const ease = (t: number) => t * t * t * (t * (t * 6 - 15) + 10);

/** The (fractional) lane `dt` seconds from now, following the current lane change. */
export function laneAt(dt = 0): number {
  if (drive.from === drive.to) return drive.to;
  const t = Math.min(1, drive.t + dt / drive.duration);
  return drive.from + (drive.to - drive.from) * ease(Math.max(0, t));
}

/** Lane-change progress 0…1 and direction (−1 left, +1 right), for the head-turn. */
export function laneChangeState(): { progress: number; dir: number } {
  if (drive.from === drive.to || drive.t >= 1) return { progress: 1, dir: 0 };
  return { progress: drive.t, dir: Math.sign(drive.to - drive.from) };
}

export function touch() {
  drive.lastInput = drive.time;
  drive.autopilot = false;
}

/** Ask for a lane change one lane left (−1) or right (+1). Returns false if not allowed now. */
export function changeLane(dir: -1 | 1): boolean {
  if (drive.phase === 'parked') return false;
  const current = laneAt();
  const target = Math.min(5, Math.max(1, Math.round(drive.to) + dir));
  if (target === Math.round(drive.to)) return false;
  // On the slip road the car can only move between the page lanes, and not at the last moment.
  if (drive.phase === 'exiting' && (target === 5 || drive.parkS - drive.s < PARK_LANE_LOCK)) return false;
  const crossesThrough = (current <= 4 && target === 5) || (current > 4 && target <= 4);
  if (crossesThrough && !canCrossToThrough(drive.s, drive.v * tune.drive.laneChangeS)) return false;
  drive.from = current;
  drive.to = target;
  drive.duration = (tune.drive.laneChangeS * Math.max(0.5, Math.abs(target - current))) / Math.sqrt(pace());
  drive.t = 0;
  drive.lastLaneChange = drive.time;
  return true;
}

/** Pull over and park at the next lay-by, under autopilot. False if already parked or on the way. */
export function pullOver(): boolean {
  if (drive.phase === 'parked' || drive.phase === 'exiting') return false;
  car.pullOver = true;
  drive.autopilot = true;
  drive.lastInput = -Infinity;
  return true;
}

/**
 * Set off from the lay-by under autopilot (Esc, D, the P switch). If the car is off it
 * starts first, and sets off once it's ready.
 */
export function rejoin() {
  if (drive.phase !== 'parked') return;
  car.pullOver = false;
  if (car.power !== 'on') {
    startCar();
    car.pendingRejoin = true;
    return;
  }
  car.pendingRejoin = false;
  drive.phase = 'rejoining';
  drive.autopilot = true;
  drive.lastInput = -Infinity;
  drive.lastLaneChange = drive.time;
}

export function step(dt: number) {
  if (drive.frozen) {
    updatePose(0);
    return;
  }
  dt = Math.min(dt, 0.1);
  drive.time += dt;
  const d = tune.drive;
  const v0 = drive.v;

  if (drive.phase === 'parked') {
    drive.v = 0;
    drive.accel = 0;
    updatePose(dt);
    return;
  }

  const resumable = drive.phase === 'cruise' || drive.phase === 'rejoining';
  if (resumable && !drive.autopilot && drive.time - drive.lastInput > d.autopilotResumeS) drive.autopilot = true;

  // Speed.
  const min = d.minKmh / 3.6;
  const max = d.maxKmh / 3.6;
  if (drive.phase === 'exiting') {
    // Hold speed until the braking curve to the lay-by bites, then follow it down.
    const cap = Math.sqrt(2 * d.parkDecel * Math.max(0, drive.parkS - drive.s));
    drive.v = Math.min(drive.v, cap);
  } else if (drive.pedal > 0) drive.v = Math.min(max, drive.v + d.accel * pace() * dt);
  else if (drive.pedal < 0) drive.v = Math.max(min, drive.v - d.brake * pace() * dt);
  else if (drive.autopilot) {
    const target = d.autopilotKmh / 3.6;
    const rate = (drive.v < target ? d.accel : d.brake * 0.5) * pace() * dt;
    drive.v += Math.max(-rate, Math.min(rate, target - drive.v));
  }

  // Lane change progress.
  if (drive.from !== drive.to) {
    drive.t = Math.min(1, drive.t + dt / drive.duration);
    if (drive.t >= 1) drive.from = drive.to;
  }

  // Autopilot heads back to the through lane (or, pulling over, to the kerb lane), one lane at a time, where allowed.
  const goal = car.pullOver ? 1 : 5;
  if (resumable && drive.autopilot && drive.from === drive.to && drive.to !== goal && drive.time - drive.lastLaneChange > 1.5) {
    changeLane(drive.to < goal ? 1 : -1);
  }
  if (drive.phase === 'rejoining' && drive.from === 5 && drive.to === 5) drive.phase = 'cruise';

  const before = drive.s;
  drive.s += drive.v * dt;

  // Passing the gantry in a page lane commits the car to the slip road.
  const l0 = loopS(before);
  const l1 = loopS(drive.s);
  if (resumable && l0 < GANTRY_S && l1 >= GANTRY_S && Math.round(drive.to) <= 4) {
    drive.phase = 'exiting';
    drive.autopilot = false;
    drive.pedal = 0;
    drive.parkS = drive.s - l1 + LAYBY_S;
  }

  if (drive.phase === 'exiting' && drive.parkS - drive.s < 0.05) {
    drive.s = drive.parkS;
    drive.v = 0;
    drive.phase = 'parked';
    const lane = Math.min(4, Math.max(1, Math.round(drive.to))) as 1 | 2 | 3 | 4;
    drive.from = drive.to = lane;
    drive.t = 1;
  }

  drive.accel += ((drive.v - v0) / dt - drive.accel) * (1 - Math.exp(-dt / 0.35));
  updatePose(dt);
}

const fNow: Frame = { p: new Vector3(), t: new Vector3(), r: new Vector3(), u: new Vector3() };
const fNext: Frame = { p: new Vector3(), t: new Vector3(), r: new Vector3(), u: new Vector3() };
const pNow = new Vector3();
const pNext = new Vector3();
const fwd = new Vector3();
const right = new Vector3();
const up = new Vector3();
const basis = new Matrix4();
const target = new Quaternion();
const eye = new Matrix4();
const ONE = new Vector3(1, 1, 1);
const eyeOffset = new Matrix4();
/** Look-ahead for the car's heading (s), and the least distance it looks ahead (m). */
const LOOK = 0.25;
const LOOK_MIN = 4;

/** Where the car is and which way it points, from the road, the lane and the lane change. */
function updatePose(dt: number) {
  const s = drive.s;
  const lane = laneAt();
  const now = lanePosition(lane, s);
  frameAt(s, fNow);
  pNow.copy(fNow.p).addScaledVector(fNow.r, now.x).addScaledVector(fNow.u, now.y);

  // Heading: toward where the car will be a moment from now (lane change and slip road included).
  const ahead = Math.max(LOOK_MIN, drive.v * LOOK);
  const next = lanePosition(laneAt(ahead / Math.max(drive.v, 0.1)), s + ahead);
  frameAt(s + ahead, fNext);
  pNext.copy(fNext.p).addScaledVector(fNext.r, next.x).addScaledVector(fNext.u, next.y);
  fwd.subVectors(pNext, pNow).normalize();
  right.crossVectors(fwd, fNow.u).normalize();
  up.crossVectors(right, fwd);
  basis.makeBasis(right, up, fwd.negate());
  target.setFromRotationMatrix(basis);

  const lag = tune.motion.followLagS;
  if (!drive.attitudeReady || dt === 0 || lag <= 0) {
    drive.attitude.copy(target);
    drive.attitudeReady = true;
  } else {
    drive.attitude.slerp(target, 1 - Math.exp(-dt / lag));
  }

  eye.compose(pNow, drive.attitude, ONE);
  eye.multiply(eyeOffset.makeTranslation(EYE_RIGHT, tune.camera.eyeHeight, 0));
  drive.worldToEye.copy(eye).invert();
}

/** Snapshot for the HUD and cluster. */
export function readout() {
  const ahead = gantryAhead(drive.s);
  const parked = drive.phase === 'parked';
  return {
    speedKmh: drive.v * 3.6,
    lane: Math.min(5, Math.max(1, Math.round(laneAt()))) as 1 | 2 | 3 | 4 | 5,
    autopilot: drive.autopilot,
    phase: drive.phase,
    gear: (parked ? 'P' : 'D') as Gear,
    gantryMetres: ahead <= 400 && drive.phase !== 'exiting' && !parked ? ahead : -1,
    /** The indicator for the lane change under way: −1 left, 1 right, 0 none. */
    signal: laneChangeState().dir,
  };
}

/** Cruise the through lane from `s` (absolute metres) under autopilot: the end of the car park intro, or skipping it. */
export function cruise(s: number, kmh = tune.drive.autopilotKmh) {
  drive.s = s;
  drive.v = kmh / 3.6;
  drive.from = drive.to = 5;
  drive.t = 1;
  drive.pedal = 0;
  drive.accel = 0;
  drive.phase = 'cruise';
  drive.autopilot = true;
  drive.lastInput = -Infinity;
  drive.lastLaneChange = drive.time;
  drive.attitudeReady = false;
  car.pullOver = false;
  car.pendingRejoin = false;
}

export type DrivePreset = { s: number; kmh: number; from: number; to: number; t: number; pulledOver?: boolean };

/** Put the car somewhere exactly, for golden frames. */
export function placeCar(p: DrivePreset) {
  drive.s = p.s;
  drive.v = p.kmh / 3.6;
  drive.from = p.from;
  drive.to = p.to;
  drive.t = p.from === p.to ? 1 : p.t;
  drive.duration = tune.drive.laneChangeS * Math.max(0.5, Math.abs(p.to - p.from));
  const parked = !!p.pulledOver;
  drive.phase = parked ? 'parked' : 'cruise';
  drive.parkS = parked ? p.s : 0;
  drive.attitudeReady = false;
  drive.frozen = true;
  car.pullOver = !!p.pulledOver;
  updatePose(0);
}
