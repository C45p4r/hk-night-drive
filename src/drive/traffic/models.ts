/**
 * The five traffic models (brief: Traffic (v1)), generic and unbadged: no maker's
 * shapes copied, no logos, no readable plates, and tinted glass so nobody is ever
 * seen inside (CLAUDE.md non-negotiable 1).
 *
 * 1. Urban taxi, tall and upright like the hybrid taxis, red with a silver roof
 *    and a lit roof sign.
 * 2. Large MPV, a tall slab-sided box.
 * 3. EV saloon, low and smooth; also the police car (white, blue and yellow
 *    chequers on the flanks, a blue and red light bar).
 * 4. Light van, flat-fronted, solid flanks behind the cab.
 * 5. Double-decker bus in a plain night livery, its decks faintly lit through
 *    dark glass.
 *
 * Each body is a side profile extruded across the width, with the glasshouse as a
 * second, slightly wider profile; wheels, lamps and plates are boxes and cylinders.
 * Model frame: +X right, +Y up from the road, −Z forward, centred on the length.
 */
import {
  BoxGeometry,
  BufferGeometry,
  CanvasTexture,
  CylinderGeometry,
  ExtrudeGeometry,
  Shape,
  SRGBColorSpace,
} from 'three/webgpu';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import type { ModelId } from './state';

/** Profile points: (distance from the rear, height), drawn clockwise or not, closed. */
type Profile = readonly (readonly [number, number])[];

export type ModelSpec = {
  id: ModelId;
  length: number;
  width: number;
  height: number;
  body: Profile;
  glass: Profile;
  /** Wheel centres from the rear, and the radius. */
  wheels: readonly number[];
  wheelR: number;
  /** Rear lamps: height of their centres, and their size (w, h). */
  tail: { y: number; w: number; h: number };
  head: { y: number; w: number; h: number };
  colours: readonly string[];
  /** Typical speed range, km/h. */
  kmh: readonly [number, number];
};

export const MODELS: Record<ModelId, ModelSpec> = {
  taxi: {
    id: 'taxi',
    length: 4.4,
    width: 1.7,
    height: 1.75,
    body: [
      [0.05, 0.28],
      [0, 0.95],
      [0.1, 1.08],
      [0.3, 1.7],
      [3.05, 1.74],
      [3.55, 1.12],
      [4.3, 1.0],
      [4.4, 0.72],
      [4.34, 0.28],
    ],
    glass: [
      [0.14, 1.08],
      [0.33, 1.64],
      [3.02, 1.67],
      [3.48, 1.1],
    ],
    wheels: [0.85, 3.5],
    wheelR: 0.3,
    tail: { y: 0.98, w: 0.22, h: 0.32 },
    head: { y: 0.82, w: 0.3, h: 0.14 },
    colours: ['#b3141c'],
    kmh: [62, 82],
  },
  mpv: {
    id: 'mpv',
    length: 4.95,
    width: 1.85,
    height: 1.92,
    body: [
      [0.03, 0.3],
      [0, 1.05],
      [0.08, 1.86],
      [3.6, 1.92],
      [4.35, 1.2],
      [4.9, 1.0],
      [4.95, 0.6],
      [4.9, 0.3],
    ],
    glass: [
      [0.1, 1.12],
      [0.14, 1.78],
      [3.55, 1.84],
      [4.25, 1.18],
    ],
    wheels: [1.0, 4.0],
    wheelR: 0.34,
    tail: { y: 1.1, w: 0.18, h: 0.55 },
    head: { y: 0.95, w: 0.36, h: 0.12 },
    colours: ['#0c0d10', '#e9e7e1', '#a7aaae'],
    kmh: [64, 88],
  },
  ev: {
    id: 'ev',
    length: 4.7,
    width: 1.85,
    height: 1.45,
    body: [
      [0.05, 0.32],
      [0, 0.85],
      [0.25, 1.0],
      [1.1, 1.42],
      [2.7, 1.45],
      [3.65, 1.0],
      [4.65, 0.8],
      [4.7, 0.45],
      [4.62, 0.32],
    ],
    glass: [
      [0.42, 1.01],
      [1.13, 1.38],
      [2.68, 1.41],
      [3.52, 1.01],
    ],
    wheels: [0.95, 3.75],
    wheelR: 0.33,
    tail: { y: 0.9, w: 0.75, h: 0.06 },
    head: { y: 0.72, w: 0.42, h: 0.05 },
    colours: ['#e8e8e6', '#6a6d72', '#16264d'],
    kmh: [66, 90],
  },
  van: {
    id: 'van',
    length: 4.7,
    width: 1.7,
    height: 1.98,
    body: [
      [0, 0.3],
      [0, 1.95],
      [3.95, 1.98],
      [4.55, 1.15],
      [4.7, 0.9],
      [4.7, 0.3],
    ],
    glass: [
      [3.0, 1.12],
      [3.0, 1.86],
      [3.9, 1.89],
      [4.48, 1.15],
    ],
    wheels: [0.8, 3.95],
    wheelR: 0.32,
    tail: { y: 0.85, w: 0.16, h: 0.42 },
    head: { y: 0.95, w: 0.3, h: 0.16 },
    colours: ['#ecebe7', '#b5b8bc'],
    kmh: [58, 78],
  },
  bus: {
    id: 'bus',
    length: 12,
    width: 2.5,
    height: 4.4,
    body: [
      [0, 0.38],
      [0, 4.3],
      [0.15, 4.4],
      [11.8, 4.4],
      [12, 4.2],
      [12, 0.38],
    ],
    glass: [],
    wheels: [2.6, 9.6],
    wheelR: 0.5,
    tail: { y: 0.95, w: 0.25, h: 0.45 },
    head: { y: 0.8, w: 0.35, h: 0.2 },
    colours: ['#1b2a4a'],
    kmh: [55, 70],
  },
};

export type Pieces = {
  body: BufferGeometry;
  glass: BufferGeometry;
  dark: BufferGeometry;
  tail: BufferGeometry;
  head: BufferGeometry;
  /** The plate and trim that don't take the body colour (silver roof, bus stripe, lamps' housings). */
  trim: BufferGeometry;
  /** Left and right indicator lamps (front and rear), apart so each side can blink. */
  indLeft: BufferGeometry;
  indRight: BufferGeometry;
  /** Only some models: the taxi's roof sign, the bus decks' glow, the police bar halves. */
  sign?: BufferGeometry;
  glow?: BufferGeometry;
  barBlue?: BufferGeometry;
  barRed?: BufferGeometry;
  /** Police flanks, with UVs for the chequer texture. */
  livery?: BufferGeometry;
};

/** A profile extruded across the width, centred, length along −Z. */
function extrude(profile: Profile, length: number, width: number): BufferGeometry {
  const shape = new Shape(profile.map(([x, y]) => ({ x, y }) as never));
  const g = new ExtrudeGeometry(shape, { depth: width, bevelEnabled: false });
  // x (from the rear) → −z (forward), extrusion z → x.
  g.rotateY(Math.PI / 2);
  g.translate(-width / 2, 0, length / 2);
  return g.toNonIndexed();
}

/**
 * Moves the glasshouse's corners just outside the body's sloping edges (rear window,
 * windscreen), so the tinted glass shows there instead of hiding inside the body.
 * Flat edges (the roof) are left alone, so the roof keeps the body colour.
 */
function outset(glass: Profile, body: Profile): Profile {
  const cx = body.reduce((a, [x]) => a + x, 0) / body.length;
  const cy = body.reduce((a, [, y]) => a + y, 0) / body.length;
  return glass.map(([gx, gy]) => {
    let best: [number, number] | null = null;
    let bestD = 0.15;
    for (let i = 0; i < body.length; i++) {
      const [ax, ay] = body[i];
      const [bx, by] = body[(i + 1) % body.length];
      const dx = bx - ax;
      const dy = by - ay;
      const len = Math.hypot(dx, dy);
      if (Math.abs(dy) < 0.3 * len) continue;
      // Outward normal: the one pointing away from the body's centre.
      let nx = dy / len;
      let ny = -dx / len;
      if ((ax - cx) * nx + (ay - cy) * ny < 0) {
        nx = -nx;
        ny = -ny;
      }
      const d = (ax - gx) * nx + (ay - gy) * ny;
      const along = ((gx - ax) * dx + (gy - ay) * dy) / (len * len);
      if (along < -0.1 || along > 1.1 || Math.abs(d) > bestD) continue;
      bestD = Math.abs(d);
      best = [gx + nx * (d + 0.015), gy + ny * (d + 0.015)];
    }
    return best ?? [gx, gy];
  });
}

function box(w: number, h: number, l: number, x: number, y: number, z: number): BufferGeometry {
  return new BoxGeometry(w, h, l).translate(x, y, z).toNonIndexed();
}

const merge = (parts: BufferGeometry[]) => {
  const plain = parts.map((p) => {
    const q = p.index ? p.toNonIndexed() : p;
    for (const name of Object.keys(q.attributes)) if (name !== 'position' && name !== 'normal') q.deleteAttribute(name);
    return q;
  });
  return mergeGeometries(plain)!;
};

/** Builds the pieces of one model (and the police variant's extras when asked). */
export function buildModel(spec: ModelSpec, police = false): Pieces {
  const { length: L, width: W } = spec;
  const rearZ = L / 2;
  const frontZ = -L / 2;
  const atZ = (fromRear: number) => rearZ - fromRear;

  const body: BufferGeometry[] = [extrude(spec.body, L, W)];
  const glass: BufferGeometry[] = [];
  const dark: BufferGeometry[] = [];
  const trim: BufferGeometry[] = [];
  const glow: BufferGeometry[] = [];

  if (spec.id === 'bus') {
    // Two decks of dark glass all round, and a windscreen.
    for (const [y0, y1] of [
      [1.25, 2.25],
      [2.75, 3.95],
    ]) {
      glass.push(box(W + 0.02, y1 - y0, L - 0.7, 0, (y0 + y1) / 2, 0.05));
      glow.push(box(W - 0.1, (y1 - y0) * 0.6, L - 1.2, 0, (y0 + y1) / 2 + 0.05, 0.05));
    }
    glass.push(box(W - 0.2, 1.4, 0.04, 0, 1.75, frontZ - 0.01));
    // The night livery: a pale band between the decks.
    trim.push(box(W + 0.03, 0.22, L - 0.2, 0, 2.48, 0));
    // The route display at the back: a dark amber panel (no route shown).
    glow.push(box(1.1, 0.25, 0.03, 0, 4.0, rearZ + 0.01));
  } else {
    const g = extrude(outset(spec.glass, spec.body), L, W + 0.02);
    glass.push(g);
    if (spec.id === 'van') {
      // Small rear door windows.
      glass.push(box(W - 0.3, 0.5, 0.03, 0, 1.55, rearZ + 0.005));
    }
  }

  // Wheels and the dark sills and bumpers.
  for (const wz of spec.wheels) {
    for (const side of [-1, 1]) {
      const wheel = new CylinderGeometry(spec.wheelR, spec.wheelR, 0.24, 14).rotateZ(Math.PI / 2).translate(side * (W / 2 - 0.1), spec.wheelR, atZ(wz));
      dark.push(wheel.toNonIndexed());
    }
  }
  dark.push(box(W + 0.01, 0.16, 0.12, 0, 0.42, rearZ + 0.02));
  dark.push(box(W + 0.01, 0.14, 0.12, 0, 0.38, frontZ - 0.02));

  // Plates: pale rear plate, nothing legible on it.
  trim.push(box(0.52, 0.12, 0.02, 0, 0.62, rearZ + 0.04));

  // Lamps at the rear and front corners, and the indicators beside them.
  const tail: BufferGeometry[] = [];
  const head: BufferGeometry[] = [];
  const indLeft: BufferGeometry[] = [];
  const indRight: BufferGeometry[] = [];
  const t = spec.tail;
  const h = spec.head;
  if (spec.id === 'ev') {
    // A light bar across the tail.
    tail.push(box(W * 0.85, t.h, 0.03, 0, t.y, rearZ + 0.02));
  } else {
    for (const side of [-1, 1]) tail.push(box(t.w, t.h, 0.03, side * (W / 2 - t.w / 2 - 0.03), t.y, rearZ + 0.02));
  }
  for (const side of [-1, 1]) {
    head.push(box(h.w, h.h, 0.03, side * (W / 2 - h.w / 2 - 0.06), h.y, frontZ - 0.02));
    const ind = side < 0 ? indLeft : indRight;
    ind.push(box(0.12, 0.07, 0.03, side * (W / 2 - 0.08), t.y - t.h / 2 - 0.08, rearZ + 0.025));
    ind.push(box(0.12, 0.06, 0.03, side * (W / 2 - 0.05), h.y + h.h / 2 + 0.05, frontZ - 0.025));
  }

  const pieces: Pieces = {
    body: merge(body),
    glass: merge(glass),
    dark: merge(dark),
    tail: merge(tail),
    head: merge(head),
    trim: merge(trim),
    indLeft: merge(indLeft),
    indRight: merge(indRight),
  };
  if (glow.length) pieces.glow = merge(glow);

  if (spec.id === 'taxi') {
    // Silver roof, and the lit roof sign.
    pieces.trim = merge([pieces.trim, box(W - 0.2, 0.03, 2.5, 0, 1.755, atZ(1.7))]);
    pieces.sign = box(0.55, 0.16, 0.22, 0, 1.86, atZ(2.1));
  }
  if (police) {
    pieces.barBlue = box(0.6, 0.12, 0.3, -0.31, 1.51, atZ(2.1));
    pieces.barRed = box(0.6, 0.12, 0.3, 0.31, 1.51, atZ(2.1));
    // Flank panels for the chequers, just proud of the body below the glass.
    const flank = (side: number) => {
      const g = new BoxGeometry(0.01, 0.34, L * 0.78);
      g.translate(side * (W / 2 + 0.006), 0.66, -0.05);
      return g;
    };
    // And a band across the tail, below the lamps.
    const tailBand = new BoxGeometry(W * 0.9, 0.2, 0.01).translate(0, 0.66, rearZ + 0.035);
    pieces.livery = mergeGeometries([flank(-1), flank(1), tailBand])!;
  }
  return pieces;
}

/** The police flanks: blue and fluorescent yellow-green chequers. */
export function policeLivery(): CanvasTexture {
  const c = document.createElement('canvas');
  c.width = 512;
  c.height = 64;
  const g = c.getContext('2d')!;
  for (let i = 0; i < 16; i++) {
    for (let j = 0; j < 2; j++) {
      g.fillStyle = (i + j) % 2 ? '#1d3fae' : '#c7f000';
      g.fillRect(i * 32, j * 32, 32, 32);
    }
  }
  const t = new CanvasTexture(c);
  t.colorSpace = SRGBColorSpace;
  return t;
}
