/**
 * The city beside the road: North Point and Quarry Bay crowding the left of the
 * westbound carriageway (the harbour is on the right). Built per road tile, in
 * rows back from the road, each row a global seeded sequence like the roadside
 * dressing, so blocks line up across tile joins, and every pass of the loop is a
 * different street (CLAUDE.md non-negotiable 8; brief: re-dressed per block).
 *
 * Buildings stand level (towers don't lean with the road's grade) on the ground
 * about ten metres below the deck, facing the road give or take a few degrees,
 * and none is placed where the road, its slip road or a later bend would run
 * through it.
 */
import { Matrix4, Vector3 } from 'three/webgpu';
import { frameAt, pointAt, TILE } from '../road/centreline';
import { rng } from '../rng';
import { DECK_HEIGHT } from './far';
import { CityWriter, NEAR_KITS, pickKit } from './kit';
import type { SignAtlas } from './signs';

type Row = {
  stream: string;
  /** Base spacing along the road (m). */
  spacing: number;
  /** Where the road-facing front stands, metres left of the reference line (a range). */
  front: readonly [number, number];
  skip: number;
  signs: boolean;
};

const ROWS: readonly Row[] = [
  { stream: 'city-row-0', spacing: 38, front: [34, 44], skip: 0.08, signs: true },
  { stream: 'city-row-1', spacing: 50, front: [76, 104], skip: 0.12, signs: true },
  { stream: 'city-row-2', spacing: 75, front: [140, 215], skip: 0.18, signs: false },
  { stream: 'city-row-3', spacing: 110, front: [270, 480], skip: 0.3, signs: false },
];

/** Spacing jitter, as a fraction of the spacing; the room per building follows from it. */
const JITTER = 0.08;
/** Nothing closer to the reference line than this (m): the lanes, slip road, lay-by and parapets lie within about 16 m. */
const CLEAR = 30;
/** Deepest a building reaches back from its front (m). */
const DEPTH = 48;
/** How far along the road to check that no bend runs into a building (m). */
const LOOK = 700;
/** Ground level below the deck (m). */
const GROUND = DECK_HEIGHT - 2;

const UP = new Vector3(0, 1, 0);
const v = new Vector3();
const fwd = new Vector3();
const right = new Vector3();
const back = new Vector3();

/** True if no point of the road within LOOK metres comes within CLEAR of the footprint. */
function clearOfRoad(world: Matrix4, s: number, halfLength: number): boolean {
  const inv = world.clone().invert();
  for (let q = Math.max(0, s - LOOK); q <= s + LOOK; q += 20) {
    pointAt(q, 0, 0, v).applyMatrix4(inv);
    const dx = Math.max(-DEPTH - v.x, 0, v.x);
    const dz = Math.max(-halfLength - v.z, 0, v.z - halfLength);
    if (dx * dx + dz * dz < CLEAR * CLEAR) return false;
  }
  return true;
}

/** The city geometry for road tile k, in the tile's local frame. */
export function buildCityTile(k: number, toLocal: Matrix4, atlas: SignAtlas) {
  const w = new CityWriter(atlas);
  const from = k * TILE;
  const to = from + TILE;
  const local = new Matrix4();
  const world = new Matrix4();

  for (const row of ROWS) {
    const room = row.spacing * (1 - 2 * JITTER) - 3;
    for (let n = Math.floor(from / row.spacing) - 1; n <= Math.ceil(to / row.spacing) + 1; n++) {
      const r = rng(row.stream, n);
      const s = n * row.spacing + r.range(-JITTER, JITTER) * row.spacing;
      if (s < from || s >= to || s < 0 || r.chance(row.skip)) continue;

      // A level frame at the plot, turned a few degrees off the road.
      const t = frameAt(s).t;
      const yaw = r.range(-0.08, 0.08);
      fwd.set(t.x, 0, t.z).normalize().applyAxisAngle(UP, yaw);
      right.crossVectors(fwd, UP);
      back.copy(fwd).negate();
      const front = -r.range(row.front[0], row.front[1]);
      const p = pointAt(s, front, 0, v);
      world.makeBasis(right, UP, back).setPosition(p.x, p.y - GROUND, p.z);
      if (!clearOfRoad(world, s, room / 2 + 2)) continue;

      w.frame(local.multiplyMatrices(toLocal, world));
      pickKit(r, NEAR_KITS)(w, r, { length: room, signs: row.signs, lightSize: 1.4 });
    }
  }
  return w.build();
}
