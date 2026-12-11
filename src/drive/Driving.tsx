/**
 * Runs the drive each frame: keyboard input, the simulation step, the readout for the
 * cluster and HUD, and the eye's road feel: micro-vibration, expansion-joint thumps,
 * the suspension's slow heave, a small head-turn into lane changes, and the driver's
 * head as a damped spring that lags the car's acceleration (forward and a nod under
 * braking, sideways against a curve or a lane change, the body rolling with it) and
 * drifts a little on its own. None of it under Reduce motion or in golden frames.
 *
 * P or Space pulls over at the next lay-by; Esc sets off from there (or, driving,
 * hands the car back to autopilot).
 */
import { useFrame } from '@react-three/fiber';
import { useEffect } from 'react';
import { MathUtils, Quaternion, Vector3 } from 'three/webgpu';
import { cameraMotion } from './camera/DriverCamera';
import { $intro, introActive, introOwnsDrive } from './intro/state';
import { JOINTS, placements } from './road/dressing';
import { noise1 } from './rng';
import { car, notify, START_UP } from './car';
import { announceDestination, cycleDestination } from './routes/trip';
import { changeLane, cruise, drive, laneChangeState, pullOver, readout, rejoin, step, touch } from './sim';
import { $drive, $reduceMotion, $view } from './state';
import { tune } from './tunables';

const LEFT = new Set(['a', 'A', 'ArrowLeft']);
const RIGHT = new Set(['d', 'D', 'ArrowRight']);
const GAS = new Set(['w', 'W', 'ArrowUp']);
const BRAKE = new Set(['s', 'S', 'ArrowDown']);
const PARK = new Set(['p', 'P', ' ']);
const DESTINATION = new Set(['n', 'N']);

function ignored(e: KeyboardEvent): boolean {
  if (e.metaKey || e.ctrlKey || e.altKey) return true;
  if ($view.get() !== 'drive' || introOwnsDrive()) return true;
  // Links and buttons (the visor card, the view toggle) don't use these keys, so the
  // car still answers while one has focus; text fields keep them.
  const t = e.target as HTMLElement | null;
  if (t && (t.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(t.tagName))) return true;
  return !!document.querySelector('dialog[open]');
}

function useKeyboard() {
  useEffect(() => {
    const held = new Set<string>();
    const pedal = () => {
      drive.pedal = (held.has('gas') ? 1 : 0) - (held.has('brake') ? 1 : 0);
    };
    const down = (e: KeyboardEvent) => {
      if (ignored(e) || drive.frozen) return;
      if (LEFT.has(e.key) || RIGHT.has(e.key)) {
        e.preventDefault();
        touch();
        if (!e.repeat) changeLane(LEFT.has(e.key) ? -1 : 1);
      } else if (GAS.has(e.key) || BRAKE.has(e.key)) {
        e.preventDefault();
        touch();
        held.add(GAS.has(e.key) ? 'gas' : 'brake');
        pedal();
      } else if (PARK.has(e.key)) {
        // Space on a focused link or button belongs to it.
        if (e.key === ' ' && (e.target as HTMLElement | null)?.closest?.('a, button, summary')) return;
        e.preventDefault();
        if (!e.repeat) pullOver();
      } else if (DESTINATION.has(e.key)) {
        if (e.repeat) return;
        e.preventDefault();
        if (cycleDestination() === false) notify('ON THE WAY · CHANGE BACK ON THE CORRIDOR', 2.5);
        else announceDestination(notify);
      } else if (e.key === 'Escape') {
        if (drive.phase === 'cruise' || drive.phase === 'rejoining') {
          drive.autopilot = true;
          car.pullOver = false;
        } else if (drive.phase === 'parked') rejoin();
      }
    };
    const up = (e: KeyboardEvent) => {
      if (GAS.has(e.key)) held.delete('gas');
      else if (BRAKE.has(e.key)) held.delete('brake');
      else return;
      pedal();
    };
    const blur = () => {
      held.clear();
      pedal();
    };
    addEventListener('keydown', down);
    addEventListener('keyup', up);
    addEventListener('blur', blur);
    return () => {
      removeEventListener('keydown', down);
      removeEventListener('keyup', up);
      removeEventListener('blur', blur);
    };
  }, []);
}

const vibration = noise1('vibration');
const vibrationRoll = noise1('vibration-roll');
const heave = noise1('heave');
const heavePitch = noise1('heave-pitch');
const driftYaw = noise1('head-yaw');
const driftPitch = noise1('head-pitch');

/**
 * The head on the neck: per axis a damped spring (about 1.3 Hz, under-damped) pulled
 * toward where the car's acceleration pushes it. Gains per m/s²: metres for x and z,
 * degrees for pitch and roll.
 */
const HEAD = { hz: 1.3, damping: 0.5, x: 0.006, z: 0.008, pitch: 0.28, roll: 0.4 };
const head = {
  x: 0, vx: 0, z: 0, vz: 0, pitch: 0, vpitch: 0, roll: 0, vroll: 0,
  /** The car's heading last frame, for the sideways acceleration. */
  heading: new Vector3(), ready: false, aLat: 0,
};
const headingNow = new Vector3();
const FORWARD = new Vector3(0, 0, -1);
const attitude = new Quaternion();

function spring(pos: number, vel: number, target: number, dt: number): [number, number] {
  const w = 2 * Math.PI * HEAD.hz;
  const acc = w * w * (target - pos) - 2 * HEAD.damping * w * vel;
  vel += acc * dt;
  return [pos + vel * dt, vel];
}

/** Sideways acceleration of the car (m/s², + to the right), from how fast its heading turns. */
function lateralAccel(dt: number): number {
  headingNow.copy(FORWARD).applyQuaternion(attitude.copy(drive.attitude));
  if (!head.ready || dt <= 0) {
    head.heading.copy(headingNow);
    head.ready = true;
    return 0;
  }
  // Positive when turning right (clockwise seen from above), where the centripetal acceleration points right.
  const turn = head.heading.x * headingNow.z - head.heading.z * headingNow.x;
  head.heading.copy(headingNow);
  const a = (turn / dt) * drive.v;
  head.aLat += (a - head.aLat) * (1 - Math.exp(-dt / 0.12));
  return head.aLat;
}

function resetHead() {
  Object.assign(head, { x: 0, vx: 0, z: 0, vz: 0, pitch: 0, vpitch: 0, roll: 0, vroll: 0, ready: false, aLat: 0 });
}
/** Front and rear wheels relative to the eye along the road (m). */
const FRONT_AXLE = 1.1;
const REAR_AXLE = -1.5;

/** Vertical offset from expansion joints the wheels have crossed recently. */
function jointThump(s: number, amplitude: number): number {
  let y = 0;
  for (const { s: j } of placements(JOINTS, s - 4, s + 2)) {
    for (const [axle, gain] of [
      [FRONT_AXLE, 1],
      [REAR_AXLE, 0.7],
    ] as const) {
      const behind = s + axle - j; // metres since this axle crossed the joint
      if (behind < 0 || behind > 3) continue;
      const t = behind / Math.max(drive.v, 1); // seconds since
      y -= amplitude * gain * Math.exp(-t / 0.045) * Math.cos(t * 2 * Math.PI * 9);
    }
  }
  return y;
}

// The car park intro: the car waits in its bay, parked and switched off.
if (introActive()) {
  drive.phase = 'parked';
  drive.parkS = drive.s;
  drive.v = 0;
}

/**
 * The intro ended early (Skip intro, Simple view): put the car on the road, cruising.
 * Played through, it has already joined the Corridor.
 */
function useIntroEnd() {
  useEffect(() => {
    let last = $intro.get();
    return $intro.listen((now) => {
      const was = last;
      last = now;
      if (now !== 'off' || was === 'off' || was === 'join') return;
      cruise(drive.s);
    });
  }, []);
}

let published = '';

export function Driving() {
  useKeyboard();
  useIntroEnd();

  useFrame((_, dt) => {
    // The car park intro moves the car (and the eye) itself until it reaches the Corridor.
    const owned = introOwnsDrive();
    if (!owned) step(dt);
    car.flasherT = drive.frozen ? 0 : car.flasherT + Math.min(dt, 0.1);
    // The start-up sequence runs on its own clock (held in golden frames); once it's done the car is ready.
    if (car.power === 'starting' && !drive.frozen) {
      car.startT += Math.min(dt, 0.1);
      if (car.startT >= START_UP.done) {
        car.power = 'on';
        if (car.pendingRejoin && !owned) rejoin();
      }
    }

    const m = tune.motion;
    if (drive.frozen || $reduceMotion.get()) {
      Object.assign(cameraMotion, { x: 0, y: 0, z: 0, pitch: 0, yaw: 0, roll: 0 });
      resetHead();
    } else if (!owned) {
      const speed = Math.min(1, drive.v / (80 / 3.6));
      const tt = drive.time;
      const h = Math.min(dt, 1 / 30);
      // The head lags the car: forward and down under braking, outward in a curve.
      const aLat = Math.max(-4, Math.min(4, lateralAccel(h)));
      const aLong = Math.max(-5, Math.min(4, drive.accel));
      const g = m.head;
      [head.x, head.vx] = spring(head.x, head.vx, -HEAD.x * g * aLat, h);
      [head.z, head.vz] = spring(head.z, head.vz, HEAD.z * g * aLong, h);
      [head.pitch, head.vpitch] = spring(head.pitch, head.vpitch, MathUtils.degToRad(HEAD.pitch * g * aLong), h);
      [head.roll, head.vroll] = spring(head.roll, head.vroll, MathUtils.degToRad(HEAD.roll * g * aLat), h);
      // The suspension's slow heave over the deck, and a little drift of the head on its own.
      const heaveY = (m.heaveMm / 1000) * speed * heave(tt * 1.4);
      const breathe = 0.0008 * g * Math.sin(tt * 2 * Math.PI * 0.22);
      cameraMotion.x = head.x;
      cameraMotion.y = (m.vibrationMm / 1000) * speed * vibration(tt * 23) + jointThump(drive.s, m.thumpMm / 1000) + heaveY + breathe;
      cameraMotion.z = head.z;
      cameraMotion.pitch = head.pitch + MathUtils.degToRad(0.12 * speed * heavePitch(tt * 1.1) + 0.15 * g * driftPitch(tt * 0.06));
      cameraMotion.roll = (m.vibrationMm / 1000) * 0.5 * speed * vibrationRoll(tt * 17) + head.roll;
      const lc = laneChangeState();
      cameraMotion.yaw =
        -lc.dir * MathUtils.degToRad(m.laneLookDeg) * Math.sin(Math.PI * lc.progress) + MathUtils.degToRad(0.3 * g * driftYaw(tt * 0.05));
    }

    const r = readout();
    const key = `${r.speedKmh.toFixed(1)}|${r.lane}|${r.autopilot}|${r.phase}|${r.gantryMetres < 0 ? -1 : Math.round(r.gantryMetres)}|${r.signal}|${car.mode}|${r.gear}`;
    if (key !== published) {
      published = key;
      $drive.set({ ...$drive.get(), ...r, mode: car.mode });
    }
  }, -200);

  return null;
}
