/**
 * The car park intro (brief: First visit: the car park intro), its own chunk. It shows
 * the car park (carpark.ts) and the car's body (exterior.ts), takes the camera and the
 * car through the steps in state.ts, and hands back to the drive on the Corridor.
 *
 * The car stays where the drive keeps it, at the driver's eye; the car park moves round
 * it (its matrix is the car's pose, inverted), like the road does. On foot the camera
 * is the override in DriverCamera; in the seat it's the driver's eye as usual.
 *
 * Input: click or tap (or Enter) to walk; drag the rear-view mirror (or arrow keys,
 * Enter); the sound choice is on the page (Intro.astro); START is the POWER button (or
 * Enter); D is the shift lever (or the D key); any key, click or tap skips the shot.
 */
import { useFrame, useThree } from '@react-three/fiber';
import { use, useEffect, useMemo } from 'react';
import {
  AdditiveBlending,
  Box3,
  CanvasTexture,
  Color,
  Euler,
  Group,
  MathUtils,
  Matrix4,
  Mesh,
  MeshBasicNodeMaterial,
  type Object3D,
  PerspectiveCamera,
  PlaneGeometry,
  Quaternion,
  Raycaster,
  SRGBColorSpace,
  Vector2,
  Vector3,
  type WebGPURenderer,
} from 'three/webgpu';
import { texture, uv } from 'three/tsl';
import { ambience } from '../audio/unlock';
import { cameraMotion, cameraOverride } from '../camera/DriverCamera';
import { paperGlint } from '../cabin/materials';
import { car, startCar } from '../car';
import { goldenFrame } from '../golden';
import { cabinGlow, spill, SPILL_COUNT, throughGlassCpu } from '../look/cabinSpill';
import { noise1 } from '../rng';
import { cruise, drive } from '../sim';
import { $cabinReady, $cockpitReady, $renderInfo, $sound, type Tier } from '../state';
import { tune } from '../tunables';
import { reflectionSize, reflectionTarget, REFLECT } from '../look/wet';
import { buildCarPark, type CarPark, GROUND_Y, type ParkLight } from './carpark';
import { DOOR_OPEN, type Exterior, lamps, loadExterior } from './exterior';
import { LIGHT_COUNT, parkAmbient, parkLights } from './light';
import {
  BARRIER_STOP,
  carMatrix,
  drivePath,
  EYE_IN_CAR,
  lookAlong,
  lookRotation,
  NOSE_OUT,
  type Pose,
  SHOT,
  SIT_LOOK,
  sitCurve,
  WALK_LOOK,
  walkCurve,
  WHEELBASE,
} from './paths';
import { $intro, $introCaption, $introReady, $introSoundChoice, finishIntro, introHooks, introLook, introMirror, type IntroStep } from './state';

// ---------------------------------------------------------------------------
// Loading: the car's body and the car park, once.

type Built = { park: CarPark; exterior: Exterior; car: Group; halo: Mesh };
let built: Promise<Built> | undefined;

function haloTexture(): CanvasTexture {
  const S = 128;
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = S;
  const ctx = canvas.getContext('2d')!;
  const g = ctx.createRadialGradient(S / 2, S / 2, 0, S / 2, S / 2, S / 2);
  g.addColorStop(0, 'rgba(120,190,255,1)');
  g.addColorStop(0.35, 'rgba(58,160,255,0.55)');
  g.addColorStop(1, 'rgba(58,160,255,0)');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, S, S);
  const t = new CanvasTexture(canvas);
  t.colorSpace = SRGBColorSpace;
  return t;
}

function build(): Promise<Built> {
  built ??= loadExterior().then((exterior) => {
    const park = buildCarPark();
    // The car's body sits where the car is: its origin is the eye's position in it, negated.
    const car = new Group();
    car.name = 'intro-car';
    car.position.copy(EYE_IN_CAR).negate();
    car.add(exterior.root);
    // The POWER button's glow, while it's the thing to press.
    const tex = haloTexture();
    const m = new MeshBasicNodeMaterial({ transparent: true, depthWrite: false, depthTest: false, blending: AdditiveBlending });
    m.colorNode = texture(tex, uv()).rgb.mul(texture(tex, uv()).a);
    const halo = new Mesh(new PlaneGeometry(0.07, 0.07), m);
    halo.renderOrder = 20;
    halo.visible = false;
    return { park, exterior, car, halo };
  });
  return built;
}

// ---------------------------------------------------------------------------
// Helpers.

const smooth = (t: number) => {
  const k = Math.min(1, Math.max(0, t));
  return k * k * (3 - 2 * k);
};
const clamp01 = (t: number) => Math.min(1, Math.max(0, t));
const lum = (c: Color) => c.r * 0.3 + c.g * 0.59 + c.b * 0.11;

/** The cabin model's parts that belong to the driver's door (hidden while the outside door is open). */
const DOOR_PARTS = [
  'door-inner',
  'door-mirror',
  'door-handle',
  'door-lock',
  'window-lock',
  'window-front-left',
  'window-front-right',
  'window-rear-left',
  'window-rear-right',
  'memory-set',
  'memory-1',
  'memory-2',
  'memory-3',
];

/** Where the cabin's spill is judged from (as Spill.tsx): the dash top, the wheel rim, the door. */
const SAMPLES = [new Vector3(-0.25, -0.03, -0.95), new Vector3(0, -0.08, -0.55), new Vector3(0.45, -0.2, -0.3)];
/** The headlamps in car space, aimed a little down the road. */
const HEADLAMPS = [new Vector3(-0.62, 0.66, -2.02), new Vector3(0.62, 0.66, -2.02)];
const HEAD_AIM = new Vector3(0, -0.12, -1).normalize();
const HEAD_COLOR = new Color('#fff4e2').multiplyScalar(26);
/** Reflection resolution per tier, as a fraction of the render size. */
const RESOLUTION: Record<Tier, number> = { ultra: 0.5, high: 0.5, medium: 0.25 };
const FLIP_X = new Matrix4().makeScale(-1, 1, 1);
/** The mirror starts this far out of line (radians), and snaps straight within SNAP. */
const MIRROR_OFF = { yaw: MathUtils.degToRad(7), pitch: MathUtils.degToRad(-3.5) };
const SNAP = MathUtils.degToRad(1.4);
/** Seconds stopped at the exit barrier (the arm starts up a fifth of a second in). */
const BARRIER_WAIT = 0.95;

const flickerBuzz = noise1('intro-buzz');
const flickerDie = noise1('intro-dying');
const flickerDie2 = noise1('intro-dying-2');

function flicker(l: ParkLight, t: number, frozen: boolean): number {
  if (frozen) return 1;
  if (l.flicker === 'buzz') return 0.9 + 0.1 * flickerBuzz(t * 37);
  if (l.flicker === 'dying') {
    // Mostly struggling: long dim stretches, stuttering bursts, the odd full second of light.
    const slow = flickerDie(t * 0.9);
    if (slow > 0.35) return 0.75 + 0.25 * flickerDie2(t * 60);
    return flickerDie2(t * 23) > 0.55 ? 0.65 : 0.04;
  }
  return 1;
}

function mirrorMatrix(n: Vector3, p: Vector3, out: Matrix4): Matrix4 {
  const d = -n.dot(p);
  const { x, y, z } = n;
  // prettier-ignore
  return out.set(
    1 - 2 * x * x, -2 * x * y, -2 * x * z, -2 * x * d,
    -2 * y * x, 1 - 2 * y * y, -2 * y * z, -2 * y * d,
    -2 * z * x, -2 * z * y, 1 - 2 * z * z, -2 * z * d,
    0, 0, 0, 1,
  );
}

const CAPTIONS: Partial<Record<IntroStep, string>> = {
  walk: 'Click or tap to walk to the car (or press Enter).',
  mirror: 'The rear-view mirror is out of line. Drag it straight (or use the arrow keys).',
  start: 'Press START: the POWER button, just left of the instruments (or press Enter).',
  gear: 'Shift into D to drive out: click the shift lever (or press D).',
};

// ---------------------------------------------------------------------------

export default function Intro() {
  const { park, exterior, car: carGroup, halo } = use(build());
  const gl = useThree((s) => s.gl) as unknown as WebGPURenderer;
  const scene = useThree((s) => s.scene);
  const get = useThree((s) => s.get);
  const golden = goldenFrame() === '1';

  // Everything the intro keeps between frames, fresh for each mount.
  const f = useMemo(
    () => ({
      step: $intro.get(),
      t: 0,
      clock: 0,
      walking: false,
      walkU: 0,
      unlockT: -1,
      door: 0,
      mirror: { yaw: MIRROR_OFF.yaw, pitch: MIRROR_OFF.pitch, set: false, settle: 0 },
      answered: false,
      s: 0,
      v: 0,
      a: 0,
      waited: 0,
      boom: 0,
      clunked: false,
      spin: 0,
      dome: 0,
      thunked: false,
      shown: 0,
      pose: { p: new Vector3(), heading: 0, pitch: 0 } as Pose,
      carWorld: new Matrix4(),
      worldToEye: new Matrix4(),
      look: new Vector3(),
      shotLook: new Vector3(),
      shotLookReady: false,
      joined: false,
      /** For the reflection pass, later in the frame. */
      eye: new Vector3(),
    }),
    [],
  );

  // The cabin model's door parts, mirror and POWER button: found once the model is in (it may still be loading).
  const parts = useMemo(
    () => ({
      found: false,
      door: [] as Object3D[],
      /** The cabin (model, cluster, visor card): drawn only while the eye is in the car. */
      cabin: null as Object3D | null,
      mirror: null as Object3D | null,
      mirrorBase: null as null | { position: Vector3; quaternion: Quaternion; pivot: Vector3 },
    }),
    [],
  );
  const findParts = () => {
    const model = scene.getObjectByName('cabin-model');
    if (!model || !$cabinReady.get()) return;
    parts.found = true;
    parts.door = DOOR_PARTS.map((n) => model.getObjectByName(n)).filter((o): o is Object3D => !!o);
    parts.mirror = model.getObjectByName('rear-mirror') ?? null;
    parts.cabin = scene.getObjectByName('cabin') ?? null;
    const box = new Box3();
    if (parts.mirror) {
      parts.mirror.updateWorldMatrix(true, true);
      parts.mirrorBase = {
        position: parts.mirror.position.clone(),
        quaternion: parts.mirror.quaternion.clone(),
        pivot: box.setFromObject(parts.mirror).getCenter(new Vector3()),
      };
    }
    const power = model.getObjectByName('power-button');
    if (power) {
      box.setFromObject(power).getCenter(halo.position);
      halo.position.z += 0.012;
    }
  };

  // Mount: into the scene; out of it, and everything put back, on unmount.
  useEffect(() => {
    scene.add(park.group, carGroup, halo);
    const mirrorCamera = new PerspectiveCamera();
    mirrorCamera.matrixAutoUpdate = false;
    mirrorCamera.matrixWorldAutoUpdate = false;
    mirrorCamera.layers.set(REFLECT);
    (mirrorCamera as unknown as { _reversedDepth: boolean })._reversedDepth = true;
    (f as unknown as { mirrorCamera: PerspectiveCamera }).mirrorCamera = mirrorCamera;
    return () => {
      scene.remove(park.group, carGroup, halo);
      for (const o of parts.door) o.visible = true;
      if (parts.cabin) parts.cabin.visible = true;
      if (parts.mirror && parts.mirrorBase) {
        parts.mirror.position.copy(parts.mirrorBase.position);
        parts.mirror.quaternion.copy(parts.mirrorBase.quaternion);
      }
      introMirror.yaw = introMirror.pitch = 0;
      cameraOverride.active = false;
      Object.assign(cameraMotion, { x: 0, y: 0, z: 0, pitch: 0, yaw: 0, roll: 0 });
      Object.assign(introLook, { exposure: 1, ambient: 1, fill: 1 });
      ambience.buzz = 0;
      ambience.rain = 1;
      introHooks.shift = null;
      introHooks.answered = null;
      paperGlint.value = 9;
      for (const l of Object.values(lamps)) l.value = 0;
      $introCaption.set('');
      $introSoundChoice.set(false);
    };
  }, [scene, park, carGroup, halo, parts, f]);

  // Input.
  useEffect(() => {
    const canvas = gl.domElement as HTMLCanvasElement;
    const ray = new Raycaster();
    const ndc = new Vector2();
    let drag: { id: number; x: number; y: number } | null = null;

    const go = (step: IntroStep) => {
      f.step = step;
      f.t = 0;
      $intro.set(step);
      $introCaption.set(CAPTIONS[step] ?? '');
    };
    (f as unknown as { go: typeof go }).go = go;

    const walk = () => {
      if (f.step !== 'walk' || f.walking || golden) return false;
      f.walking = true;
      $introCaption.set('');
      return true;
    };
    const setMirror = () => {
      if (f.mirror.set) return;
      f.mirror.set = true;
      $introCaption.set('Sound on, or stay silent?');
      $introSoundChoice.set(true);
    };
    const driveOut = () => {
      if (f.step !== 'gear') return false;
      go('out');
      return true;
    };
    const skipShot = () => {
      if (f.step === 'shot') go('join');
    };
    introHooks.shift = () => {
      if (driveOut()) return true;
      // The lever does nothing else until the car is out on the road.
      return true;
    };
    introHooks.answered = () => {
      f.answered = true;
      if (f.step === 'mirror') go('start');
    };

    const hitsMirror = (e: PointerEvent) => {
      if (!parts.mirror) return false;
      const r = canvas.getBoundingClientRect();
      ndc.set(((e.clientX - r.left) / r.width) * 2 - 1, -((e.clientY - r.top) / r.height) * 2 + 1);
      ray.setFromCamera(ndc, get().camera);
      return ray.intersectObject(parts.mirror, true).length > 0;
    };
    const down = (e: PointerEvent) => {
      if (e.button !== 0) return;
      if (f.step === 'walk') {
        if (walk()) e.stopImmediatePropagation();
      } else if (f.step === 'shot') {
        skipShot();
        e.stopImmediatePropagation();
      } else if (f.step === 'mirror' && !f.mirror.set && hitsMirror(e)) {
        drag = { id: e.pointerId, x: e.clientX, y: e.clientY };
        canvas.setPointerCapture(e.pointerId);
        e.stopImmediatePropagation();
      }
    };
    const move = (e: PointerEvent) => {
      if (f.step === 'mirror' && !f.mirror.set && !drag) canvas.style.cursor = hitsMirror(e) ? 'grab' : '';
      if (!drag || e.pointerId !== drag.id) return;
      const k = MathUtils.degToRad(0.06);
      f.mirror.yaw -= (e.clientX - drag.x) * k;
      f.mirror.pitch -= (e.clientY - drag.y) * k;
      drag.x = e.clientX;
      drag.y = e.clientY;
      canvas.style.cursor = 'grabbing';
    };
    const up = (e: PointerEvent) => {
      if (!drag || e.pointerId !== drag.id) return;
      drag = null;
      canvas.style.cursor = '';
      if (canvas.hasPointerCapture(e.pointerId)) canvas.releasePointerCapture(e.pointerId);
      if (Math.abs(f.mirror.yaw) < SNAP && Math.abs(f.mirror.pitch) < SNAP) setMirror();
    };
    const onControl = (t: EventTarget | null) => !!(t as HTMLElement | null)?.closest?.('a, button, input, textarea, select, summary, [contenteditable]');
    const key = (e: KeyboardEvent) => {
      if (e.metaKey || e.ctrlKey || e.altKey || document.querySelector('dialog[open]')) return;
      const enter = e.key === 'Enter' || e.key === ' ';
      // Enter and Space on a focused button or link (Skip intro, the visor) belong to it.
      if (enter && onControl(e.target)) return;
      if (f.step === 'shot') {
        e.preventDefault();
        skipShot();
      } else if (f.step === 'walk' && (enter || ['w', 'W', 'ArrowUp'].includes(e.key))) {
        e.preventDefault();
        walk();
      } else if (f.step === 'mirror' && !f.mirror.set) {
        const k = MathUtils.degToRad(1);
        if (e.key === 'ArrowLeft') f.mirror.yaw += k;
        else if (e.key === 'ArrowRight') f.mirror.yaw -= k;
        else if (e.key === 'ArrowUp') f.mirror.pitch += k;
        else if (e.key === 'ArrowDown') f.mirror.pitch -= k;
        else if (enter) f.mirror.yaw = f.mirror.pitch = 0;
        else return;
        e.preventDefault();
        if (Math.abs(f.mirror.yaw) < SNAP && Math.abs(f.mirror.pitch) < SNAP) setMirror();
      } else if (f.step === 'start' && enter) {
        e.preventDefault();
        startCar();
      } else if (f.step === 'gear' && (enter || e.key === 'd' || e.key === 'D')) {
        e.preventDefault();
        driveOut();
      }
    };
    canvas.addEventListener('pointerdown', down, { capture: true });
    canvas.addEventListener('pointermove', move);
    canvas.addEventListener('pointerup', up);
    canvas.addEventListener('pointercancel', up);
    addEventListener('keydown', key);
    if (f.step === 'walk') $introCaption.set(CAPTIONS.walk!);
    return () => {
      canvas.removeEventListener('pointerdown', down, { capture: true });
      canvas.removeEventListener('pointermove', move);
      canvas.removeEventListener('pointerup', up);
      canvas.removeEventListener('pointercancel', up);
      removeEventListener('keydown', key);
      canvas.style.cursor = '';
    };
  }, [gl, get, f, parts, golden]);

  // Each frame, before the camera (−100) and the cockpit (−30).
  const scratch = useMemo(
    () => ({
      eye: new Matrix4(),
      cam: new Vector3(),
      q: new Quaternion(),
      q2: new Quaternion(),
      v: new Vector3(),
      v2: new Vector3(),
      m: new Matrix4(),
      n: new Vector3(),
      p: new Vector3(),
      size: new Vector2(),
      seat: new Quaternion(),
      seatPos: new Vector3(),
      euler: new Euler(0, 0, 0, 'YXZ'),
      chosen: [] as { p: Vector3; color: Color; aim: Vector3; beam: number; score: number }[],
      pool: Array.from({ length: 40 }, () => ({ p: new Vector3(), color: new Color(), aim: new Vector3(), beam: 0, score: 0 })),
    }),
    [],
  );

  useFrame((state, rawDt) => {
    const go = (f as unknown as { go?: (s: IntroStep) => void }).go;
    if (!go) return;
    if (!parts.found) findParts();
    const dt = drive.frozen ? 0 : Math.min(rawDt, 0.1);
    f.t += dt;
    f.clock += dt;
    const step = $intro.get();
    if (step !== f.step) {
      f.step = step;
      f.t = 0;
    }
    const c = tune.camera;
    const sc = scratch;

    // Title card: wait for the cabin, its controls and a beat, then open on the car park.
    if (step === 'title') {
      if ($cabinReady.get() && $cockpitReady.get() && performance.now() > 1700) go('walk');
    }

    // --- The car's pose and the car park around it --------------------------------
    const out = step === 'out' || step === 'shot';
    if (out) {
      // Speed: pull out briskly, a little quicker down the ramp, stop for the barrier, then away.
      let vmax = f.s < 13 ? 5 : f.s < 13 + 26 ? 6 : 7.5;
      if (f.waited < BARRIER_WAIT) vmax = Math.min(vmax, Math.sqrt(2 * 2 * Math.max(0, BARRIER_STOP - f.s)));
      const target = vmax;
      const a = target > f.v ? Math.min(2, (target - f.v) / Math.max(dt, 1e-3)) : Math.max(-2.8, (target - f.v) / Math.max(dt, 1e-3));
      f.v = Math.max(0, f.v + a * dt);
      f.a += (a - f.a) * Math.min(1, dt / 0.3);
      f.s += f.v * dt;
      if (f.s >= BARRIER_STOP - 0.05 && f.waited < BARRIER_WAIT) {
        f.waited += dt;
        if (f.waited > 0.2 && !f.clunked) {
          f.clunked = true;
          if ($sound.get()) ambience.events.push('clunk');
        }
      }
      f.boom = smooth((f.waited - 0.2) / 0.75);
      f.spin -= (f.v * dt) / 0.3127;
      drive.v = f.v;
      drive.accel = f.a;
      drive.phase = 'cruise';
      // Cut outside as the nose reaches the exit: the shot watches it come out and turn.
      if (step === 'out' && f.s >= NOSE_OUT - 1) go('shot');
    }
    drivePath.at(f.s, f.pose);
    carMatrix(f.pose, f.carWorld);
    f.worldToEye
      .copy(f.carWorld)
      .multiply(sc.m.makeTranslation(EYE_IN_CAR.x, EYE_IN_CAR.y, EYE_IN_CAR.z))
      .invert();
    park.group.matrix.copy(f.worldToEye);
    park.group.matrixWorldNeedsUpdate = true;
    park.boom.rotation.z = -f.boom * 1.45;

    // Wheels: roll, and the fronts steer into the curve.
    const ahead = drivePath.at(f.s + 0.5, { p: sc.v, heading: 0, pitch: 0 }).heading;
    const steer = Math.atan(((ahead - f.pose.heading) / 0.5) * WHEELBASE);
    for (const w of exterior.wheels.spin) w.rotation.x = f.spin;
    for (const w of exterior.wheels.steer) w.rotation.y = -steer;

    // --- On foot: walking up, sitting in -------------------------------------------
    const seatPos = sc.seatPos.set(0, c.eyeLift, 0);
    sc.seat.setFromEuler(sc.euler.set(MathUtils.degToRad(c.pitch), 0, 0, 'YXZ'));
    let outside = step === 'title' || step === 'walk' || step === 'shot';
    // The eye is in the car (in the door opening, or in the seat).
    let eyeIn = !outside;
    if (step === 'walk' || step === 'title') {
      if (f.walking) {
        const length = walkCurve.getLength();
        f.walkU = Math.min(1, f.walkU + (dt * 1.9) / length);
        if (f.walkU >= 0.48 && f.unlockT < 0) f.unlockT = 0;
        if (f.walkU >= 1) go('sit');
      }
      const u = smooth(f.walkU) * 0.15 + f.walkU * 0.85;
      walkCurve.getPointAt(Math.min(1, u), sc.cam);
      lookAlong(WALK_LOOK, u, f.look);
      // A walker's gentle bob, and a breath while standing (none in the golden frame).
      if (!golden) {
        const pace = f.walking && f.walkU < 1 ? 1 : 0;
        sc.cam.y += pace * 0.014 * Math.sin(f.clock * 11) + 0.003 * Math.sin(f.clock * 1.3);
        sc.cam.x += pace * 0.006 * Math.sin(f.clock * 5.5);
      }
      lookRotation(sc.cam, f.look, sc.q);
      sc.q.premultiply(sc.q2.setFromRotationMatrix(sc.m.extractRotation(f.worldToEye)));
      cameraOverride.active = true;
      cameraOverride.hfov = 68;
      cameraOverride.lensShiftY = 0;
      cameraOverride.position.copy(sc.cam).applyMatrix4(f.worldToEye);
      cameraOverride.quaternion.copy(sc.q);
    } else if (step === 'sit') {
      // The door opens; the eye goes through it and down into the seat; the door shuts.
      f.door = f.t < 2.6 ? smooth(f.t / 0.9) : 1 - clamp01((f.t - 2.6) / 0.55) ** 2;
      const k = clamp01((f.t - 0.5) / 2.0);
      const e = smooth(k);
      if (k < 1) {
        sitCurve.getPointAt(e, sc.cam);
        lookAlong(SIT_LOOK, e, f.look);
        lookRotation(sc.cam, f.look, sc.q);
        sc.cam.applyMatrix4(f.worldToEye);
        sc.cam.lerp(seatPos, smooth((e - 0.85) / 0.15) * (c.eyeLift !== 0 ? 1 : 0));
        sc.q.slerp(sc.seat, smooth((e - 0.62) / 0.38));
        cameraOverride.active = true;
        cameraOverride.position.copy(sc.cam);
        cameraOverride.quaternion.copy(sc.q);
        cameraOverride.hfov = MathUtils.lerp(68, c.hfov, smooth((e - 0.5) / 0.5));
        cameraOverride.lensShiftY = MathUtils.lerp(0, c.lensShiftY, smooth((e - 0.5) / 0.5));
        outside = e < 0.75;
        eyeIn = e > 0.45;
      } else {
        cameraOverride.active = false;
      }
      if (f.t > 3.15 && !f.thunked) {
        f.thunked = true;
        if ($sound.get()) ambience.events.push('thunk');
      }
      if (f.t > 3.8) go('mirror');
    } else if (step === 'shot') {
      // Low across the street, panning with the car as it noses out and turns.
      const k = clamp01(f.t / SHOT.duration);
      sc.cam.copy(SHOT.from).lerp(SHOT.to, smooth(k));
      sc.v.set(0, 0.75, -0.6).applyMatrix4(f.carWorld);
      if (!f.shotLookReady) {
        f.shotLook.copy(sc.v);
        f.shotLookReady = true;
      }
      f.shotLook.lerp(sc.v, 1 - Math.exp(-dt / 0.25));
      lookRotation(sc.cam, f.shotLook, sc.q);
      sc.q.premultiply(sc.q2.setFromRotationMatrix(sc.m.extractRotation(f.worldToEye)));
      cameraOverride.active = true;
      cameraOverride.position.copy(sc.cam).applyMatrix4(f.worldToEye);
      cameraOverride.quaternion.copy(sc.q);
      cameraOverride.hfov = SHOT.hfov;
      cameraOverride.lensShiftY = 0;
      if (f.t >= SHOT.duration) go('join');
    } else if (step !== 'join') {
      cameraOverride.active = false;
    }

    // --- The steps in the seat ---------------------------------------------------------
    if (step === 'mirror') {
      // If START is pressed first, the mirror's set for you and the sound stays as it is.
      if (car.power !== 'off') {
        f.mirror.set = true;
        $introSoundChoice.set(false);
        go('start');
      } else if (f.mirror.set && f.answered) go('start');
    }
    if (f.mirror.set) {
      f.mirror.settle = Math.min(1, f.mirror.settle + dt / 0.35);
      const k = 1 - smooth(f.mirror.settle) * 0.92;
      f.mirror.yaw *= k;
      f.mirror.pitch *= k;
    }
    if (parts.mirror && parts.mirrorBase) {
      const { position, quaternion, pivot } = parts.mirrorBase;
      sc.q.setFromEuler(sc.euler.set(f.mirror.pitch, f.mirror.yaw, 0, 'YXZ'));
      parts.mirror.quaternion.copy(sc.q).multiply(quaternion);
      introMirror.yaw = f.mirror.yaw;
      introMirror.pitch = f.mirror.pitch;
      parts.mirror.position.copy(position).sub(pivot).applyQuaternion(sc.q).add(pivot);
    }
    if (step === 'start') {
      $introCaption.set(car.power === 'off' ? CAPTIONS.start! : '');
      if (car.power === 'on') go('gear');
    }
    // Switched off again before setting off: back to START.
    if (step === 'gear' && car.power === 'off') go('start');
    halo.visible = step === 'start' && car.power === 'off';
    if (halo.visible) {
      const pulse = 0.55 + 0.45 * Math.sin(f.clock * 4.2);
      halo.scale.setScalar(0.85 + 0.3 * pulse);
      (halo.material as MeshBasicNodeMaterial).opacity = pulse;
    }

    // --- Joining the Corridor ------------------------------------------------------------
    if (step === 'join') {
      if (!f.joined) {
        f.joined = true;
        cameraOverride.active = false;
        cruise(drive.s, 52);
      }
      introLook.exposure = 1 + 0.42 * Math.exp(-f.t / 0.55);
      introLook.ambient = introLook.fill = 1;
      paperGlint.value = f.t > 0.9 ? MathUtils.lerp(-0.5, 0.7, clamp01((f.t - 0.9) / 0.7)) : 9;
      if (f.t > 1.7) paperGlint.value = 9;
      ambience.buzz = 0;
      ambience.rain = 1;
      park.group.visible = carGroup.visible = false;
      for (const o of parts.door) o.visible = true;
      if (parts.cabin) parts.cabin.visible = true;
      if (f.t > 2.6) finishIntro();
      $introReady.set(true);
      return;
    }

    // --- Lamps on the car -------------------------------------------------------------
    if (f.unlockT >= 0) f.unlockT += dt;
    const u = f.unlockT;
    const flashing = u >= 0 && u < 0.8 && u % 0.4 < 0.22;
    lamps.flash.value = flashing ? 1 : 0;
    const welcome = u >= 0 ? smooth(u / 0.6) : 0;
    lamps.welcome.value = car.power === 'off' ? welcome : Math.max(0, lamps.welcome.value - dt);
    lamps.drl.value = car.power !== 'off' ? 1 : welcome * 0.6;
    lamps.tail.value = out ? 1 : welcome * 0.5;
    lamps.head.value = out ? 1 : 0;
    // The dome light: on with the welcome, off as the car starts.
    f.dome += ((car.power === 'off' && u >= 0 ? 1 : 0) - f.dome) * Math.min(1, dt / 0.6);

    // --- What's shown --------------------------------------------------------------------
    const doorOpen = step === 'sit' ? f.door : 0;
    const exteriorShown = outside || doorOpen > 0.002;
    carGroup.visible = exteriorShown;
    park.group.visible = true;
    exterior.door.rotation.y = doorOpen * DOOR_OPEN;
    for (const o of parts.door) o.visible = !exteriorShown;
    // The cabin model doesn't nest inside the body everywhere (it's traced from the driver's
    // seat, the body built to the car's dimensions), so they're never drawn together where
    // that would show: from outside, the body and its own plain interior; from inside, the
    // cabin and only the body's door, swinging. Both while the title card is up, so both
    // are compiled before they're needed.
    const both = step === 'title';
    if (parts.cabin) parts.cabin.visible = eyeIn || both;
    exterior.body.visible = !eyeIn || both;

    // --- Lights ---------------------------------------------------------------------------
    const frozen = golden || drive.frozen;
    sc.cam.copy(cameraOverride.active ? cameraOverride.position : seatPos);
    let used = 0;
    const take = () => sc.pool[used++];
    const candidates: typeof sc.pool = [];
    let nearest = Infinity;
    for (const l of park.lights) {
      l.level = flicker(l, f.clock, frozen);
      if (l.glow) l.glow.color.value.copy(l.glow.base).multiplyScalar(l.level);
      const c0 = take();
      if (!c0) break;
      c0.p.copy(l.p).applyMatrix4(f.worldToEye);
      c0.color.copy(l.color).multiplyScalar(l.level);
      c0.aim.copy(l.aim).transformDirection(f.worldToEye);
      c0.beam = l.beam;
      c0.score = (lum(c0.color) + 0.01) / (c0.p.distanceToSquared(sc.cam) + 4);
      if (l.kind === 'tube') nearest = Math.min(nearest, c0.p.distanceTo(sc.cam));
      candidates.push(c0);
    }
    if (lamps.head.value > 0) {
      for (const h of HEADLAMPS) {
        const c0 = take();
        if (!c0) break;
        c0.p.copy(h).sub(EYE_IN_CAR);
        c0.color.copy(HEAD_COLOR).multiplyScalar(lamps.head.value);
        c0.aim.copy(HEAD_AIM);
        c0.beam = 9;
        c0.score = 1e6;
        candidates.push(c0);
      }
    }
    candidates.sort((x, y) => y.score - x.score);
    for (let i = 0; i < LIGHT_COUNT; i++) {
      const l = candidates[i];
      if (l) {
        parkLights.position[i].value.copy(l.p);
        parkLights.color[i].value.set(l.color.r, l.color.g, l.color.b);
        parkLights.aim[i].value.set(l.aim.x, l.aim.y, l.aim.z, l.beam);
      } else parkLights.color[i].value.set(0, 0, 0);
    }
    // Bounce light: dimmer on the ramp and in the street, cooler under the tubes.
    parkAmbient.value.set(0.012, 0.014, 0.013);

    // The cabin: the brightest lights the glass lets in, the bounce, and the dome light.
    const strength = tune.light.spill;
    const inCabin = candidates
      .filter((l) => l.beam < 5)
      .map((l) => {
        const vis = Math.max(...SAMPLES.map((s) => throughGlassCpu(s, l.p)));
        return { l, vis, score: (vis * lum(l.color)) / Math.max(0.5, l.p.lengthSq()) };
      })
      .filter((x) => x.vis > 0)
      .sort((x, y) => y.score - x.score);
    for (let i = 0; i < SPILL_COUNT; i++) {
      const x = inCabin[i];
      if (x) {
        spill.position[i].value.copy(x.l.p);
        spill.color[i].value.set(x.l.color.r, x.l.color.g, x.l.color.b).multiplyScalar(x.vis * strength);
      } else spill.color[i].value.set(0, 0, 0);
    }
    cabinGlow.value.set(0.05, 0.056, 0.052).multiplyScalar(tune.light.cabinGlow);
    cabinGlow.value.add(sc.v.set(1.0, 0.72, 0.42).multiplyScalar(0.55 * f.dome));

    // --- The look and the sound --------------------------------------------------------------
    introLook.ambient = 0.3;
    introLook.fill = 0;
    // The light builds on the way out, like eyes adjusting.
    introLook.exposure = out ? MathUtils.lerp(0.92, 1.12, clamp01((f.s - 30) / (NOSE_OUT - 30))) : 0.92;
    ambience.rain = 0;
    ambience.buzz = clamp01(1.2 - nearest / 5) * (outside ? 1 : 0.35);

    // A little road feel in the seat on the way out.
    if (out && step === 'out' && !frozen) {
      const speed = f.v / 6;
      cameraMotion.y = 0.0005 * speed * Math.sin(f.clock * 29) + 0.0003 * Math.sin(f.clock * 7.3);
      cameraMotion.roll = 0.0004 * speed * Math.sin(f.clock * 13);
    } else Object.assign(cameraMotion, { x: 0, y: 0, z: 0, pitch: 0, yaw: 0, roll: 0 });

    f.eye.copy(sc.cam);

    // Ready for golden frames once it has been on screen a few frames.
    if (step !== 'title' && ++f.shown > 3) $introReady.set(true);
  }, -150);

  // The floor's reflection, once the camera has moved for this frame (as WetRoad.tsx does for the road).
  useFrame((state) => {
    const sc = scratch;
    // --- The wet floor's reflection ------------------------------------------------------------
    const mirrorCamera = (f as unknown as { mirrorCamera?: PerspectiveCamera }).mirrorCamera;
    const camera = state.camera as PerspectiveCamera;
    if (mirrorCamera && park.group.visible) {
      // About the floor under the camera: this floor, or the ground floor and the street.
      const camWorld = sc.v2.copy(f.eye).applyMatrix4(sc.m.copy(f.worldToEye).invert());
      const floorY = camWorld.y > -1.2 ? 0 : GROUND_Y;
      sc.p.set(0, floorY, 0).applyMatrix4(f.worldToEye);
      sc.n.set(0, 1, 0).transformDirection(f.worldToEye);
      camera.updateMatrixWorld();
      mirrorMatrix(sc.n, sc.p, sc.m);
      mirrorCamera.matrixWorld.multiplyMatrices(sc.m, camera.matrixWorld).multiply(FLIP_X);
      mirrorCamera.matrixWorldInverse.copy(mirrorCamera.matrixWorld).invert();
      mirrorCamera.projectionMatrix.copy(camera.projectionMatrix);
      mirrorCamera.projectionMatrix.elements[8] *= -1;
      mirrorCamera.projectionMatrixInverse.copy(mirrorCamera.projectionMatrix).invert();
      mirrorCamera.near = camera.near;
      mirrorCamera.far = camera.far;
      gl.getDrawingBufferSize(sc.size);
      const scale = RESOLUTION[$renderInfo.get().tier];
      const w = Math.max(1, Math.round(sc.size.x * scale));
      const h = Math.max(1, Math.round(sc.size.y * scale));
      if (reflectionTarget.width !== w || reflectionTarget.height !== h) {
        reflectionTarget.setSize(w, h);
        reflectionSize.value.set(w, h);
      }
      const previous = gl.getRenderTarget();
      gl.setRenderTarget(reflectionTarget);
      gl.render(scene, mirrorCamera);
      gl.setRenderTarget(previous);
    }
  }, -10);

  return null;
}
