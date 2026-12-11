/**
 * Traffic (brief: Traffic (v1)), its own lazy chunk. Light night traffic: 0–3 other
 * vehicles about, usually one, with long empty stretches, driven by a slow seeded
 * noise along the road. Vehicles that would drive faster than the car join from
 * behind and overtake it; slower ones appear far ahead and fall back. They keep left,
 * overtake on the right, follow at a safe distance (the car too) and never change
 * lane into anyone.
 *
 * Rules: the same model never twice in a row; the same model and colour not within
 * two minutes; the police car (the EV saloon in livery, lights on) at most once every
 * four minutes; the double-decker at most once a loop. Every choice comes from the
 * visit's seed (CLAUDE.md non-negotiable 8). Golden frames hold one vehicle still,
 * placed from the seed.
 *
 * Nobody is visible in any vehicle: the glass is tinted to near black.
 */
import { useFrame } from '@react-three/fiber';
import { useEffect, useMemo, useRef } from 'react';
import { materialColor, uniform } from 'three/tsl';
import {
  type BufferGeometry,
  Color,
  DoubleSide,
  Group,
  Matrix4,
  Mesh,
  MeshBasicNodeMaterial,
  MeshStandardNodeMaterial,
  Vector3,
  type Material,
} from 'three/webgpu';
import { REFLECT } from '../look/wet';
import { matrixAt, TILE } from '../road/centreline';
import { HOME_LANE, LANES, lanePosition, loopIndex, SLIP_LANES } from '../road/layout';
import { lamps } from '../road/materials';
import { lampLight } from '../road/lamps';
import { lampHeads } from '../road/tile';
import { noise1, rng } from '../rng';
import { trip } from '../routes/trip';
import { drive, laneAt } from '../sim';
import { tune } from '../tunables';
import { buildModel, MODELS, policeLivery, type Pieces } from './models';
import { CAR_LENGTH, laneBusy, leadIn, traffic, vehicleLane, type ModelId, type Vehicle } from './state';

/** Ahead, vehicles appear inside the fog (it runs 140–480 m), as faint tail lights. */
const SPAWN_AHEAD = 320;
const SPAWN_BEHIND = 140;
const DESPAWN_BEHIND = 160;
const DESPAWN_AHEAD = 420;
/** Same model and colour not within this (s), the police car not within this (s). */
const REPEAT_S = 120;
const POLICE_S = 240;
const GAP_MIN = 6;
const HEADWAY = 1.4;

const WEIGHTS: readonly [ModelId, number][] = [
  ['taxi', 0.32],
  ['mpv', 0.28],
  ['ev', 0.22],
  ['van', 0.14],
  ['bus', 0.04],
];

const density = noise1('traffic-density');

/** How many vehicles the road should have about here: 0 on the empty stretches, usually 1, at most 3. */
function wanted(s: number): number {
  const n = density(s / 1100) * 0.5 + 0.5 * tune.traffic.density;
  if (tune.traffic.density <= 0) return 0;
  return n < 0.3 ? 0 : n < 0.72 ? 1 : n < 0.88 ? 2 : 3;
}

type Spawner = { n: number; next: number; lastModel: ModelId | null; recent: { key: string; at: number }[]; lastPolice: number; lastBusLoop: number };

const ease = (t: number) => t * t * t * (t * (t * 6 - 15) + 10);

/** Is the car itself in `lane` over road distances [a, b]? */
function carIn(lane: number, a: number, b: number): boolean {
  const l = laneAt();
  const lanes = drive.from === drive.to ? [drive.to] : [Math.floor(l), Math.ceil(l), drive.to];
  return !trip.leg && lanes.includes(lane) && drive.s + CAR_LENGTH / 2 > a && drive.s - CAR_LENGTH / 2 < b;
}

function choose(sp: Spawner, time: number): { model: ModelId; colour: string; police: boolean; lane: number; kmh: number } | null {
  const r = rng('traffic', sp.n++);
  sp.recent = sp.recent.filter((x) => time - x.at < REPEAT_S);
  const used = (model: ModelId, colour: string) => sp.recent.some((x) => x.key === `${model}:${colour}`);
  // The police car, now and then, from behind with its lights on.
  if (sp.lastModel !== 'ev' && time - sp.lastPolice > POLICE_S && r.chance(0.15)) {
    return { model: 'ev', colour: 'police', police: true, lane: r.chance(0.7) ? LANES : LANES - 1, kmh: r.range(96, 108) };
  }
  const loop = loopIndex(drive.s);
  const options = WEIGHTS.filter(([m]) => m !== sp.lastModel && (m !== 'bus' || loop !== sp.lastBusLoop) && MODELS[m].colours.some((c) => !used(m, c)));
  if (!options.length) return null;
  const total = options.reduce((a, [, w]) => a + w, 0);
  let x = r.float() * total;
  let model = options[options.length - 1][0];
  for (const [m, w] of options) if ((x -= w) < 0) {
    model = m;
    break;
  }
  const spec = MODELS[model];
  const colour = r.pick(spec.colours.filter((c) => !used(model, c)));
  // Keep left: most in lane 2, fewer further right, the bus always left, the odd one in the exit lane.
  const roll = r.float();
  const lane = model === 'bus' ? HOME_LANE : roll < 0.07 ? SLIP_LANES : roll < 0.55 ? HOME_LANE : roll < 0.88 ? HOME_LANE + 1 : LANES;
  let kmh = r.range(spec.kmh[0], spec.kmh[1]) + (lane - HOME_LANE) * 5 - (lane === SLIP_LANES ? 8 : 0);
  // Clearly faster or slower than the car, so it overtakes or falls back instead of shadowing it.
  const car = drive.v * 3.6;
  if (Math.abs(kmh - car) < 12) kmh = lane > HOME_LANE ? car + r.range(12, 25) : Math.max(40, car - r.range(12, 22));
  return { model, colour, police: false, lane, kmh };
}

// ---------------------------------------------------------------- materials

const numU = (v: number) => uniform(v);
const colorU = (c: Color) => uniform(c);
type NumU = ReturnType<typeof numU>;
type ColorU = ReturnType<typeof colorU>;

type Look = {
  group: Group;
  light: ColorU;
  tail: NumU;
  left: NumU;
  right: NumU;
  blue?: NumU;
  red?: NumU;
  own: Material[];
};

const lampGlow = uniform(3);

function glowMaterial(hex: string, level: NumU | number, base = 1): MeshBasicNodeMaterial {
  const m = new MeshBasicNodeMaterial({ side: DoubleSide });
  m.colorNode = uniform(new Color(hex)).mul(lampGlow).mul(level).mul(base);
  return m;
}

type Shared = {
  pieces: Map<string, Pieces>;
  glass: Material;
  dark: Material;
  trim: Material;
  head: Material;
  sign: Material;
  glow: Material;
  livery: Material;
  all: Material[];
};

function sharedMaterials(): Shared {
  const glass = new MeshStandardNodeMaterial({ color: new Color('#040507'), roughness: 0.12, metalness: 0.2, side: DoubleSide });
  const dark = new MeshStandardNodeMaterial({ color: new Color('#0d0d0f'), roughness: 0.8, side: DoubleSide });
  const trim = new MeshStandardNodeMaterial({ color: new Color('#b9bbbd'), roughness: 0.5, metalness: 0.4, side: DoubleSide });
  const head = glowMaterial('#fff4e0', 1, 0.6);
  const sign = glowMaterial('#ffe9a8', 1, 0.5);
  const glow = glowMaterial('#ffb35c', 1, 0.05);
  const livery = new MeshStandardNodeMaterial({ map: policeLivery(), roughness: 0.4, side: DoubleSide });
  livery.emissiveNode = materialColor.mul(0.35);
  return { pieces: new Map(), glass, dark, trim, head, sign, glow, livery, all: [glass, dark, trim, head, sign, glow, livery] };
}

function piecesFor(shared: Shared, model: ModelId, police: boolean): Pieces {
  const key = `${model}:${police}`;
  let p = shared.pieces.get(key);
  if (!p) {
    p = buildModel(MODELS[model], police);
    shared.pieces.set(key, p);
  }
  return p;
}

function makeLook(shared: Shared, v: Vehicle): Look {
  const pieces = piecesFor(shared, v.model, v.police);
  const light = uniform(new Color(0, 0, 0));
  const body = new MeshStandardNodeMaterial({ color: new Color(v.police ? '#f2f2f0' : v.colour), roughness: 0.35, metalness: 0.25, side: DoubleSide });
  body.emissiveNode = materialColor.mul(light);
  const tail = uniform(1);
  const left = uniform(0);
  const right = uniform(0);
  const tailMat = glowMaterial('#ff1a10', tail, 0.55);
  const leftMat = glowMaterial('#ff9a1a', left, 0.9);
  const rightMat = glowMaterial('#ff9a1a', right, 0.9);
  const own: Material[] = [body, tailMat, leftMat, rightMat];
  const group = new Group();
  group.name = `vehicle-${v.model}`;
  group.matrixAutoUpdate = false;
  const add = (g: BufferGeometry | undefined, m: Material) => {
    if (!g) return;
    const mesh = new Mesh(g, m);
    mesh.layers.enable(REFLECT);
    group.add(mesh);
  };
  add(pieces.body, body);
  add(pieces.glass, shared.glass);
  add(pieces.dark, shared.dark);
  add(pieces.trim, shared.trim);
  add(pieces.head, shared.head);
  add(pieces.tail, tailMat);
  add(pieces.indLeft, leftMat);
  add(pieces.indRight, rightMat);
  add(pieces.sign, shared.sign);
  add(pieces.glow, shared.glow);
  const look: Look = { group, light, tail, left, right, own };
  if (v.police) {
    const blue = uniform(1);
    const red = uniform(1);
    const blueMat = glowMaterial('#2a5bff', blue, 4);
    const redMat = glowMaterial('#ff2020', red, 4);
    own.push(blueMat, redMat);
    add(pieces.barBlue, blueMat);
    add(pieces.barRed, redMat);
    add(pieces.livery, shared.livery);
    look.blue = blue;
    look.red = red;
  }
  return look;
}

// ---------------------------------------------------------------- behaviour

/** Move one vehicle on by dt: follow, overtake on the right, keep left. */
function stepVehicle(v: Vehicle, dt: number, time: number, lastChange: Map<number, number>) {
  const lane = vehicleLane(v);
  const lanes = v.from === v.to ? [v.to] : [Math.floor(lane), Math.ceil(lane), v.to];
  const front = v.s + v.length / 2;
  // The vehicle ahead, or the car if it's closer.
  let lead = leadIn(front, lanes, v);
  const carRear = drive.s - CAR_LENGTH / 2;
  if (carRear > front - 0.5 && lanes.some((l) => carIn(l, carRear, carRear + 0.1))) {
    const gap = carRear - front;
    if (!lead || gap < lead.gap) lead = { gap: Math.max(0, gap), v: drive.v, vehicle: v };
  }
  let target = v.wanted;
  if (lead) target = Math.min(target, Math.max(0, lead.v + (lead.gap - GAP_MIN - HEADWAY * lead.v) / 2));
  const rate = target < v.v ? 6 : 1.4;
  v.v += Math.max(-rate * dt, Math.min(rate * dt, target - v.v));
  v.braking = target < v.v - 0.2 || v.v < 1;

  // Lane changes: never between the exit lane and the mainline, never into anyone.
  if (v.from === v.to && v.to > SLIP_LANES && time - (lastChange.get(v.id) ?? -Infinity) > 4) {
    const free = (l: number, back: number, ahead: number) => !laneBusy(l, v.s - back, v.s + ahead, v) && !carIn(l, v.s - back, v.s + ahead);
    const blocked = lead && lead.gap < 55 && lead.v < v.wanted - 1.5;
    let dir = 0;
    if (blocked && v.to < LANES && free(v.to + 1, 18, 25)) dir = 1;
    else if (!blocked && !v.police && v.to > HOME_LANE && free(v.to - 1, 25, 70)) {
      const leftLead = leadIn(front, [v.to - 1], v);
      if (!leftLead || leftLead.gap > 70 || leftLead.v >= v.wanted - 1) dir = -1;
    }
    if (dir) {
      v.from = v.to;
      v.to += dir;
      v.t = 0;
      v.duration = 3.2;
      v.indicator = dir;
      lastChange.set(v.id, time);
    }
  }
  if (v.from !== v.to) {
    v.t = Math.min(1, v.t + dt / v.duration);
    if (v.t >= 1) {
      v.from = v.to;
      v.indicator = 0;
    }
  }
  v.s += v.v * dt;
}

// ---------------------------------------------------------------- the component

const world = new Matrix4();
const turn = new Matrix4();
const p = new Vector3();
const up = new Vector3();
const side = new Vector3();
const headsCache = new Map<number, ReturnType<typeof lampLight>>();

/** Street-lamp light reaching a vehicle at s, x (sodium, LED), from the cached heads of its road tile. */
function lightAt(s: number, x: number, y: number): readonly [number, number] {
  const k = Math.floor(s / TILE);
  let fn = headsCache.get(k);
  if (!fn) {
    fn = lampLight(lampHeads(k * TILE, (k + 1) * TILE));
    headsCache.set(k, fn);
    for (const key of headsCache.keys()) if (key < k - 3 || key > k + 8) headsCache.delete(key);
  }
  const m = matrixAt(s, x, y + 1.3, world);
  p.setFromMatrixPosition(m);
  up.setFromMatrixColumn(m, 1);
  side.setFromMatrixColumn(m, 0).multiplyScalar(x > 0 ? -1 : 1);
  const [a, b] = fn(p, up);
  const [c, d] = fn(p, side);
  return [(a + c) / 2, (b + d) / 2];
}

export default function Traffic() {
  const root = useRef<Group>(null);
  const shared = useMemo(() => sharedMaterials(), []);
  const state = useRef({
    looks: new Map<number, Look>(),
    spawner: { n: 0, next: 0, lastModel: null, recent: [], lastPolice: -Infinity, lastBusLoop: -1 } as Spawner,
    ids: 0,
    lastChange: new Map<number, number>(),
    placedGolden: false,
    asked: [] as { model: ModelId; lane: number; ahead: number; police: boolean; colour?: string }[],
  });

  useEffect(() => {
    if (!window.__drive) return;
    window.__drive.spawnVehicle = (model, lane, ahead, police = false, colour) => {
      state.current.asked.push({ model: model as ModelId, lane, ahead, police, colour });
    };
    return () => {
      if (window.__drive) delete window.__drive.spawnVehicle;
    };
  }, []);

  useEffect(
    () => () => {
      const st = state.current;
      for (const look of st.looks.values()) for (const m of look.own) m.dispose();
      st.looks.clear();
      traffic.vehicles.length = 0;
      traffic.ready = false;
      for (const m of shared.all) m.dispose();
      for (const pieces of shared.pieces.values()) for (const g of Object.values(pieces)) (g as BufferGeometry | undefined)?.dispose();
    },
    [shared],
  );

  useFrame((_, rawDt) => {
    const group = root.current;
    if (!group) return;
    const st = state.current;
    const dt = Math.min(rawDt, 0.1);
    const time = drive.time;
    lampGlow.value = tune.traffic.lamps;

    const spawn = (s: number, c: NonNullable<ReturnType<typeof choose>>) => {
      const spec = MODELS[c.model];
      const v: Vehicle = {
        id: st.ids++,
        model: c.model,
        colour: c.colour,
        police: c.police,
        s,
        v: c.kmh / 3.6,
        from: c.lane,
        to: c.lane,
        t: 1,
        duration: 3,
        wanted: c.kmh / 3.6,
        length: spec.length,
        braking: false,
        indicator: 0,
      };
      traffic.vehicles.push(v);
      const look = makeLook(shared, v);
      st.looks.set(v.id, look);
      group.add(look.group);
      const sp = st.spawner;
      sp.lastModel = c.model;
      if (c.police) sp.lastPolice = time;
      else sp.recent.push({ key: `${c.model}:${c.colour}`, at: time });
      if (c.model === 'bus') sp.lastBusLoop = loopIndex(drive.s);
    };

    for (const a of st.asked.splice(0)) {
      const spec = MODELS[a.model];
      spawn(drive.s + a.ahead, { model: a.model, colour: a.police ? 'police' : (a.colour ?? spec.colours[0]), police: a.police, lane: a.lane, kmh: drive.v * 3.6 });
    }

    if (drive.frozen) {
      // Golden frames: one vehicle, still, placed from the seed, in the lane right of the car's.
      if (!st.placedGolden && traffic.vehicles.length === 0) {
        st.placedGolden = true;
        const r = rng('traffic-golden');
        const model = r.pick(['taxi', 'mpv', 'ev', 'van'] as const);
        const lane = Math.min(LANES, Math.max(drive.from, drive.to) + 1);
        spawn(drive.s + r.range(60, 90), { model, colour: r.pick(MODELS[model].colours), police: false, lane, kmh: 70 });
      }
    } else {
      // Spawn toward the count the road wants here, a few seconds apart.
      const sp = st.spawner;
      const near = traffic.vehicles.filter((o) => o.s > drive.s - DESPAWN_BEHIND && o.s < drive.s + DESPAWN_AHEAD).length;
      if (time >= sp.next && near < wanted(drive.s)) {
        const c = choose(sp, time);
        sp.next = time + rng('traffic-gap', sp.n).range(4, 14);
        if (c) {
          const behind = c.kmh / 3.6 > drive.v + 1;
          const s = behind ? drive.s - SPAWN_BEHIND : drive.s + SPAWN_AHEAD;
          if (!laneBusy(c.lane, s - 30, s + 30) && !carIn(c.lane, s - 30, s + 30)) spawn(s, c);
        }
      }
      for (const v of traffic.vehicles) stepVehicle(v, dt, time, st.lastChange);
    }

    traffic.ready = true;

    // Leave the stretch around the car, and free what's left behind.
    for (let i = traffic.vehicles.length - 1; i >= 0; i--) {
      const v = traffic.vehicles[i];
      if (v.s > drive.s - DESPAWN_BEHIND && v.s < drive.s + DESPAWN_AHEAD) continue;
      traffic.vehicles.splice(i, 1);
      const look = st.looks.get(v.id);
      if (look) {
        look.group.removeFromParent();
        for (const m of look.own) m.dispose();
        st.looks.delete(v.id);
      }
      st.lastChange.delete(v.id);
    }

    // Place and light each vehicle.
    const blink = drive.frozen ? 1 : Math.floor(time / 0.36) % 2;
    for (const v of traffic.vehicles) {
      const look = st.looks.get(v.id);
      if (!look) continue;
      const lane = vehicleLane(v);
      const pos = lanePosition(lane, v.s);
      // Heading into the lane change.
      const ahead = v.from === v.to ? lane : v.from + (v.to - v.from) * ease(Math.min(1, v.t + 0.2 / v.duration));
      const yaw = Math.atan2(lanePosition(ahead, v.s + Math.max(1, v.v * 0.2)).x - pos.x, Math.max(1, v.v * 0.2));
      matrixAt(v.s, pos.x, pos.y, world).multiply(turn.makeRotationY(-yaw));
      look.group.matrix.multiplyMatrices(drive.worldToEye, world);
      look.group.matrixWorldNeedsUpdate = true;

      const [sodium, led] = lightAt(v.s, pos.x, pos.y);
      const k = lamps.strength.value;
      look.light.value.setRGB(
        (lamps.sodium.value.r * sodium + lamps.led.value.r * led) * k,
        (lamps.sodium.value.g * sodium + lamps.led.value.g * led) * k,
        (lamps.sodium.value.b * sodium + lamps.led.value.b * led) * k,
      );
      look.tail.value = v.braking ? 2.2 : 1;
      look.left.value = v.indicator < 0 ? blink : 0;
      look.right.value = v.indicator > 0 ? blink : 0;
      if (look.blue && look.red) {
        const phase = drive.frozen ? 0.5 : (time * 2.6) % 1;
        look.blue.value = drive.frozen || phase < 0.5 ? 1 : 0.08;
        look.red.value = drive.frozen || phase >= 0.5 ? 1 : 0.08;
      }
    }
  }, -130);

  return <group ref={root} name="traffic" />;
}
