/**
 * The exterior shots on the road (shots/state.ts), its own chunk, loaded once the drive is
 * live. It decides when a shot plays, moves the camera outside, shows the car's body (the
 * intro's exterior model, reflecting a night road instead of a car park ceiling) where the
 * cabin is, and lights that body with the road's own lamps and the nearest signs.
 *
 * The car stays where the drive keeps it, at the driver's eye. Each shot's camera is
 * placed in the road's frame (along the road, across it, above it), so a shot can hold
 * its line while the car moves across lanes under it, then turned into eye space.
 */
import { useFrame, useThree } from '@react-three/fiber';
import { use, useEffect, useMemo } from 'react';
import { MathUtils, Matrix4, Quaternion, Vector3, type Object3D } from 'three/webgpu';
import { cameraOverride } from '../camera/DriverCamera';
import { car, flasherOn } from '../car';
import { liveSigns } from '../city/live';
import { goldenFrame, GOLDEN_SHOTS } from '../golden';
import { $intro } from '../intro/state';
import { EYE_IN_CAR, lookRotation } from '../intro/paths';
import { type Exterior, lamps, loadExterior } from '../intro/exterior';
import { LIGHT_COUNT, parkAmbient, parkLights } from '../intro/light';
import { frameAt, type Frame } from '../road/centreline';
import { lamps as roadLamps } from '../road/materials';
import { lampHeads } from '../road/tile';
import { drive, EYE_RIGHT } from '../sim';
import { $view } from '../state';
import { tune } from '../tunables';
import { $shot, endShot, playShot, shot, SHOT_LENGTH, shotsAllowed, type ShotKind } from './state';

const exteriorPromise = loadExterior('road');

/** Strength of the road's lamps and the signs on the car's body (its light model is the intro's). */
const K_LAMP = 26;
const K_SIGN = 3;
/** The city's glow on the body from all round (linear RGB). */
const AMBIENT = new Vector3(0.018, 0.018, 0.026);
/** Wheel radius (m), for their spin. */
const WHEEL_R = 0.3127;

const smooth = (x: number) => {
  const t = Math.min(1, Math.max(0, x));
  return t * t * (3 - 2 * t);
};

/** A point in the road's frame: `along` metres ahead of the car, `across` right of the centreline, `up` above it. */
type RoadPoint = { along: number; across: number; up: number };

/** Where each shot's camera is and what it looks at, `k` from 0 to 1 through the shot; `lat` is the car's own offset across the road. */
const PATHS: Record<ShotKind, { hfov: number; at: (k: number, lat: number, start: number) => { cam: RoadPoint; look: RoadPoint } }> = {
  // Low behind the car, rising and drifting out over the harbour side while the look
  // lifts from the car to the skyline ahead.
  join: {
    hfov: 62,
    at: (k, lat) => {
      const e = smooth(k);
      return {
        cam: { along: MathUtils.lerp(-7, -26, e), across: lat + MathUtils.lerp(0.6, 7, e), up: MathUtils.lerp(1.7, 30, e * e * (2 - e)) },
        look: { along: MathUtils.lerp(2, 320, e), across: lat + MathUtils.lerp(0, 30, e), up: MathUtils.lerp(0.8, 22, e) },
      };
    },
  },
  // Beside the car on the road side, holding its line across the road from where the shot
  // began, so the car eases away into the bay; the camera drifts back along the car.
  pullover: {
    hfov: 50,
    at: (k, lat, start) => ({
      cam: { along: MathUtils.lerp(4.5, -1, smooth(k)), across: start + 7.2, up: MathUtils.lerp(0.8, 1.05, k) },
      look: { along: MathUtils.lerp(0.4, -0.2, k), across: lat, up: 0.65 },
    }),
  },
  // Behind and a little above, following the car out of the bay and back into the lane.
  rejoin: {
    hfov: 56,
    at: (k, lat) => ({
      cam: { along: MathUtils.lerp(-8.5, -7.2, smooth(k)), across: lat + 0.35, up: MathUtils.lerp(1.65, 1.45, k) },
      look: { along: 6, across: lat, up: 0.7 },
    }),
  },
};

export default function Shots() {
  const exterior = use(exteriorPromise);
  const scene = useThree((s) => s.scene);

  const f = useMemo(
    () => ({
      phase: drive.phase,
      pulled: false,
      rejoined: false,
      joinDone: false,
      sinceIntro: -1,
      introPlayed: $intro.get() !== 'off',
      /** The intro's last step: it ended on its own from 'join'; from any other, Skip intro ended it. */
      introStep: $intro.get(),
      /** The car's offset across the road when the shot began, and now (smoothed for the chase). */
      startLat: 0,
      lat: 0,
      spin: 0,
      parkedFor: 0,
      hidden: [] as Object3D[],
      kind: '' as ShotKind | '',
    }),
    [],
  );
  const sc = useMemo(
    () => ({
      frame: { p: new Vector3(), t: new Vector3(), r: new Vector3(), u: new Vector3() } as Frame,
      carWorld: new Matrix4(),
      m: new Matrix4(),
      v: new Vector3(),
      cam: new Vector3(),
      look: new Vector3(),
      q: new Quaternion(),
      q2: new Quaternion(),
      lights: [] as { p: Vector3; c: Vector3; aim: Vector3; beam: number; score: number }[],
    }),
    [],
  );

  // Into the scene, hidden until a shot; out of it on unmount.
  useEffect(() => {
    exterior.root.visible = false;
    scene.add(exterior.root);
    shot.ready = true;
    // A golden frame inside a shot: start it, held (time is frozen) at its moment.
    const g = GOLDEN_SHOTS[goldenFrame() ?? ''];
    if (g && playShot(g[0])) shot.t = g[1];
    // A dev hook for checking shots by hand and in tests: `?shot=pullover` and so on.
    if (import.meta.env.DEV || new URLSearchParams(location.search).has('tune')) {
      (window as unknown as { __shot?: (k: ShotKind) => boolean }).__shot = (k) => playShot(k);
    }
    return () => {
      shot.ready = false;
      endShot();
      scene.remove(exterior.root);
      exterior.dispose();
    };
  }, [exterior, scene]);

  /** The car's offset across the road (m right of the centreline). */
  const carLateral = () => {
    frameAt(drive.s, sc.frame);
    sc.v.setFromMatrixPosition(sc.carWorld).sub(sc.frame.p);
    return sc.v.dot(sc.frame.r);
  };

  /** A road-frame point, relative to the car's distance along the road, in world space. */
  const roadPoint = (p: RoadPoint, out: Vector3) => {
    frameAt(drive.s + p.along, sc.frame);
    return out.copy(sc.frame.p).addScaledVector(sc.frame.r, p.across).addScaledVector(sc.frame.u, p.up);
  };

  useFrame((_, rawDt) => {
    const dt = drive.frozen ? 0 : Math.min(rawDt, 0.1);
    // The car's pose in the world: the eye's, less the eye's place in the car.
    sc.carWorld.copy(drive.worldToEye).invert().multiply(sc.m.makeTranslation(-EYE_RIGHT, -tune.camera.eyeHeight, 0));

    // --- When ------------------------------------------------------------------------
    const kind = $shot.get();
    const golden = goldenFrame();
    if (!golden && $view.get() === 'drive') {
      const phase = drive.phase;
      const step = $intro.get();
      if (step !== 'off') {
        f.sinceIntro = 0;
        f.introStep = step;
      } else if (f.sinceIntro >= 0) f.sinceIntro += dt;
      // Skipping the intro skips the joining shot too.
      if (f.introPlayed && step === 'off' && f.introStep !== 'join') f.joinDone = true;
      // Joining: once a visit, a beat after the intro hands over, or a few seconds in.
      if (!f.joinDone && $intro.get() === 'off' && car.power === 'on' && phase === 'cruise') {
        const due = f.introPlayed ? f.sinceIntro > 1.2 : drive.time > 3;
        if (due) {
          f.joinDone = true;
          playShot('join');
        }
      }
      // Pulling over: as the car eases into the bay, about three seconds before it stops.
      if (phase === 'exiting' && !f.pulled) {
        const d = drive.parkS - drive.s;
        if (d < 26 && d > 1 && (2 * d) / Math.max(drive.v, 0.1) <= 3.2) {
          f.pulled = true;
          playShot('pullover');
        }
      } else if (phase !== 'exiting' && phase !== 'parked') f.pulled = false;
      // Back to the road: as the car pulls out of the bay.
      if (phase === 'rejoining' && !f.rejoined && drive.v > 1.5) {
        f.rejoined = true;
        playShot('rejoin');
      } else if (phase === 'parked') f.rejoined = false;
      f.phase = phase;
    }

    // --- Ending -------------------------------------------------------------------------
    if (kind) {
      shot.t += dt;
      f.parkedFor = drive.phase === 'parked' ? f.parkedFor + dt : 0;
      const over = shot.t >= SHOT_LENGTH[kind] || (kind === 'pullover' && f.parkedFor > 0.5 && shot.t > 2.2);
      if ((over && !golden) || !shotsAllowed()) endShot();
    }
    const now = $shot.get();

    // --- Outside or in -----------------------------------------------------------------
    if (now !== f.kind) {
      if (now && !f.kind) {
        // Out: the cabin and the windscreen go, the body comes.
        f.hidden = ['cabin', 'windscreen'].map((n) => scene.getObjectByName(n)).filter((o): o is Object3D => !!o && o.visible);
        for (const o of f.hidden) o.visible = false;
        f.startLat = f.lat = carLateral();
      } else if (!now) {
        for (const o of f.hidden) o.visible = true;
        f.hidden = [];
        cameraOverride.active = false;
        lamps.flash.value = 0;
      }
      exterior.root.visible = !!now;
      f.kind = now;
    }
    if (!now) return;

    // --- The car's body, in eye space --------------------------------------------------
    exterior.root.position.set(-EYE_IN_CAR.x, -tune.camera.eyeHeight, -EYE_IN_CAR.z);
    f.spin -= (drive.v * dt) / WHEEL_R;
    for (const w of exterior.wheels.spin) w.rotation.x = f.spin;
    lamps.drl.value = 1;
    lamps.head.value = 1;
    lamps.tail.value = drive.pedal < 0 || drive.phase === 'exiting' ? 1.6 : 1;
    lamps.flash.value = car.hazard && flasherOn() ? 1 : 0;

    // --- The camera -----------------------------------------------------------------------
    const lat = carLateral();
    f.lat += (lat - f.lat) * (1 - Math.exp(-dt / 0.45));
    const path = PATHS[now].at(Math.min(1, shot.t / SHOT_LENGTH[now]), now === 'rejoin' ? f.lat : lat, f.startLat);
    roadPoint(path.cam, sc.cam);
    roadPoint(path.look, sc.look);
    lookRotation(sc.cam, sc.look, sc.q);
    sc.q.premultiply(sc.q2.setFromRotationMatrix(sc.m.extractRotation(drive.worldToEye)));
    cameraOverride.active = true;
    cameraOverride.position.copy(sc.cam).applyMatrix4(drive.worldToEye);
    cameraOverride.quaternion.copy(sc.q);
    cameraOverride.hfov = PATHS[now].hfov;
    cameraOverride.lensShiftY = 0;

    // --- Light on the body: the nearest lamps and signs -----------------------------------
    sc.lights.length = 0;
    const down = sc.v.set(0, -1, 0).transformDirection(drive.worldToEye).clone();
    for (const head of lampHeads(drive.s - 30, drive.s + 50)) {
      const p = head.p.clone().applyMatrix4(drive.worldToEye);
      const c = (head.sodium ? roadLamps.sodium.value : roadLamps.led.value).clone();
      const k = K_LAMP * tune.light.lampStrength;
      sc.lights.push({ p, c: new Vector3(c.r * k, c.g * k, c.b * k), aim: down, beam: 2, score: 1 / Math.max(1, p.lengthSq()) });
    }
    for (const s of liveSigns()) {
      const p = s.p.clone().applyMatrix4(drive.worldToEye);
      const d2 = p.lengthSq();
      if (d2 > 60 * 60) continue;
      const k = s.power * K_SIGN * tune.city.signs;
      sc.lights.push({ p, c: new Vector3(s.color.r * k, s.color.g * k, s.color.b * k), aim: down, beam: 0, score: (s.power * 0.5) / d2 });
    }
    sc.lights.sort((a, b) => b.score - a.score);
    for (let i = 0; i < LIGHT_COUNT; i++) {
      const l = sc.lights[i];
      if (l) {
        parkLights.position[i]!.value.copy(l.p);
        parkLights.color[i]!.value.copy(l.c);
        parkLights.aim[i]!.value.set(l.aim.x, l.aim.y, l.aim.z, l.beam);
      } else parkLights.color[i]!.value.set(0, 0, 0);
    }
    parkAmbient.value.copy(AMBIENT);
  }, -150);

  return null;
}
