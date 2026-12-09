/**
 * The Kowloon shore across the harbour, standing still in the world so it moves with
 * real parallax: the waterfront towers slide past faster than the city behind them,
 * and both far slower than the North Point blocks beside the road (brief: Parallax).
 *
 * It's built in chunks along the road, each building placed once at a point to the
 * right of the road: the harbour is 1.1–1.7 km wide (a slow seeded noise moves the
 * shoreline), then the city runs 2.5 km inland, densest on the waterfront. Lateral
 * offsets are taken across the far frame's smoothed heading (far.ts), not the road's
 * own, so the shore line stays smooth where the road wiggles; and no building is kept
 * if any road within 3 km would pass within a kilometre of it.
 *
 * Building local frame, as for the near blocks (kit.ts): +X toward the road, +Y up
 * from the shore (about sea level), −Z back along the road.
 */
import { Matrix4, Vector3 } from 'three/webgpu';
import { pointAt } from '../road/centreline';
import { noise1, rng, type Rng } from '../rng';
import { farFrame } from './far';
import { CityWriter, FAR_KITS, pickKit } from './kit';
import type { SignAtlas } from './signs';

export const SHORE_CHUNK = 400;

type Row = { stream: string; spacing: number; inland: readonly [number, number]; skip: number; roofSigns: number; lightSize: number };

/** Rows back from the shoreline: inland range (m), spacing along the road (m). */
const ROWS: readonly Row[] = [
  { stream: 'shore-0', spacing: 18, inland: [0, 160], skip: 0.1, roofSigns: 0.28, lightSize: 4 },
  { stream: 'shore-1', spacing: 24, inland: [160, 600], skip: 0.12, roofSigns: 0.12, lightSize: 4.5 },
  { stream: 'shore-2', spacing: 36, inland: [600, 1400], skip: 0.18, roofSigns: 0.05, lightSize: 5 },
  { stream: 'shore-3', spacing: 55, inland: [1400, 2500], skip: 0.25, roofSigns: 0, lightSize: 6 },
];

/** Harbour width (m) at road distance s: 1.1–1.7 km. */
const shoreNoise = noise1('shore-line');
export const harbourWidth = (s: number) => 1400 + 300 * shoreNoise(s / 2600);

/** Nothing within this of the road (m), checked this far along it (m). */
const CLEAR = 1000;
const LOOK = 3000;

const far = new Matrix4();
const p = new Vector3();
const q = new Vector3();
const right = new Vector3();
const up = new Vector3(0, 1, 0);
const toRoad = new Vector3();

function clearOfRoad(at: Vector3, s: number): boolean {
  for (let o = -LOOK; o <= LOOK; o += 100) {
    if (s + o < 0) continue;
    pointAt(s + o, 0, 0, q);
    const dx = q.x - at.x;
    const dz = q.z - at.z;
    if (dx * dx + dz * dz < CLEAR * CLEAR) return false;
  }
  return true;
}

/** A big sign on the roof, facing the road across the water. */
function roofSign(w: CityWriter, r: Rng, top: number) {
  const cell = w.atlas && r.pick(w.atlas.horizontal);
  if (!cell) return;
  const width = r.range(28, 50);
  w.sign(0, top + width / 8 + 3, 0, 1, 0, width, width / 4, cell, 0, 1.3);
}

/** The shore geometry for chunk k, in the chunk's local frame (`toLocal`: world → chunk). */
export function buildShoreChunk(k: number, toLocal: Matrix4, atlas: SignAtlas) {
  const w = new CityWriter(atlas);
  const from = k * SHORE_CHUNK;
  const to = from + SHORE_CHUNK;
  const world = new Matrix4();
  const local = new Matrix4();
  for (const row of ROWS) {
    for (let n = Math.floor(from / row.spacing); n * row.spacing < to; n++) {
      const r = rng(row.stream, n);
      const s = n * row.spacing + r.range(-0.3, 0.3) * row.spacing;
      if (s < from || s >= to || s < 0 || r.chance(row.skip)) continue;
      // Across the smoothed heading, at sea level.
      farFrame(s, far);
      right.setFromMatrixColumn(far, 0);
      const x = harbourWidth(s) + r.range(row.inland[0], row.inland[1]);
      p.setFromMatrixPosition(far).addScaledVector(right, x);
      if (!clearOfRoad(p, s)) continue;
      // +X toward the road, turned a little off square.
      toRoad.copy(right).negate().applyAxisAngle(up, r.range(-0.35, 0.35));
      const back = new Vector3().crossVectors(toRoad, up);
      world.makeBasis(toRoad, up, back).setPosition(p.x, p.y + 2, p.z);
      w.frame(local.multiplyMatrices(toLocal, world));
      const top = pickKit(r, FAR_KITS)(w, r, { length: Math.min(60, row.spacing * 0.8), signs: false, lightSize: row.lightSize });
      if (r.chance(row.roofSigns)) roofSign(w, r, top);
    }
  }
  return w.build();
}
