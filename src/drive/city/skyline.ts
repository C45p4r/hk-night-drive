/**
 * What lies beyond the road, built once per visit in the far frame (far.ts): +X
 * right, +Y up from the harbour, −Z the smoothed heading.
 *
 * - Central and Admiralty ahead, 3.3–5.6 km out: glass towers with lit crowns and
 *   a few much taller ones (plain, so not any real building), with the dark ridge
 *   of the Peak behind.
 * - Wan Chai and Causeway Bay ahead left, 1.3–3.2 km, mostly housing.
 * - The Kowloon hills and the tallest West Kowloon towers, far out ahead right
 *   (the shore itself stands still in the world, with real parallax: shore.ts).
 * - The sky dome and a dark harbour under it all.
 *
 * Azimuth is measured from straight ahead, positive to the right.
 */
import { Group, Matrix4, Mesh, MeshBasicNodeMaterial, PlaneGeometry, SphereGeometry, type BufferGeometry, type Material } from 'three/webgpu';
import { haze } from './sky';
import { vec3 } from 'three/tsl';
import { REFLECT } from '../look/wet';
import { noise1, rng, type Rng } from '../rng';
import { FACE } from './facade';
import { CENTRAL_KITS, CityWriter, FAR_KITS, pickKit, supertall, type Spec } from './kit';
import type { SignAtlas } from './signs';
import { skyMaterial } from './sky';

export type CityMaterials = { facade: Material; signs: Material; lights: Material };

const SKY_RADIUS = 10000;

/** A point at azimuth a (radians) and range d (m). */
const polar = (a: number, d: number) => [d * Math.sin(a), -d * Math.cos(a)] as const;

type District = {
  stream: string;
  count: number;
  azimuth: readonly [number, number];
  /** Range at an azimuth: nearest and furthest (m). */
  range: (a: number) => readonly [number, number];
  kits: Parameters<typeof pickKit>[1];
  lightSize: number;
  /** Chance of a big rooftop sign facing the harbour. */
  roofSigns: number;
  /** Above 1, buildings crowd toward the district's first azimuth. */
  bias?: number;
};

const DISTRICTS: readonly District[] = [
  { stream: 'central', count: 170, azimuth: [-0.58, 0.2], range: () => [2900, 5200], kits: CENTRAL_KITS, lightSize: 4.5, roofSigns: 0.05 },
  { stream: 'wan-chai', count: 120, azimuth: [-1.1, -0.38], range: () => [1300, 3200], kits: FAR_KITS, lightSize: 4, roofSigns: 0.06 },
];

function district(w: CityWriter, d: District) {
  const r = rng(d.stream);
  const m = new Matrix4();
  const turn = new Matrix4();
  for (let i = 0; i < d.count; i++) {
    // Denser toward the middle of the district.
    const t = d.bias ? r.float() ** d.bias : (r.float() + r.float()) / 2;
    const a = d.azimuth[0] + (d.azimuth[1] - d.azimuth[0]) * t;
    const [near, far] = d.range(a);
    const [x, z] = polar(a, r.range(near, far));
    w.frame(m.makeTranslation(x, 0, z).multiply(turn.makeRotationY(r.range(-0.4, 0.4))));
    const top = pickKit(r, d.kits)(w, r, { length: 60, signs: false, lightSize: d.lightSize });
    if (r.chance(d.roofSigns)) roofSign(w, r, x, z, top);
  }
}

/** A big rooftop sign on its frame, turned to face across the water toward the road. */
function roofSign(w: CityWriter, r: Rng, x: number, z: number, top: number) {
  const cell = w.atlas && r.pick(w.atlas.horizontal);
  if (!cell) return;
  const width = r.range(30, 55);
  const len = Math.hypot(x, z);
  w.frame(new Matrix4().makeTranslation(x, 0, z));
  w.sign(0, top + width / 8 + 3, 0, -x / len, -z / len, width, width / 4, cell, 0, 1.3);
}

/** The tallest towers: several in Central, a couple far out in West Kowloon. */
function peaks(w: CityWriter) {
  const r = rng('peaks');
  const m = new Matrix4();
  const spots = [
    ...Array.from({ length: 6 }, () => [r.range(-0.45, 0.1), r.range(3500, 5000), r.range(260, 400)]),
    ...Array.from({ length: 2 }, () => [r.range(0.16, 0.32), r.range(6000, 7000), r.range(300, 440)]),
  ];
  for (const [a, d, h] of spots) {
    const [x, z] = polar(a, d);
    w.frame(m.makeTranslation(x, 0, z).multiply(new Matrix4().makeRotationY(r.range(-0.5, 0.5))));
    supertall(w, r, h, 7);
  }
}

/** A dark hill ridge along an arc, as vertical walls facing the road (seen from the far side, they'd be culled). */
function ridge(w: CityWriter, stream: string, from: number, to: number, distance: number, height: (t: number) => number) {
  const n1 = noise1(`${stream}-shape`);
  const n2 = noise1(`${stream}-range`);
  const r = rng(stream);
  const s: Spec = { seed: r.int(0, 999), floorH: 3, bayW: 3, kind: FACE.blank, height: 600, crown: -1, lit: 0, tint: 0 };
  const steps = Math.ceil((to - from) / 0.02);
  w.frame(new Matrix4());
  let prev: readonly [number, number, number] | null = null;
  for (let i = 0; i <= steps; i++) {
    const t = i / steps;
    const a = from + (to - from) * t;
    const d = distance * (1 + 0.08 * n2(t * 3));
    const h = Math.max(30, height(t) * (0.8 + 0.25 * n1(t * 9) + 0.08 * n1(t * 31)));
    const [x, z] = polar(a, d);
    if (prev) w.wall(prev[0], prev[1], prev[2], x, z, h, s);
    prev = [x, z, h];
  }
}

export function buildSkyline(atlas: SignAtlas, materials: CityMaterials): Group {
  const far = new Group();
  far.name = 'city-far';
  far.matrixAutoUpdate = false;

  const sky = new Mesh(new SphereGeometry(SKY_RADIUS, 48, 24), skyMaterial());
  sky.name = 'sky';
  sky.frustumCulled = false;
  sky.renderOrder = -1;
  far.add(sky);

  // The harbour: dark water fading into the haze (mostly hidden by the parapet).
  const water = new MeshBasicNodeMaterial({ fog: false });
  water.colorNode = haze(vec3(0.004, 0.006, 0.012));
  const sea = new Mesh(new PlaneGeometry(SKY_RADIUS * 1.6, SKY_RADIUS * 1.6).rotateX(-Math.PI / 2), water);
  sea.name = 'harbour';
  sea.position.set(SKY_RADIUS * 0.8 + 40, -0.5, 0);
  far.add(sea);

  const w = new CityWriter(atlas);
  for (const d of DISTRICTS) district(w, d);
  peaks(w);
  // The Peak behind Central, highest toward the left; the Kowloon hills behind the far shore.
  ridge(w, 'peak-ridge', -0.95, 0.3, 7600, (t) => 260 + 300 * Math.sin(Math.min(1, t * 1.4) * Math.PI) ** 0.7);
  ridge(w, 'kowloon-hills', 0.25, 1.35, 9200, (t) => 280 + 230 * Math.sin(t * Math.PI));

  const built = w.build();
  const parts: [BufferGeometry | null, Material, string][] = [
    [built.facades, materials.facade, 'skyline'],
    [built.signs, materials.signs, 'skyline-signs'],
    [built.lights, materials.lights, 'skyline-lights'],
  ];
  for (const [geometry, material, name] of parts) {
    if (!geometry) continue;
    const mesh = new Mesh(geometry, material);
    mesh.name = name;
    mesh.layers.enable(REFLECT);
    far.add(mesh);
  }
  far.traverse((o) => {
    if (o === far) return;
    o.matrixAutoUpdate = false;
    o.updateMatrix();
  });
  return far;
}
