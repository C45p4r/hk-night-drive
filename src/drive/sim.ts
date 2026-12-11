/**
 * The drive simulation. The car never really moves: it has a distance `s` along the
 * endless road and a (fractional) lane, and the world is drawn relative to it.
 *
 * - Autopilot cruises the mainline's left lane (HOME_LANE) at about
 *   `tune.drive.autopilotKmh`, drifting a few km/h either side as a driver's foot does,
 *   and takes no exits.
 * - W/S (↑/↓) accelerate and brake; let go of both and the car coasts down (more
 *   in B, the engine-braking gear). A/D (←/→) ask for a lane change: the indicator
 *   flashes first (`signalLeadS`), then the car moves across on a minimum-jerk path
 *   that keeps its sideways speed if the change is redirected halfway.
 * - Any key takes over; after `autopilotResumeS` without input, autopilot returns,
 *   easing back to its lane where the lines allow it.
 * - Lane changes between the exit lane and the mainline only start if they finish
 *   before the line turns continuous at the gantry. A car in the exit lane past the
 *   gantry follows the slip road, past the lay-by, and comes back with it.
 *
 * Pulling over (P, the P switch, the hazard button) hands the car to autopilot, which
 * heads for the exit lane. On the slip road, with room to stop, it commits
 * (`exiting`): it takes over the pedals, pulls into the lay-by and stops (`parked`).
 * Setting off again (Esc, D, the P switch) is `rejoining`, under autopilot, which
 * pulls out, merges back and returns to its lane. The drive mode sets the pace
 * (car.ts), and the car only sets off when it's on.
 *
 * With a destination chosen (routes/trip.ts), autopilot heads for the exit lane before
 * the loop whose exit the route leaves by, and where the slip road is fully apart the
 * car leaves the Corridor onto the route's "there" leg, a real street route from OSM.
 * It stops at the car park; setting off takes the "back" leg, which joins the slip
 * road a couple of loops on, and the car merges back as it does from the lay-by.
 * Without a destination, autopilot never leaves the Corridor.
 */
import { Matrix4, Quaternion, Vector3 } from 'three/webgpu';
import { frameAt, type Frame } from './road/centreline';
import { canCrossSlipLine, GANTRY_S, gantryAhead, HOME_LANE, LANES, LAYBY_S, lanePosition, loopIndex, loopS, LOOP, SLIP_LANES, SPLIT } from './road/layout';
import { EXITS } from './road/exits';
import { frameAt as corridorFrame, matrixAt as corridorMatrix } from './road/centreline';
import { destinationInfo, resetTrip, trip, type Leg } from './routes/trip';
import { car, pace, startCar } from './car';
import type { Gear, Lane, Phase } from './state';
import { tune } from './tunables';
import { noise1 } from './rng';
import { CAR_LENGTH, laneBusy, leadIn } from './traffic/state';

/** The driver's eye relative to the car's centre on the road: right-hand drive. */
export const EYE_RIGHT = 0.37;
/** No more lane changes this close to the lay-by (m). */
const PARK_LANE_LOCK = 40;
/** The car pulls into the lay-by over this many metres before it stops, and out over these after it sets off. */
const BAY_IN = 32;
const BAY_OUT = 28;
/** Room a lane change needs in the target lane, behind and ahead of the car (m). */
const CLEAR_BEHIND = 14;
const CLEAR_AHEAD = 12;
/** Following: the gap kept at a standstill (m) and the time gap (s). */
const GAP_MIN = 6;
const HEADWAY = 1.6;
/** A signalled lane change that can't start (traffic alongside) is given up after this long (s). */
const SIGNAL_GIVE_UP = 6;
/** Coasting: rolling resistance (m/s²) and air drag (per (m/s)²), and B's extra engine braking (m/s²). */
const ROLL = 0.18;
const DRAG = 0.00045;
const ENGINE_BRAKE = 0.75;
/** Autopilot eases its speed rather than using the full accelerator (m/s²). */
const AUTOPILOT_ACCEL = 0.55;
const cruiseDrift = noise1('cruise-drift');

export const drive = {
  s: LOOP + 40,
  /** m/s */
  v: 70 / 3.6,
  /**
   * Lane change: from → to over `duration` seconds; `t` in [0, 1]. `w` is the sideways
   * speed it started with (lanes per whole change), so a change redirected halfway
   * carries on smoothly instead of stopping dead first.
   */
  from: HOME_LANE,
  to: HOME_LANE,
  t: 1,
  duration: 1,
  w: 0,
  /** The indicator, on ahead of a lane change: −1 left, +1 right, 0 off; and since when (s). */
  signal: 0 as -1 | 0 | 1,
  signalSince: 0,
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
  /** Curvature of the car's path just ahead (1/m, + turning right), for the steering wheel. */
  curvature: 0,
};

/**
 * The minimum-jerk path across: from `from` with sideways speed `w` (lanes per whole
 * change) to `to`, arriving with no sideways speed or acceleration. With w = 0 it is
 * the usual smootherstep.
 */
function path(t: number): number {
  const h = drive.to - drive.from;
  const w = drive.w;
  const t3 = t * t * t;
  return drive.from + w * t + (10 * h - 6 * w) * t3 + (-15 * h + 8 * w) * t3 * t + (6 * h - 3 * w) * t3 * t * t;
}

/** The (fractional) lane `dt` seconds from now, following the current lane change. */
export function laneAt(dt = 0): number {
  if (drive.from === drive.to && drive.w === 0) return drive.to;
  return path(Math.max(0, Math.min(1, drive.t + dt / drive.duration)));
}

/** Sideways speed now, in lanes per second. */
function laneSpeed(): number {
  if (drive.t >= 1) return 0;
  const e = 1e-3;
  return (path(Math.min(1, drive.t + e)) - path(Math.max(0, drive.t - e))) / ((Math.min(1, drive.t + e) - Math.max(0, drive.t - e)) * drive.duration);
}

/** The indicator now: −1 left, +1 right, 0 off. On while signalling and while moving across. */
export function signalDir(): number {
  if (drive.signal) return drive.signal;
  return laneChangeState().dir;
}

/** Lane-change progress 0…1 and direction (−1 left, +1 right), for the head-turn. */
export function laneChangeState(): { progress: number; dir: number } {
  if (drive.t >= 1 || Math.abs(drive.to - drive.from) < 0.05) return { progress: 1, dir: 0 };
  return { progress: drive.t, dir: Math.sign(drive.to - drive.from) };
}

export function touch() {
  drive.lastInput = drive.time;
  drive.autopilot = false;
}

/** Why a lane change one lane toward `dir` can't happen at all (not just not yet), or '' if it can. */
function laneBlocked(dir: -1 | 1, lead: number): string {
  if (drive.phase === 'parked') return 'parked';
  if (trip.leg) return 'street';
  const current = laneAt();
  const target = Math.min(LANES, Math.max(1, Math.round(drive.to) + dir));
  if (target === Math.round(drive.to)) return 'edge';
  // On the way into the lay-by the car stays on the slip road, and doesn't move at the last moment.
  if (drive.phase === 'exiting' && (target > SLIP_LANES || drive.parkS - drive.s < PARK_LANE_LOCK + drive.v * lead)) return 'exiting';
  const crosses = current <= SLIP_LANES ? target > SLIP_LANES : target <= SLIP_LANES;
  if (crosses && !canCrossSlipLine(drive.s, drive.v * (tune.drive.laneChangeS + lead))) return 'solid line';
  return '';
}

/** Moves across one lane toward `dir` now, if the lane is clear. */
function startLaneChange(dir: -1 | 1): boolean {
  if (laneBlocked(dir, 0)) return false;
  const target = Math.round(drive.to) + dir;
  // Never into a vehicle alongside, or just behind or ahead.
  if (laneBusy(target, drive.s - CAR_LENGTH / 2 - CLEAR_BEHIND, drive.s + CAR_LENGTH / 2 + CLEAR_AHEAD)) return false;
  const current = laneAt();
  const speed = laneSpeed();
  drive.duration = (tune.drive.laneChangeS * Math.max(0.6, Math.abs(target - current))) / Math.sqrt(pace());
  drive.w = speed * drive.duration;
  drive.from = current;
  drive.to = target;
  drive.t = 0;
  drive.lastLaneChange = drive.time;
  return true;
}

/**
 * Ask for a lane change one lane left (−1) or right (+1): the indicator comes on and
 * the car moves across once it has flashed for `signalLeadS` and the lane is clear.
 * Asking the other way cancels a signal that hasn't started moving. Returns false if
 * no lane change can happen there at all (the edge of the road, a solid line).
 */
export function changeLane(dir: -1 | 1): boolean {
  if (drive.signal === -dir) {
    drive.signal = 0;
    return true;
  }
  // Already moving across that way with the indicator on: the next lane follows straight on.
  const moving = laneChangeState().dir === dir;
  if (drive.signal === dir) return true;
  if (laneBlocked(dir, tune.drive.signalLeadS)) return false;
  // The indicator starts on a lit flash.
  if (!drive.signal && !moving && !car.hazard) car.flasherT = 0;
  drive.signal = dir;
  drive.signalSince = moving ? drive.time - tune.drive.signalLeadS : drive.time;
  return true;
}

/** Pull over and park at the next lay-by, under autopilot. False if already parked or on the way. */
export function pullOver(): boolean {
  if (drive.phase === 'parked' || drive.phase === 'exiting' || trip.leg) return false;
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
  if (car.gear !== 'B') car.gear = 'D';
  if (trip.leg === 'there') {
    startBackLeg();
    return;
  }
  drive.phase = 'rejoining';
  drive.autopilot = true;
  drive.lastInput = -Infinity;
  drive.lastLaneChange = drive.time;
}

/** Speed limits on a leg: 50 km/h in town (the urban default), 70 on the slip roads' decks. */
const STREET_KMH = 50;
const DECK_KMH = 70;
/** Corners on a leg: the sideways acceleration autopilot allows (m/s²), and how hard it brakes for them. */
const LAT_ACCEL = 2;
const CURVE_BRAKE = 2.5;
/** The back leg stays drawn this far past the join (m), for the mirrors. */
const BACK_SHOWN = 300;

const mA = new Matrix4();
const mB = new Matrix4();

/** The loop whose slip road the car would take next: this one while its diverge is ahead, else the next. */
function nextExitLoop(s: number): number {
  return loopS(s) < SPLIT.divergeTo ? loopIndex(s) : loopIndex(s) + 1;
}

function exitOfLoop(k: number): string {
  return EXITS[((k % EXITS.length) + EXITS.length) % EXITS.length].number;
}

/** True while autopilot should be heading for the exit lane to leave for the destination. */
function exitWanted(): boolean {
  const d = destinationInfo();
  if (!d || !trip.mod || trip.leg) return false;
  return exitOfLoop(nextExitLoop(drive.s)) === d.exit;
}

/** The street the car is on, if it's on a leg. */
export function legLine() {
  return trip.leg && trip.mod && trip.destination ? trip.mod.line(trip.destination, trip.leg) : null;
}

/** Works out where the there leg sits, once the loop it leaves from is the next one. */
function placeThere() {
  const d = destinationInfo();
  if (!d || !trip.mod) return;
  const k = nextExitLoop(drive.s);
  if (exitOfLoop(k) !== d.exit) {
    trip.placed.there = false;
    return;
  }
  const at = k * LOOP + SPLIT.divergeTo;
  if (trip.placed.there && trip.attachS === at) return;
  const line = trip.mod.line(d.id, 'there');
  const pos = lanePosition(1, at);
  corridorMatrix(at, pos.x, pos.y, mA);
  line.matrixAt(0, line.carX(0), 0, mB);
  trip.place.there.copy(mA).multiply(mB.invert());
  trip.attachS = at;
  trip.placed.there = true;
  trip.route = d.id;
}

/** From the car park: onto the back leg, placed so it ends on the slip road two loops on. */
function startBackLeg() {
  const d = destinationInfo();
  if (!d || !trip.mod) return;
  const line = trip.mod.line(d.id, 'back');
  const at = (loopIndex(trip.attachS) + 2) * LOOP + SPLIT.mergeFrom;
  const pos = lanePosition(1, at);
  corridorMatrix(at, pos.x, pos.y, mA);
  line.matrixAt(line.length, line.carX(line.length), 0, mB);
  trip.place.back.copy(mA).multiply(mB.invert());
  trip.placed.back = true;
  trip.joinS = at;
  trip.leg = 'back';
  trip.ls = 0;
  drive.s = at;
  drive.phase = 'cruise';
  drive.autopilot = true;
  drive.lastInput = -Infinity;
  drive.from = drive.to = 1;
  drive.t = 1;
  drive.w = 0;
  drive.signal = 0;
  drive.attitudeReady = false;
}

/** Driving a leg: its speed limit, slowing for corners ahead, stopping at the car park; off the end of the back leg, onto the slip road. */
function stepLeg(dt: number, v0: number) {
  const d = tune.drive;
  const line = legLine();
  if (!line) {
    trip.leg = null;
    return;
  }
  if (!drive.autopilot && drive.time - drive.lastInput > d.autopilotResumeS) drive.autopilot = true;
  if (drive.autopilot && car.gear !== 'B') car.gear = 'D';

  const limit = (line.surfaceAt(trip.ls) === 'deck' ? DECK_KMH : STREET_KMH) / 3.6;
  let safe = limit;
  for (let a = 0; a <= 90; a += 5) {
    const k = Math.abs(line.curvature(trip.ls + a));
    const vc = Math.max(3, Math.sqrt(LAT_ACCEL / Math.max(k, 1e-4)));
    safe = Math.min(safe, Math.sqrt(vc * vc + 2 * CURVE_BRAKE * a));
  }
  if (drive.pedal > 0 && car.gear !== 'N') drive.v = Math.min(d.maxKmh / 3.6, drive.v + d.accel * pace() * dt);
  else if (drive.pedal < 0) drive.v = Math.max(0, drive.v - d.brake * pace() * dt);
  else if (drive.autopilot) {
    const rate = (drive.v < safe ? AUTOPILOT_ACCEL * pace() : d.brake * 0.8) * dt;
    drive.v += Math.max(-rate, Math.min(rate, safe - drive.v));
  } else {
    const decel = ROLL + DRAG * drive.v * drive.v + (car.gear === 'B' ? ENGINE_BRAKE : 0);
    drive.v = Math.max(0, drive.v - decel * d.coast * dt);
  }

  if (trip.leg === 'there') {
    // The car park entrance ends the leg: brake to stop there, and creep the last bit.
    const left = line.length - trip.ls;
    drive.v = Math.min(drive.v, Math.max(left > 0.05 ? 0.4 : 0, Math.sqrt(2 * d.parkDecel * Math.max(0, left))));
  }
  trip.ls += drive.v * dt;

  if (trip.leg === 'there' && line.length - trip.ls < 0.05) {
    trip.ls = line.length;
    drive.v = 0;
    drive.phase = 'parked';
    drive.parkS = drive.s;
    drive.signal = 0;
  } else if (trip.leg === 'back' && trip.ls >= line.length) {
    // Onto the slip road, merging back as from the lay-by.
    const over = trip.ls - line.length;
    trip.leg = null;
    trip.ls = 0;
    trip.destination = null;
    trip.placed.there = false;
    trip.showBackUntil = trip.joinS + BACK_SHOWN;
    drive.s = trip.joinS + over;
    drive.from = drive.to = 1;
    drive.t = 1;
    drive.w = 0;
    drive.phase = 'rejoining';
    drive.autopilot = true;
    drive.lastLaneChange = drive.time;
  }

  drive.accel += ((drive.v - v0) / dt - drive.accel) * (1 - Math.exp(-dt / 0.35));
  updatePose(dt);
}

/** The road's frame `ahead` metres in front of the car, in world space, on whichever road it is on. */
export function roadFrame(ahead: number, out: Frame): Frame {
  const line = legLine();
  if (line) {
    line.frameAt(Math.min(line.length, trip.ls + ahead), out);
    const P = trip.place[trip.leg as Leg];
    out.p.applyMatrix4(P);
    out.t.transformDirection(P);
    out.r.transformDirection(P);
    out.u.transformDirection(P);
    return out;
  }
  return corridorFrame(drive.s + ahead, out);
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
  if (trip.leg) {
    stepLeg(dt, v0);
    return;
  }

  const resumable = drive.phase === 'cruise' || drive.phase === 'rejoining';
  if (resumable && !drive.autopilot && drive.time - drive.lastInput > d.autopilotResumeS) drive.autopilot = true;
  // Autopilot drives in D or B; it puts the lever back to D from N.
  if (drive.autopilot && car.gear !== 'B') car.gear = 'D';

  // Speed.
  const min = d.minKmh / 3.6;
  const max = d.maxKmh / 3.6;
  if (drive.phase === 'exiting') {
    // Hold speed until the braking curve to the lay-by bites, then follow it down.
    const cap = Math.sqrt(2 * d.parkDecel * Math.max(0, drive.parkS - drive.s));
    drive.v = Math.min(drive.v, cap);
  } else if (drive.pedal > 0 && car.gear !== 'N') drive.v = Math.min(max, drive.v + d.accel * pace() * dt);
  else if (drive.pedal < 0) drive.v = Math.max(min, drive.v - d.brake * pace() * dt);
  else if (drive.autopilot) {
    // A foot on the pedal, not a speed limiter: the speed wanders a few km/h around the set one.
    const target = (d.autopilotKmh + d.autopilotDriftKmh * cruiseDrift(drive.time / 26)) / 3.6;
    const rate = (drive.v < target ? AUTOPILOT_ACCEL * pace() : d.brake * 0.4) * dt;
    drive.v += Math.max(-rate, Math.min(rate, target - drive.v));
  } else {
    // Off the pedals: rolling resistance and drag slow the car, and B adds engine braking.
    const decel = ROLL + DRAG * drive.v * drive.v + (car.gear === 'B' ? ENGINE_BRAKE : 0);
    drive.v = Math.max(Math.min(min, drive.v), drive.v - decel * d.coast * dt);
  }

  // Keep a safe distance behind the vehicle ahead in the lane (or lanes, mid-change).
  if (drive.phase !== 'exiting') {
    const l = laneAt();
    const lead = leadIn(drive.s + CAR_LENGTH / 2, [Math.floor(l), Math.ceil(l), drive.to]);
    if (lead) {
      const safe = Math.max(0, lead.v + (lead.gap - GAP_MIN - HEADWAY * lead.v) / 2.5);
      if (drive.v > safe) drive.v = Math.max(safe, drive.v - d.brake * 2 * dt);
    }
  }

  // Lane change progress.
  if (drive.t < 1) {
    drive.t = Math.min(1, drive.t + dt / drive.duration);
    if (drive.t >= 1) {
      drive.from = drive.to;
      drive.w = 0;
    }
  }

  // The indicator: once it has flashed long enough, move across as soon as the lane is clear
  // (and the last change is nearly done); give up if it never clears.
  if (drive.signal) {
    const dir = drive.signal;
    const waited = drive.time - drive.signalSince;
    if (laneBlocked(dir, 0)) drive.signal = 0;
    else if (waited >= tune.drive.signalLeadS && drive.t > 0.7 && startLaneChange(dir)) drive.signal = 0;
    else if (waited > SIGNAL_GIVE_UP) drive.signal = 0;
  }

  // Autopilot heads back to its lane (or, pulling over, to the exit lane), one lane at a time, where allowed.
  const leaving = exitWanted();
  const goal = car.pullOver || leaving ? 1 : HOME_LANE;
  const cruising = d.autopilotKmh / 3.6;
  const front = drive.s + CAR_LENGTH / 2;
  const slowAhead = (lane: number, within: number) => {
    const lead = leadIn(front, [lane]);
    return !!lead && lead.gap < within && lead.v < cruising - 1.5;
  };
  if (resumable && drive.autopilot && drive.from === drive.to && !drive.signal && drive.time - drive.lastLaneChange > 1.5) {
    if (!car.pullOver && !leaving && drive.to < LANES && drive.to > SLIP_LANES && slowAhead(drive.to, 45) && drive.time - drive.lastLaneChange > 3) {
      // Overtake on the right.
      changeLane(1);
    } else if (drive.to !== goal) {
      const next = drive.to + (drive.to < goal ? 1 : -1);
      // Back left only once the lane there is clear of the slow vehicle being passed.
      if (car.pullOver || leaving || !slowAhead(next, 60)) changeLane(drive.to < goal ? 1 : -1);
    }
  }
  if (drive.phase === 'rejoining' && drive.from === drive.to && drive.to > SLIP_LANES) drive.phase = 'cruise';

  // Leaving for a destination: the route's exit, in the exit lane, where the slip road is fully apart.
  const leaveFor = trip.destination && trip.mod && !car.pullOver && resumable;
  if (leaveFor) placeThere();
  const sBefore = drive.s;
  drive.s += drive.v * dt;
  if (leaveFor) {
    const crossed = sBefore < trip.attachS && drive.s >= trip.attachS;
    if (crossed && trip.placed.there && drive.from === drive.to && drive.to <= SLIP_LANES && !drive.signal) {
      trip.leg = 'there';
      trip.ls = drive.s - trip.attachS;
      drive.s = trip.attachS;
      drive.phase = 'cruise';
    }
  }

  // Pulling over: on the slip road (past the gantry, in the exit lane) with room to stop before the lay-by, head into it.
  const l = loopS(drive.s);
  if (resumable && car.pullOver && drive.from === drive.to && !drive.signal && drive.to <= SLIP_LANES && l >= GANTRY_S && l < LAYBY_S) {
    if (LAYBY_S - l >= (drive.v * drive.v) / (2 * d.parkDecel)) {
      drive.phase = 'exiting';
      drive.autopilot = false;
      drive.pedal = 0;
      drive.parkS = drive.s - l + LAYBY_S;
    }
  }

  if (drive.phase === 'exiting' && drive.parkS - drive.s < 0.05) {
    drive.s = drive.parkS;
    drive.v = 0;
    drive.phase = 'parked';
    drive.from = drive.to = Math.min(SLIP_LANES, Math.max(1, Math.round(drive.to)));
    drive.t = 1;
    drive.w = 0;
    drive.signal = 0;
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

const smoothstep = (a: number, b: number, x: number) => {
  const t = Math.min(1, Math.max(0, (x - a) / (b - a)));
  return t * t * (3 - 2 * t);
};

/** How far the car has pulled into the lay-by at s (0–1): in over the last metres before it stops, out as it sets off. */
export function bayAt(s: number): number {
  if (drive.phase === 'parked') return 1;
  if (drive.phase === 'exiting') return smoothstep(drive.parkS - BAY_IN, drive.parkS - 2, s);
  if (drive.phase === 'rejoining') return 1 - smoothstep(drive.parkS, drive.parkS + BAY_OUT, s);
  return 0;
}

const c0 = new Vector3();
const c1 = new Vector3();
const c2 = new Vector3();
const cf: Frame = { p: new Vector3(), t: new Vector3(), r: new Vector3(), u: new Vector3() };

/** Where the car's path is `ahead` metres on (its lane change and the lay-by included). */
function pathPoint(s: number, ahead: number, out: Vector3): Vector3 {
  const at = lanePosition(laneAt(ahead / Math.max(drive.v, 0.1)), s + ahead, bayAt(s + ahead));
  frameAt(s + ahead, cf);
  return out.copy(cf.p).addScaledVector(cf.r, at.x).addScaledVector(cf.u, at.y);
}

/**
 * Curvature of the path the car is about to drive (1/m, + to the right), from three
 * points on it a little ahead, as the steering needs it. From positions alone, so a
 * frozen golden frame still has it.
 */
function pathCurvature(s: number): number {
  const a = Math.max(2, drive.v * 0.15);
  pathPoint(s, 0, c0);
  pathPoint(s, a, c1);
  pathPoint(s, 2 * a, c2);
  c2.sub(c1);
  c1.sub(c0);
  const lengths = c1.length() * c2.length();
  const turn = c2.cross(c1).dot(fNow.u); // + when turning right
  return turn / Math.max(1e-6, lengths * a);
}

/** Where the car is and which way it points, from the road, the lane, the lane change and the lay-by. */
function updatePose(dt: number) {
  const s = drive.s;
  const ahead = Math.max(LOOK_MIN, drive.v * LOOK);
  const line = legLine();
  if (line) {
    // On a leg: the car's lane on the street, placed in the world.
    const P = trip.place[trip.leg as Leg];
    const ls = trip.ls;
    line.frameAt(ls, fNow);
    line.pointAt(ls, line.carX(ls), 0, pNow);
    const la = ls + ahead;
    if (la <= line.length) line.pointAt(la, line.carX(la), 0, pNext);
    else pNext.copy(line.pointAt(line.length, line.carX(line.length), 0, pNext)).addScaledVector(line.frameAt(line.length, fNext).t, la - line.length);
    pNow.applyMatrix4(P);
    pNext.applyMatrix4(P);
    fNow.u.transformDirection(P);
  } else {
    const lane = laneAt();
    const now = lanePosition(lane, s, bayAt(s));
    frameAt(s, fNow);
    pNow.copy(fNow.p).addScaledVector(fNow.r, now.x).addScaledVector(fNow.u, now.y);

    // Heading: toward where the car will be a moment from now (lane change, slip road and lay-by included).
    const next = lanePosition(laneAt(ahead / Math.max(drive.v, 0.1)), s + ahead, bayAt(s + ahead));
    frameAt(s + ahead, fNext);
    pNext.copy(fNext.p).addScaledVector(fNext.r, next.x).addScaledVector(fNext.u, next.y);
  }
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

  drive.curvature = line ? line.curvature(trip.ls + Math.max(2, drive.v * 0.15)) : pathCurvature(s);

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
    lane: Math.min(LANES, Math.max(1, Math.round(laneAt()))) as Lane,
    autopilot: drive.autopilot,
    phase: drive.phase,
    gear: (parked ? 'P' : car.gear) as Gear,
    gantryMetres: ahead <= 400 && drive.phase !== 'exiting' && !parked && !trip.leg ? ahead : -1,
    /** The indicator: −1 left, 1 right, 0 none (signalling ahead of a lane change, and during it). */
    signal: signalDir(),
  };
}

/** Cruise autopilot's lane from `s` (absolute metres): the end of the car park intro, or skipping it. */
export function cruise(s: number, kmh = tune.drive.autopilotKmh) {
  drive.s = s;
  drive.v = kmh / 3.6;
  drive.from = drive.to = HOME_LANE;
  drive.t = 1;
  drive.w = 0;
  drive.signal = 0;
  drive.pedal = 0;
  drive.accel = 0;
  drive.phase = 'cruise';
  drive.autopilot = true;
  drive.lastInput = -Infinity;
  drive.lastLaneChange = drive.time;
  drive.attitudeReady = false;
  car.pullOver = false;
  car.pendingRejoin = false;
  resetTrip();
}

export type DrivePreset = { s: number; kmh: number; from: number; to: number; t: number; pulledOver?: boolean };

/** Put the car somewhere exactly, for golden frames. */
export function placeCar(p: DrivePreset) {
  drive.s = p.s;
  drive.v = p.kmh / 3.6;
  drive.from = p.from;
  drive.to = p.to;
  drive.t = p.from === p.to ? 1 : p.t;
  drive.w = 0;
  drive.signal = 0;
  drive.duration = tune.drive.laneChangeS * Math.max(0.6, Math.abs(p.to - p.from));
  const parked = !!p.pulledOver;
  drive.phase = parked ? 'parked' : 'cruise';
  drive.parkS = parked ? p.s : 0;
  drive.attitudeReady = false;
  drive.frozen = true;
  car.pullOver = !!p.pulledOver;
  resetTrip();
  updatePose(0);
}
