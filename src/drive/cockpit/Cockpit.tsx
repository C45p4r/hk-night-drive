/**
 * The cockpit: the cabin model's controls made to work and its lamps and displays
 * lit (brief: Instrument cluster, Centre panel). It loads in a chunk of its own once
 * the model is in, so the drive chunk stays inside its budget; the blockout has no
 * cockpit.
 *
 * - Pointer: the canvas is raycast against the controls only (not the whole cabin),
 *   on press and, once a frame, under a moving pointer for the hand cursor and a
 *   tooltip naming the control. Presses push the part in; the scroll wheel turns
 *   the audio knobs; the pedals and the Remote Touch work while held.
 * - Lamps: each LED, ring and symbol that lights on its own gets its own material.
 * - Displays: the centre screen, climate and audio displays and the phone (its
 *   music player).
 * - Keys: H toggles the hazard lights, alongside the drive's own keys (Driving.tsx).
 * - The steering wheel turns with the car's steering or the visitor's hand
 *   (steering.ts), its pads with it; the indicator stalk flicks up or down while the
 *   indicator is on.
 * - The door and rear-view mirrors reflect the road behind (mirrors.ts).
 */
import { useFrame, useThree } from '@react-three/fiber';
import { useEffect, useMemo, useRef } from 'react';
import { type Camera, Color, type Intersection, MathUtils, type Mesh, type Object3D, Quaternion, Raycaster, Vector2, Vector3 } from 'three/webgpu';
import { car, clockText, flasherOn, illumination, now, START_UP } from '../car';
import { mat } from '../cabin/materials';
import { isProductionHost } from '../dev/gate';
import { drive, signalDir } from '../sim';
import { introBlocksCockpit } from '../intro/state';
import { $cockpitReady, $view } from '../state';
import { CONTROLS, labelOf, pressControl, type Press, screenHooks } from './controls';
import { drawNav, moveCursor, nav } from './navScreen';
import { animatePress, displaySize, findPart, lamp, light, type Part, restoreMaterials, showOn } from './parts';
import { drawPhone, phone } from './phone';
import { Display, drawAudio, drawClimate } from './screens';
import { steering, updateSteering } from './steering';
import { createMirrors, type Mirrors } from './mirrors';
import { $renderInfo } from '../state';
import type { PerspectiveCamera, Scene, WebGPURenderer } from 'three/webgpu';

const AMBER = new Color('#ffcf3a');
const RED = new Color('#ff2a30');
const BLUE = new Color('#3aa0ff');
const ORANGE = new Color('#ff6a1c');
const LIME = new Color('#d6e04a');
const GREEN = new Color('#3ad65a');
const REPEATER = new Color('#ff8a1a');
const SEAT_OFF = new Color('#1e0a08');
/** Seat heater ring brightness by level. */
const SEAT_LEVELS = [0, 0.8, 1.5, 2.4];
const LEDS = ['climate-dual', 'climate-ac', 'climate-recirc', 'climate-auto', 'climate-front', 'climate-rear', 'climate-airflow'] as const;
const DISPLAYS = ['screen-face', 'climate-display', 'audio-display', 'phone-screen'];

type Rig = ReturnType<typeof build>;

/** Half the indicator stalk's length (m): its pivot is this far toward the column from its middle. */
const STALK_HALF = 0.068;
/** How far the stalk flicks while the indicator is on (degrees). */
const STALK_FLICK = 7;

type Turning = { part: Part; home: Vector3; homeQ: Quaternion };

/** The wheel's turning parts: its rim and spokes, the pads on them, and the stalk on the column. */
function steeringRig(p: (name: string) => Part | null) {
  const wheel = p('wheel');
  if (!wheel) return null;
  const keep = (part: Part | null): Turning | null => (part ? { part, home: part.base.clone(), homeQ: part.root.quaternion.clone() } : null);
  // The wheel's local Y is its axis, pointing back along the column toward the driver.
  const axis = new Vector3(0, 1, 0).applyQuaternion(wheel.root.quaternion).normalize();
  const turning = ['wheel', 'wheel-audio-pad', 'wheel-mode'].map((n) => keep(p(n))).filter((t): t is Turning => !!t);
  const stalk = keep(p('stalk-indicators'));
  const stalkPivot = stalk ? stalk.home.clone().addScaledVector(new Vector3(1, 0, 0).applyQuaternion(stalk.homeQ), -STALK_HALF) : null;
  return { axis, pivot: wheel.base.clone(), turning, stalk, stalkPivot, flick: 0, shown: NaN, shownFlick: NaN };
}

const turnQ = new Quaternion();
const offset = new Vector3();

/** Turns `t` by `deg` (+ clockwise as the driver sees it) about the axis through `pivot`. */
function turn(t: Turning, axis: Vector3, pivot: Vector3, deg: number) {
  turnQ.setFromAxisAngle(axis, -MathUtils.degToRad(deg));
  offset.copy(t.home).sub(pivot).applyQuaternion(turnQ);
  t.part.base.copy(pivot).add(offset);
  t.part.root.quaternion.copy(turnQ).multiply(t.homeQ);
  t.part.moved = true;
}

function build(model: Object3D) {
  const parts = new Map<string, Part>();
  for (const name of [...Object.keys(CONTROLS), ...DISPLAYS, 'door-mirror']) {
    const part = findPart(model, name);
    if (part) parts.set(name, part);
  }
  const p = (name: string) => parts.get(name) ?? null;

  const leds = Object.fromEntries(LEDS.map((name) => [name, lamp(p(name), 'led')]));
  const lamps = {
    hazard: lamp(p('hazard-button'), 'hazard'),
    power: lamp(p('power-button'), 'powerRing'),
    seat: [lamp(p('seat-heat-left'), 'hazard'), lamp(p('seat-heat-right'), 'hazard')].map((l) => {
      // Unlit, the heater's ring is dark.
      l?.off.copy(SEAT_OFF);
      return l;
    }),
    pLamp: lamp(p('p-switch'), 'readout'),
    dim: lamp(p('rear-mirror-dim'), 'readout'),
    repeater: lamp(p('door-mirror'), 'led'),
  };
  // What's left on the shared red and blue materials is the temperature arrows' print.
  const arrows = { red: mat.hazard.color.clone(), blue: mat.powerRing.color.clone() };

  const aspect = (name: string) => {
    const { width, height } = displaySize(p(name));
    return width / Math.max(height, 1e-4);
  };
  const displays = {
    screen: new Display(1024, aspect('screen-face')),
    climate: new Display(640, aspect('climate-display')),
    audio: new Display(384, aspect('audio-display')),
    phone: new Display(320, aspect('phone-screen')),
  };
  showOn(p('screen-face'), displays.screen.material);
  showOn(p('climate-display'), displays.climate.material);
  showOn(p('audio-display'), displays.audio.material);
  showOn(p('phone-screen'), displays.phone.material);
  // The phone's screen is a little dimmer than the car's own displays at night.
  displays.phone.material.color.setScalar(0.8);
  phone.ratio = displays.phone.height / displays.phone.width;

  // Everything a pointer can land on, and which control each mesh belongs to.
  const targets: Mesh[] = [];
  const owner = new Map<Object3D, Part>();
  for (const [name, part] of parts) {
    if (!(name in CONTROLS)) continue;
    for (const m of part.meshes) {
      targets.push(m);
      owner.set(m, part);
    }
  }
  return { parts, leds, lamps, arrows, displays, targets, owner, steer: steeringRig(p), navDrawn: -1, navKey: '' };
}

function dispose(rig: Rig) {
  restoreMaterials();
  mat.hazard.color.copy(rig.arrows.red);
  mat.powerRing.color.copy(rig.arrows.blue);
  for (const d of Object.values(rig.displays)) d.dispose();
  const steer = rig.steer;
  for (const t of steer ? [...steer.turning, ...(steer.stalk ? [steer.stalk] : [])] : []) {
    t.part.base.copy(t.home);
    t.part.root.quaternion.copy(t.homeQ);
  }
  for (const part of rig.parts.values()) part.root.position.copy(part.base);
}

const dateText = () => now().toLocaleDateString('en-GB', { weekday: 'long', day: 'numeric', month: 'long' });

/** Lamps, displays and press animations, once a frame. */
function update(rig: Rig, dt: number, time: number) {
  const { leds, lamps, displays } = rig;
  const power = car.power;
  const on = power === 'on';
  const illum = illumination();
  const c = car.climate;

  // FRONT defog's burst of fan runs out.
  if (car.defog.until && performance.now() / 1000 > car.defog.until) {
    car.defog.until = 0;
    if (c.fan === 7) c.fan = car.defog.fanBefore;
  }

  // Climate LEDs.
  const led = (name: (typeof LEDS)[number], lit: boolean) => light(leds[name], AMBER, lit ? 2.2 * illum : 0);
  led('climate-dual', c.dual && c.fan > 0);
  led('climate-ac', c.ac && c.fan > 0);
  led('climate-recirc', c.recirc && c.fan > 0);
  led('climate-auto', c.auto && c.fan > 0);
  led('climate-front', c.front);
  led('climate-rear', c.rear);
  led('climate-airflow', c.sFlow && c.fan > 0);

  // The hazard switch's triangle: backlit with the panel, blinking with the flashers.
  light(lamps.hazard, RED, car.hazard ? (flasherOn() ? 3 : 0.25) : 0.06 + 0.3 * illum);
  // POWER: steady while on; with the car off it breathes, ready to start.
  const breathe = 0.5 - 0.5 * Math.cos((time * Math.PI * 2) / 3.2);
  light(lamps.power, BLUE, power === 'off' ? 0.12 + 1.3 * breathe : 1);
  lamps.seat.forEach((l, i) => light(l, ORANGE, on ? SEAT_LEVELS[car.seatHeat[i]] : 0));
  light(lamps.pLamp, LIME, power !== 'off' && drive.phase === 'parked' ? 2 * illum : 0);
  light(lamps.dim, GREEN, car.autoDim ? 1.4 * illum : 0);
  const right = flasherOn() && (car.hazard || (on && signalDir() > 0));
  light(lamps.repeater, REPEATER, right ? 5 : 0);
  mat.hazard.color.copy(rig.arrows.red).multiplyScalar(0.06 + 0.94 * illum);
  mat.powerRing.color.copy(rig.arrows.blue).multiplyScalar(0.06 + 0.94 * illum);

  // The wheel and the stalk.
  const steer = rig.steer;
  if (steer) {
    updateSteering(dt);
    if (Math.abs(steering.angle - steer.shown) > 0.01 || Number.isNaN(steer.shown)) {
      steer.shown = steering.angle;
      for (const t of steer.turning) turn(t, steer.axis, steer.pivot, steering.angle);
    }
    // Up for right, down for left (right-hand drive: the stalk is on the right of the column).
    const flick = -STALK_FLICK * (on ? signalDir() : 0);
    steer.flick += (flick - steer.flick) * (drive.frozen ? 1 : 1 - Math.exp(-dt / 0.05));
    if (steer.stalk && steer.stalkPivot && Math.abs(steer.flick - steer.shownFlick) > 0.01 || Number.isNaN(steer.shownFlick)) {
      steer.shownFlick = steer.flick;
      if (steer.stalk && steer.stalkPivot) turn(steer.stalk, steer.axis, steer.stalkPivot, steer.flick);
    }
  }

  for (const part of rig.parts.values()) animatePress(part, dt);

  // Displays.
  const lit = on || (power === 'starting' && car.startT >= START_UP.backlight[1]);
  const clock = clockText();
  drawClimate(displays.climate, lit, clock);
  drawAudio(displays.audio, lit);
  drawPhone(displays.phone, on || (power === 'starting' && car.startT >= START_UP.phone), clock, dateText());
  // The map moves with the car: about 12 redraws a second, more while it boots; once when off.
  const navKey = power === 'off' ? 'off' : '';
  const every = power === 'starting' ? 1 / 30 : 1 / 12;
  if (navKey ? navKey !== rig.navKey : drive.frozen ? rig.navKey !== 'frozen' : time - rig.navDrawn >= every) {
    drawNav(displays.screen);
    rig.navDrawn = time;
    rig.navKey = navKey || (drive.frozen ? 'frozen' : '');
  }
}

const vertex = new Vector3();

/**
 * Where a press landed across the part as it looks on screen: −1 … 1 from its left
 * edge to its right and from bottom to top (from its vertices, projected).
 */
function pressAt(hit: Intersection, part: Part, camera: Camera, ndc: Vector2): Press {
  let x0 = Infinity;
  let x1 = -Infinity;
  let y0 = Infinity;
  let y1 = -Infinity;
  for (const m of part.meshes) {
    const pos = m.geometry.getAttribute('position');
    for (let i = 0; i < pos.count; i++) {
      vertex.fromBufferAttribute(pos, i).applyMatrix4(m.matrixWorld).project(camera);
      x0 = Math.min(x0, vertex.x);
      x1 = Math.max(x1, vertex.x);
      y0 = Math.min(y0, vertex.y);
      y1 = Math.max(y1, vertex.y);
    }
  }
  const across = (2 * (ndc.x - x0)) / Math.max(x1 - x0, 1e-6) - 1;
  const up = (2 * (ndc.y - y0)) / Math.max(y1 - y0, 1e-6) - 1;
  const press: Press = { across: Math.max(-1, Math.min(1, across)), up: Math.max(-1, Math.min(1, up)) };
  if (hit.uv) press.uv = { u: hit.uv.x, v: hit.uv.y };
  return press;
}

const hoverRay = new Raycaster();
const hoverNdc = new Vector2();

/** Keys the drive's own handler ignores too: modifiers, text fields, an open dialog, Simple view. */
function ignored(e: KeyboardEvent): boolean {
  if (e.metaKey || e.ctrlKey || e.altKey || e.repeat) return true;
  if ($view.get() !== 'drive' || drive.frozen) return true;
  const t = e.target as HTMLElement | null;
  if (t && (t.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(t.tagName))) return true;
  return !!document.querySelector('dialog[open]');
}

export default function Cockpit({ model }: { model: Object3D }) {
  const gl = useThree((s) => s.gl);
  const get = useThree((s) => s.get);
  const rig = useMemo(() => build(model), [model]);
  const scene = useThree((s) => s.scene);
  const camera = useThree((s) => s.camera);
  // Per model, made and freed by one effect (so a remount gets fresh targets); the camera is read each frame,
  // since the driver's camera may replace R3F's default after this mounts.
  const mirrors = useRef<Mirrors | null>(null);
  useEffect(() => {
    mirrors.current = createMirrors({ door: findPart(model, 'door-mirror'), rear: findPart(model, 'rear-mirror') });
    return () => {
      mirrors.current?.dispose();
      mirrors.current = null;
    };
  }, [model]);

  // The mirrors' views: after the camera, the road and the wet road have moved, before the frame.
  useFrame(() => {
    const cabin = scene.getObjectByName('cabin');
    if (!mirrors.current || !cabin?.visible || $view.get() !== 'drive') return;
    const hide = [cabin, scene.getObjectByName('windscreen')].filter((o): o is Object3D => !!o);
    mirrors.current.render(gl as unknown as WebGPURenderer, scene as Scene, camera as PerspectiveCamera, $renderInfo.get().tier, hide);
  }, -9);
  const pointer = useMemo(() => ({ x: 0, y: 0, dirty: false, inside: false, hovered: null as Part | null }), []);

  useEffect(() => {
    const canvas = gl.domElement as HTMLCanvasElement;
    const ray = new Raycaster();
    const ndc = new Vector2();
    let active: { part: Part; id: number; x0: number; y0: number; x: number; y: number; moved: boolean } | null = null;
    let wheelSum = 0;

    const pick = (clientX: number, clientY: number) => {
      const r = canvas.getBoundingClientRect();
      ndc.set(((clientX - r.left) / r.width) * 2 - 1, -((clientY - r.top) / r.height) * 2 + 1);
      const { camera } = get();
      ray.setFromCamera(ndc, camera);
      const hit = ray.intersectObjects(rig.targets, false)[0];
      const part = hit && rig.owner.get(hit.object);
      return part ? { part, hit, camera } : null;
    };

    // The centre screen's cursor, driven by the Remote Touch (CSS px of travel) or a click on the screen.
    const screen = rig.displays.screen;
    screenHooks.moveCursorBy = (dx, dy) => moveCursor(screen, nav.cursor.x + dx * 1.6, nav.cursor.y + dy * 1.6);
    screenHooks.moveCursorTo = (u, v) => moveCursor(screen, u * screen.width, v * screen.height);

    const down = (e: PointerEvent) => {
      if (e.button !== 0 || drive.frozen || introBlocksCockpit()) return;
      const p = pick(e.clientX, e.clientY);
      if (!p) return;
      const control = CONTROLS[p.part.name];
      e.preventDefault();
      const press = pressAt(p.hit, p.part, p.camera, ndc);
      if (!control.still) p.part.held = true;
      active = { part: p.part, id: e.pointerId, x0: e.clientX, y0: e.clientY, x: e.clientX, y: e.clientY, moved: false };
      canvas.setPointerCapture(e.pointerId);
      if (control.hold) control.hold.down(press);
      else control.press?.(press);
    };
    const move = (e: PointerEvent) => {
      pointer.x = e.clientX;
      pointer.y = e.clientY;
      pointer.dirty = true;
      pointer.inside = true;
      if (!active || e.pointerId !== active.id) return;
      const dx = e.clientX - active.x;
      const dy = e.clientY - active.y;
      active.x = e.clientX;
      active.y = e.clientY;
      if (Math.hypot(e.clientX - active.x0, e.clientY - active.y0) > 4) active.moved = true;
      CONTROLS[active.part.name].hold?.move?.(dx, dy);
      if (active.part.name === 'remote-touch') {
        // The controller follows the hand a few millimetres.
        const k = 0.00006;
        const clamp = (x: number) => Math.max(-0.004, Math.min(0.004, x));
        active.part.offset.set(clamp((e.clientX - active.x0) * k), 0, clamp((e.clientY - active.y0) * k));
        active.part.moved = true;
      } else if (active.part.name === 'shift-lever') {
        // The lever's knob follows the push along its gate, across and down the sloping console.
        const k = 0.00025;
        const clamp = (x: number) => Math.max(-0.012, Math.min(0.012, x));
        const across = clamp((e.clientX - active.x0) * k);
        const down = clamp((e.clientY - active.y0) * k);
        active.part.offset.set(across, -down * 0.45, down * 0.9);
        active.part.moved = true;
      }
    };
    const up = (e: PointerEvent) => {
      if (!active || e.pointerId !== active.id) return;
      const { part, moved } = active;
      const active0 = active;
      active = null;
      part.held = false;
      part.offset.set(0, 0, 0);
      part.moved = true;
      CONTROLS[part.name].hold?.up(moved, e.clientX - active0.x0, e.clientY - active0.y0);
      if (canvas.hasPointerCapture(e.pointerId)) canvas.releasePointerCapture(e.pointerId);
    };
    const leave = () => {
      pointer.inside = false;
      pointer.dirty = true;
    };
    const wheel = (e: WheelEvent) => {
      const p = pick(e.clientX, e.clientY);
      const control = p && CONTROLS[p.part.name];
      if (!control?.wheel) return;
      e.preventDefault();
      // One step per notch (about 100 px of a mouse wheel, less on a trackpad).
      wheelSum += e.deltaY;
      while (Math.abs(wheelSum) >= 40) {
        control.wheel(wheelSum < 0 ? 1 : -1);
        wheelSum -= Math.sign(wheelSum) * 40;
      }
    };
    const key = (e: KeyboardEvent) => {
      if ((e.key === 'h' || e.key === 'H') && !ignored(e)) pressControl('hazard-button');
    };

    canvas.addEventListener('pointerdown', down);
    canvas.addEventListener('pointermove', move);
    canvas.addEventListener('pointerup', up);
    canvas.addEventListener('pointercancel', up);
    canvas.addEventListener('pointerleave', leave);
    canvas.addEventListener('wheel', wheel, { passive: false });
    addEventListener('keydown', key);
    if (!isProductionHost() && window.__drive) window.__drive.press = (name: string) => pressControl(name);
    return () => {
      canvas.removeEventListener('pointerdown', down);
      canvas.removeEventListener('pointermove', move);
      canvas.removeEventListener('pointerup', up);
      canvas.removeEventListener('pointercancel', up);
      canvas.removeEventListener('pointerleave', leave);
      canvas.removeEventListener('wheel', wheel);
      removeEventListener('keydown', key);
      canvas.style.cursor = '';
      canvas.removeAttribute('title');
      if (window.__drive) delete window.__drive.press;
      dispose(rig);
      $cockpitReady.set(false);
    };
  }, [gl, get, rig]);

  useFrame((state, dt) => {
    update(rig, Math.min(dt, 0.1), state.clock.elapsedTime);

    // The hand cursor and tooltip over a control.
    if (pointer.dirty) {
      pointer.dirty = false;
      const canvas = gl.domElement as HTMLCanvasElement;
      let part: Part | null = null;
      if (pointer.inside && !drive.frozen && !introBlocksCockpit()) {
        const r = canvas.getBoundingClientRect();
        hoverNdc.set(((pointer.x - r.left) / r.width) * 2 - 1, -((pointer.y - r.top) / r.height) * 2 + 1);
        hoverRay.setFromCamera(hoverNdc, state.camera);
        const first = hoverRay.intersectObjects(rig.targets, false)[0];
        part = (first && rig.owner.get(first.object)) ?? null;
        // Over the centre screen, the cursor follows the pointer.
        if (part?.name === 'screen-face' && first.uv && car.power === 'on') {
          moveCursor(rig.displays.screen, first.uv.x * rig.displays.screen.width, first.uv.y * rig.displays.screen.height);
        }
      }
      if (part !== pointer.hovered) {
        pointer.hovered = part;
        canvas.style.cursor = part ? 'pointer' : '';
      }
      const label = part ? labelOf(part.name) : '';
      if (canvas.title !== label) canvas.title = label;
    }
    if (!$cockpitReady.get()) $cockpitReady.set(true);
  }, -30);

  return null;
}
