/**
 * The procedural city kit: Hong Kong building types made of boxes, written into
 * three merged geometries (facades, signs, aircraft lights) so a whole block of
 * city is three draw calls. Facade detail is all in the shader (facade.ts).
 *
 * Building local frame: +X right of the road (toward it, for the city on the
 * left), +Y up from the ground, −Z the direction of travel. The face toward the
 * road is the +X face; signs that project from it face +Z, toward the oncoming car.
 *
 * Types (brief: City kit, v1 mix): private towers on a podium, public housing slabs
 * and cross-shaped blocks, older composite buildings covered in signs, a hotel with
 * its name down one edge, and glass offices with lit crowns.
 */
import { BufferGeometry, Float32BufferAttribute, Matrix4, Vector3, type Color } from 'three/webgpu';
import type { Rng } from '../rng';
import { FACE, type FaceKind } from './facade';
import { SIGN_GLOW, type SignAtlas, type SignCell } from './signs';

/** What a facade face is like (see facade.ts `bld`, `bld2`). */
export type Spec = {
  seed: number;
  floorH: number;
  bayW: number;
  kind: FaceKind;
  height: number;
  /** Crown hue 0–1, or −1 for no crown. */
  crown: number;
  lit: number;
  tint: number;
};

/** A sign as a light source: centre, average colour (linear) and power (brightness × area). */
export type SignLight = { p: Vector3; color: Color; power: number };

/** Kinds for the +X, −X, +Z and −Z sides, when they differ from the spec's. */
type Sides = readonly [FaceKind, FaceKind, FaceKind, FaceKind];

const UP = new Vector3(0, 1, 0);

/** How far up a roof's texture coordinates start (m), out of reach of the street's glow. */
const ROOF_V = 60;

export class CityWriter {
  private fPos: number[] = [];
  private fUvm: number[] = [];
  private fBld: number[] = [];
  private fBld2: number[] = [];
  private sPos: number[] = [];
  private sUv: number[] = [];
  private sSgn: number[] = [];
  private lPos: number[] = [];
  private lBlink: number[] = [];
  /** Each sign's centre (output coordinates), colour and power, for the light it spills into the cabin. */
  readonly signLights: SignLight[] = [];
  private m = new Matrix4();
  private readonly v = new Vector3();
  private readonly t = new Vector3();
  private readonly c = new Vector3();
  private readonly n = new Vector3();

  constructor(readonly atlas: SignAtlas | null) {}

  /** Building local → output coordinates for what follows. */
  frame(m: Matrix4) {
    this.m.copy(m);
  }

  private put(out: number[], x: number, y: number, z: number) {
    this.v.set(x, y, z).applyMatrix4(this.m);
    out.push(this.v.x, this.v.y, this.v.z);
  }

  /** A face quad from corners (CCW seen from outside), with facade coordinates. */
  private face(p: readonly (readonly [number, number, number])[], uv: readonly (readonly [number, number])[], s: Spec, kind: FaceKind) {
    for (const i of [0, 1, 2, 0, 2, 3]) {
      this.put(this.fPos, p[i][0], p[i][1], p[i][2]);
      this.fUvm.push(uv[i][0], uv[i][1]);
      this.fBld.push(s.seed, s.floorH, s.bayW, kind);
      this.fBld2.push(s.height, s.crown, s.lit, s.tint);
    }
  }

  /** An axis-aligned box in the building frame; four sides and a roof. */
  box(x0: number, x1: number, y0: number, y1: number, z0: number, z1: number, s: Spec, sides?: Sides) {
    const [px, nx, pz, nz] = sides ?? [s.kind, s.kind, s.kind, s.kind];
    const dx = x1 - x0;
    const dz = z1 - z0;
    const side = (a: [number, number, number], b: [number, number, number], len: number, kind: FaceKind) =>
      this.face(
        [a, b, [b[0], y1, b[2]], [a[0], y1, a[2]]],
        [
          [0, y0],
          [len, y0],
          [len, y1],
          [0, y1],
        ],
        s,
        kind,
      );
    side([x1, y0, z1], [x1, y0, z0], dz, px);
    side([x0, y0, z0], [x0, y0, z1], dz, nx);
    side([x0, y0, z1], [x1, y0, z1], dx, pz);
    side([x1, y0, z0], [x0, y0, z0], dx, nz);
    this.face(
      [
        [x0, y1, z1],
        [x1, y1, z1],
        [x1, y1, z0],
        [x0, y1, z0],
      ],
      // A roof's v starts high above the street (ROOF_V), so the shader's warm glow from
      // the street lamps below (facade.ts) stays off it: seen from above (the drone shot)
      // a roof is dark, not lit like a wall's foot.
      [
        [0, y1 + ROOF_V],
        [dx, y1 + ROOF_V],
        [dx, y1 + ROOF_V + dz],
        [0, y1 + ROOF_V + dz],
      ],
      s,
      FACE.blank,
    );
  }

  /**
   * A free-standing wall from ground at (ax, az) to (bx, bz), ah and bh tall, facing
   * whoever sees a on the left and b on the right (the hill ridges).
   */
  wall(ax: number, az: number, ah: number, bx: number, bz: number, bh: number, s: Spec) {
    const len = Math.hypot(bx - ax, bz - az);
    this.face(
      [
        [ax, 0, az],
        [bx, 0, bz],
        [bx, bh, bz],
        [ax, ah, az],
      ],
      [
        [0, 0],
        [len, 0],
        [len, bh],
        [0, ah],
      ],
      s,
      FACE.blank,
    );
  }

  /** A sign facing local direction (nx, nz), centred at (x, y, z), w wide and h tall. */
  sign(x: number, y: number, z: number, nx: number, nz: number, w: number, h: number, cell: SignCell, flicker = 0, glow = 1) {
    this.n.set(nx, 0, nz).normalize();
    this.t.crossVectors(UP, this.n).multiplyScalar(w / 2);
    this.c.set(x, y, z);
    const hy = h / 2;
    const corners = [
      [-1, -1, cell.u0, cell.v0],
      [1, -1, cell.u1, cell.v0],
      [1, 1, cell.u1, cell.v1],
      [-1, 1, cell.u0, cell.v1],
    ] as const;
    const brightness = SIGN_GLOW[cell.style] * glow;
    this.signLights.push({ p: this.c.clone().applyMatrix4(this.m), color: cell.color, power: brightness * w * h });
    for (const i of [0, 1, 2, 0, 2, 3]) {
      const [a, b, u, v] = corners[i];
      this.put(this.sPos, this.c.x + this.t.x * a, this.c.y + hy * b, this.c.z + this.t.z * a);
      this.sUv.push(u, v);
      this.sSgn.push(brightness, flicker);
    }
  }

  /** A red aircraft warning light: a small cube; `phase` < 0 is steady, otherwise it blinks. */
  light(x: number, y: number, z: number, size: number, phase: number) {
    const h = size / 2;
    const p = (a: number, b: number, c: number) => [x + a * h, y + b * h, z + c * h] as const;
    const quads = [
      [p(1, -1, 1), p(1, -1, -1), p(1, 1, -1), p(1, 1, 1)],
      [p(-1, -1, -1), p(-1, -1, 1), p(-1, 1, 1), p(-1, 1, -1)],
      [p(-1, -1, 1), p(1, -1, 1), p(1, 1, 1), p(-1, 1, 1)],
      [p(1, -1, -1), p(-1, -1, -1), p(-1, 1, -1), p(1, 1, -1)],
      [p(-1, 1, 1), p(1, 1, 1), p(1, 1, -1), p(-1, 1, -1)],
    ];
    for (const q of quads) {
      for (const i of [0, 1, 2, 0, 2, 3]) {
        this.put(this.lPos, q[i][0], q[i][1], q[i][2]);
        this.lBlink.push(phase);
      }
    }
  }

  build() {
    const geo = (pos: number[], extra: [string, number[], number][]) => {
      if (!pos.length) return null;
      const g = new BufferGeometry();
      g.setAttribute('position', new Float32BufferAttribute(pos, 3));
      for (const [name, data, size] of extra) g.setAttribute(name, new Float32BufferAttribute(data, size));
      g.computeBoundingSphere();
      return g;
    };
    return {
      facades: geo(this.fPos, [
        ['uvm', this.fUvm, 2],
        ['bld', this.fBld, 4],
        ['bld2', this.fBld2, 4],
      ]),
      signs: geo(this.sPos, [
        ['uv', this.sUv, 2],
        ['sgn', this.sSgn, 2],
      ]),
      lights: geo(this.lPos, [['blink', this.lBlink, 1]]),
      signLights: this.signLights,
    };
  }
}

export type BuildOptions = {
  /** Room along the road (local Z) for the building. */
  length: number;
  /** Signs on it (only the blocks near the road get them). */
  signs: boolean;
  /** Warning-light size: bigger far away, so they still read as a point of light. */
  lightSize: number;
};

/** Writes one building; returns its roof height. */
export type Kit = (w: CityWriter, r: Rng, o: BuildOptions) => number;

const spec = (r: Rng, kind: FaceKind, floorH: number, bayW: number, height: number, lit: number, crown = -1): Spec => ({
  seed: r.int(0, 999),
  floorH,
  bayW,
  kind,
  height,
  crown,
  lit,
  tint: r.float(),
});

/** Warning lights on a roof's corners, if the building is tall enough to need them. */
function roofLights(w: CityWriter, r: Rng, top: number, x0: number, x1: number, z0: number, z1: number, size: number) {
  if (top < 90 || r.chance(0.45)) return;
  const phase = r.chance(0.6) ? r.float() : -1;
  for (const [x, z] of [
    [x0, z0],
    [x1, z0],
    [x0, z1],
    [x1, z1],
  ]) {
    w.light(x, top + size, z, size, phase);
  }
}

function pickCell(w: CityWriter, r: Rng, kind: 'vertical' | 'horizontal' | 'estate'): SignCell | null {
  const list = w.atlas?.[kind];
  return list?.length ? r.pick(list) : null;
}

const flickerOf = (r: Rng) => (r.chance(0.08) ? r.range(0.1, 1) : 0);

/** Projecting vertical signs down the road-facing front, facing the oncoming car. */
function projectingSigns(w: CityWriter, r: Rng, front: number, z0: number, z1: number, yMin: number, yMax: number, count: number) {
  for (let i = 0; i < count; i++) {
    const cell = pickCell(w, r, 'vertical');
    if (!cell) return;
    const h = r.range(5, 11);
    const sw = h / 4;
    const y = r.range(yMin + h / 2, Math.max(yMin + h / 2, yMax - h / 2));
    const z = r.range(z0 + 1, z1 - 1);
    w.sign(front + sw / 2 + 0.6, y, z, 0, 1, sw, h, cell, flickerOf(r));
  }
}

/** Flat light boxes on the road-facing front. */
function flatSigns(w: CityWriter, r: Rng, front: number, z0: number, z1: number, yMin: number, yMax: number, count: number) {
  for (let i = 0; i < count; i++) {
    const cell = pickCell(w, r, 'horizontal');
    if (!cell) return;
    const sw = Math.min(z1 - z0 - 1, r.range(6, 14));
    const h = sw / 4;
    const y = r.range(yMin + h / 2, Math.max(yMin + h / 2, yMax - h / 2));
    const z = r.range(z0 + sw / 2, Math.max(z0 + sw / 2, z1 - sw / 2));
    w.sign(front + 0.15, y, z, 1, 0, sw, h, cell, flickerOf(r));
  }
}

/** A private residential tower (or two) on a podium (type 6). */
const podiumTower: Kit = (w, r, o) => {
  const len = Math.min(o.length, r.range(28, 46));
  const depth = r.range(24, 36);
  const podH = r.int(3, 6) * 4.5;
  const z0 = -len / 2;
  const z1 = len / 2;
  w.box(-depth, 0, 0, podH, z0, z1, spec(r, FACE.podium, 4.5, 6, podH, 0.5));
  const twin = len > 38 && r.chance(0.5);
  const tw = twin ? len / 2 - 3 : r.range(20, Math.min(28, len));
  const td = r.range(18, Math.min(26, depth));
  const towers = twin ? [z0 + tw / 2 + 1, z1 - tw / 2 - 1] : [r.range(z0 + tw / 2, z1 - tw / 2)];
  let highest = podH;
  for (const zc of towers) {
    const floors = r.int(28, 52);
    const top = podH + floors * 2.95;
    const s = spec(r, FACE.residential, 2.95, 2.6, top, r.range(0.25, 0.5));
    const x0 = -depth / 2 - td / 2;
    w.box(x0, x0 + td, podH, top, zc - tw / 2, zc + tw / 2, s);
    w.box(x0 + td * 0.3, x0 + td * 0.7, top, top + 5, zc - tw * 0.2, zc + tw * 0.2, { ...s, kind: FACE.blank });
    roofLights(w, r, top + 5, x0 + td * 0.3, x0 + td * 0.7, zc - tw * 0.2, zc + tw * 0.2, o.lightSize);
    highest = Math.max(highest, top + 5);
  }
  if (o.signs) {
    flatSigns(w, r, 0, z0, z1, Math.max(10, podH * 0.4), podH + 2, r.int(1, 3));
    projectingSigns(w, r, 0, z0, z1, 10, podH + 10, r.int(1, 3));
  }
  return highest;
};

/** A public housing slab (type 4): corridor lights on one long side, the estate's name on the end wall. */
const housingSlab: Kit = (w, r, o) => {
  const len = Math.min(o.length, r.range(50, 85));
  const depth = r.range(11, 14);
  const floors = r.int(24, 40);
  const top = floors * 2.8;
  const s = spec(r, FACE.housing, 2.8, 3.2, top, r.range(0.5, 0.75));
  const corridorFront = r.chance(0.5);
  const sides: Sides = corridorFront ? [FACE.corridor, FACE.housing, FACE.blank, FACE.blank] : [FACE.housing, FACE.corridor, FACE.blank, FACE.blank];
  const x0 = -depth - r.range(0, 8);
  w.box(x0, x0 + depth, 0, top, -len / 2, len / 2, s, sides);
  w.box(x0 + 2, x0 + depth - 2, top, top + 4, -len / 2 + 4, -len / 2 + 12, { ...s, kind: FACE.blank });
  roofLights(w, r, top + 4, x0 + 2, x0 + depth - 2, -len / 2 + 4, -len / 2 + 12, o.lightSize);
  // The estate's name, high on the end wall that faces the oncoming car.
  const name = pickCell(w, r, 'estate');
  if (name) w.sign(x0 + depth / 2, top - 6, len / 2 + 0.2, 0, 1, depth * 0.9, depth * 0.9 * 0.25, name, 0, 1.2);
  return top + 4;
};

/** A cross-shaped housing tower (type 5): four wings. */
const crossTower: Kit = (w, r, o) => {
  const span = Math.min(o.length, r.range(28, 36));
  const wing = r.range(9, 12);
  const floors = r.int(30, 40);
  const top = floors * 2.8;
  const s = spec(r, FACE.housing, 2.8, 3, top, r.range(0.45, 0.7));
  const xc = -span / 2 - r.range(0, 10);
  w.box(xc - span / 2, xc + span / 2, 0, top, -wing / 2, wing / 2, s);
  w.box(xc - wing / 2, xc + wing / 2, 0, top, -span / 2, span / 2, s);
  w.box(xc - 4, xc + 4, top, top + 6, -4, 4, { ...s, kind: FACE.blank });
  roofLights(w, r, top + 6, xc - 4, xc + 4, -4, 4, o.lightSize);
  return top + 6;
};

/** An older composite building on a main road (type 3), stacked with signs, often one on the roof. */
const composite: Kit = (w, r, o) => {
  const len = Math.min(o.length, r.range(15, 28));
  const depth = r.range(15, 22);
  const floors = r.int(10, 24);
  const top = floors * 3.2;
  w.box(-depth, 0, 0, top, -len / 2, len / 2, spec(r, FACE.composite, 3.2, 2.4, top, r.range(0.25, 0.5)));
  if (!o.signs) return top;
  projectingSigns(w, r, 0, -len / 2, len / 2, 10, Math.min(top, 52), r.int(3, 7));
  flatSigns(w, r, 0, -len / 2, len / 2, 10, Math.min(top, 36), r.int(2, 4));
  if (r.chance(0.55)) {
    // A rooftop sign on a frame, turned a little toward the oncoming traffic.
    const cell = pickCell(w, r, 'horizontal');
    if (cell) {
      const sw = Math.min(len * 1.1, r.range(12, 22));
      const a = r.range(0.25, 0.6);
      w.box(-depth / 2 - 0.3, -depth / 2 + 0.3, top, top + 2, -sw / 3, sw / 3, spec(r, FACE.blank, 3, 3, top + 2, 0));
      w.sign(-depth / 2, top + 2 + sw / 8, 0, Math.cos(a), Math.sin(a), sw, sw / 4, cell, flickerOf(r), 1.15);
    }
  }
  return top;
};

/** A hotel tower (type 10), its name in neon down the road-facing edge. */
const hotel: Kit = (w, r, o) => {
  const len = Math.min(o.length, r.range(26, 36));
  const depth = r.range(16, 20);
  const floors = r.int(24, 36);
  const top = floors * 3.1;
  w.box(-depth, 0, 0, top, -len / 2, len / 2, { ...spec(r, FACE.residential, 3.1, 3.6, top, r.range(0.5, 0.7)), tint: 0.2 });
  roofLights(w, r, top, -depth, 0, -len / 2, len / 2, o.lightSize);
  const cell = pickCell(w, r, 'vertical');
  if (cell && o.signs) {
    const h = Math.min(top * 0.35, 28);
    w.sign(0.2, top - h / 2 - 3, len / 2 - h / 8 - 1, 1, 0, h / 4, h, cell, 0, 1.2);
  }
  return top;
};

/** A glass office tower (type 7) with a setback and, often, a lit crown. */
const office: Kit = (w, r, o) => {
  const len = Math.min(o.length, r.range(28, 40));
  const depth = r.range(26, 36);
  const floors = r.int(22, 42);
  const top = floors * 4;
  const crown = r.chance(0.35) ? r.float() : -1;
  const s = spec(r, FACE.office, 4, 1.5, top, r.range(0.3, 0.55), crown);
  const step = Math.round(floors * r.range(0.55, 0.75)) * 4;
  w.box(-depth, 0, 0, step, -len / 2, len / 2, { ...s, crown: -1 });
  w.box(-depth + 3, -3, step, top, -len / 2 + 3, len / 2 - 3, s);
  roofLights(w, r, top, -depth + 3, -3, -len / 2 + 3, len / 2 - 3, o.lightSize);
  return top;
};

/** An LED-screen tower (type 8, as seen across the harbour): the whole facade a slow light show. */
const ledTower: Kit = (w, r, o) => {
  const len = Math.min(o.length, r.range(30, 45));
  const depth = r.range(25, 35);
  const top = r.int(30, 50) * 4;
  w.box(-depth, 0, 0, top, -len / 2, len / 2, spec(r, FACE.led, 4, 1.5, top, 0));
  roofLights(w, r, top, -depth, 0, -len / 2, len / 2, o.lightSize);
  return top;
};

/** Weighted building types near the road (North Point and Quarry Bay). */
export const NEAR_KITS: readonly (readonly [Kit, number])[] = [
  [podiumTower, 3],
  [composite, 3],
  [housingSlab, 1.2],
  [crossTower, 1.2],
  [hotel, 0.5],
  [office, 0.8],
];

/** Across the harbour and in the far skyline: towers, offices with crowns, the odd LED facade. */
export const FAR_KITS: readonly (readonly [Kit, number])[] = [
  [podiumTower, 3],
  [office, 3],
  [crossTower, 1],
  [housingSlab, 0.8],
  [ledTower, 0.1],
];

export const CENTRAL_KITS: readonly (readonly [Kit, number])[] = [
  [office, 5],
  [podiumTower, 2],
  [ledTower, 0.15],
];

export function pickKit(r: Rng, kits: readonly (readonly [Kit, number])[]): Kit {
  const total = kits.reduce((a, [, wt]) => a + wt, 0);
  let x = r.float() * total;
  for (const [kit, wt] of kits) {
    x -= wt;
    if (x <= 0) return kit;
  }
  return kits[kits.length - 1][0];
}

/** A tall, plain tower for the far skyline's peaks (no real building's shape). */
export function supertall(w: CityWriter, r: Rng, height: number, lightSize: number) {
  const base = r.range(45, 60);
  const crown = r.chance(0.7) ? r.float() : -1;
  const s = spec(r, FACE.office, 4.2, 1.5, height, r.range(0.35, 0.55), crown);
  const tiers = r.int(2, 4);
  let y = 0;
  let half = base / 2;
  for (let i = 0; i < tiers; i++) {
    const top = i === tiers - 1 ? height : y + (height - y) * r.range(0.45, 0.65);
    w.box(-half, half, y, top, -half, half, { ...s, height, crown: i === tiers - 1 ? crown : -1 });
    y = top;
    half *= r.range(0.72, 0.88);
  }
  // A mast with its warning light.
  w.box(-1.5, 1.5, y, y + height * 0.06, -1.5, 1.5, { ...s, kind: FACE.blank });
  w.light(0, y + height * 0.06 + lightSize, 0, lightSize, r.float());
}
