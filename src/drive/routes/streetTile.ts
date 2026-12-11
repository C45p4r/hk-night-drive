/**
 * One 100 m tile of a route's street (routes/street.ts), in the tile's local frame,
 * with the Corridor's own materials and baked lamp light (road/lamps.ts).
 *
 * Checkpoint 2 builds the bones: the carriageway at OSM's lane count, kerbs and
 * footpaths on the streets, parapets on the slip roads' decks, and street lamps.
 * Markings, signals, signs and the buildings come in checkpoint 3, from the TPDM and
 * street photos.
 *
 * Where a leg meets the Corridor it starts (or ends) on top of the Corridor's slip
 * road, which is still drawn there, so the leg's first (or last) OVERLAP metres are
 * left out.
 */
import type { Matrix4 } from 'three/webgpu';
import { TILE } from '../road/centreline';
import { boxAt, Builder, type Section } from '../road/builder';
import { placements, lampStyle, type Sequence } from '../road/dressing';
import { lampLight, type LampHead } from '../road/lamps';
import type { RoadMaterial } from '../road/materials';
import type { TileGeometry } from '../road/tile';
import type { StreetLine } from './street';

const STEP = 2;
/** Metres of a leg drawn by the Corridor's slip road instead (SPLIT.divergeTo to mergeFrom). */
export const OVERLAP = 30;
const KERB = 0.15;
const FOOTPATH = 3.2;
/** Ground beyond the footpath, until the buildings arrive (m). */
const VERGE = 14;
const DECK = 1.2;
const PARAPET_TOP = 1.1;
const CROSS_STEP = 1.5;
const LAMP = { height: 9, arm: 1.8 };

const lampSeq = (key: string): Sequence => ({ stream: `street-lamps-${key}`, spacing: 31, jitter: 4, skip: 0.05 });

/** Points across the carriageway, as many at both ends of a step as its middle needs. */
function across(hw: number, hwMid: number): Section {
  const n = Math.max(1, Math.ceil((2 * hwMid) / CROSS_STEP));
  const out: [number, number][] = [];
  for (let i = 0; i <= n; i++) out.push([-hw + (2 * hw * i) / n, 0]);
  return out;
}

type Post = { s: number; x: number; y: number; inward: number; sodium: boolean; out: boolean; lean: number };

function lampPosts(line: StreetLine, key: string, sA: number, sB: number, drawn: (s: number) => boolean): Post[] {
  const seq = lampSeq(key);
  const out: Post[] = [];
  for (const { s, n } of placements(seq, Math.max(0, sA), Math.min(line.length, sB))) {
    if (!drawn(s)) continue;
    const hw = line.halfWidth(s);
    const deck = line.surfaceAt(s) === 'deck';
    const style = lampStyle(seq, n);
    // Traffic keeps left: the lamps stand on the left, at the kerb or on the parapet.
    out.push({ s, x: -(hw + (deck ? 0.5 : 0.6)), y: deck ? PARAPET_TOP : KERB, inward: 1, ...style });
  }
  return out;
}

export function buildStreetTile(line: StreetLine, key: string, k: number, toLocal: Matrix4): TileGeometry {
  const s0 = k * TILE;
  const s1 = Math.min(line.length, s0 + TILE);
  if (s0 >= line.length) return {};
  const drawn = (s: number) => (line.which === 'there' ? s >= OVERLAP : s <= line.length - OVERLAP);
  const a = line.which === 'there' ? Math.max(s0, OVERLAP) : s0;
  const c = line.which === 'there' ? s1 : Math.min(s1, line.length - OVERLAP);

  const by: Partial<Record<RoadMaterial, Builder>> = {};
  const b = (m: RoadMaterial) => (by[m] ??= new Builder(toLocal, line));

  if (c > a) {
    // Carriageway.
    b('asphalt').sweep(a, c, STEP, (s, mid) => across(line.halfWidth(s), line.halfWidth(mid)));
    for (const side of [-1, 1] as const) {
      // Streets: kerb face, footpath, and the ground beyond; decks: parapet and fascia.
      b('concrete').sweep(a, c, STEP, (s, mid) => {
        const hw = line.halfWidth(s) * side;
        if (line.surfaceAt(mid) === 'deck') return [];
        return [
          [hw, 0],
          [hw, KERB],
          [hw + side * FOOTPATH, KERB],
        ];
      });
      b('dark').sweep(a, c, STEP, (s, mid) => {
        const hw = line.halfWidth(s) * side;
        if (line.surfaceAt(mid) === 'deck') return [];
        return [
          [hw + side * FOOTPATH, KERB],
          [hw + side * (FOOTPATH + VERGE), KERB],
        ];
      });
      b('concrete').sweep(a, c, STEP, (s, mid) => {
        const hw = line.halfWidth(s) * side;
        if (line.surfaceAt(mid) !== 'deck') return [];
        return [
          [hw + side * 0.4, 0],
          [hw + side * 0.45, 0.25],
          [hw + side * 0.7, 1.05],
          [hw + side * 0.75, PARAPET_TOP],
          [hw + side * 0.95, PARAPET_TOP],
          [hw + side * 0.95, -DECK],
          [-hw * 0.2, -DECK],
        ];
      });
    }
    // Deck edge between the carriageway and the parapets.
    b('asphalt').sweep(a, c, STEP, (s, mid) => {
      if (line.surfaceAt(mid) !== 'deck') return [];
      const hw = line.halfWidth(s);
      return [
        [-hw - 0.4, 0],
        [-hw, 0],
      ];
    });
    b('asphalt').sweep(a, c, STEP, (s, mid) => {
      if (line.surfaceAt(mid) !== 'deck') return [];
      const hw = line.halfWidth(s);
      return [
        [hw, 0],
        [hw + 0.4, 0],
      ];
    });
  }

  // Street lamps.
  for (const p of lampPosts(line, key, s0, s1, drawn)) {
    b('steel').box(p.s, p.x, p.y, boxAt(0, LAMP.height / 2, 0, 0.18, LAMP.height, 0.18, p.lean));
    b('steel').box(p.s, p.x, p.y, boxAt((p.inward * LAMP.arm) / 2, LAMP.height - 0.05, 0, LAMP.arm, 0.1, 0.1, p.lean));
    const head = p.out ? 'dark' : p.sodium ? 'sodium' : 'led';
    b(head).box(p.s, p.x, p.y, boxAt(p.inward * (LAMP.arm - 0.2), LAMP.height - 0.18, 0, 0.6, 0.12, 0.28, p.lean));
  }

  const heads: LampHead[] = lampPosts(line, key, s0 - 45, s1 + 45, drawn)
    .filter((p) => !p.out)
    .map((p) => {
      const f = line.frameAt(p.s);
      return {
        p: f.p.clone().addScaledVector(f.r, p.x + p.inward * (LAMP.arm - 0.2)).addScaledVector(f.u, p.y + LAMP.height - 0.3),
        up: f.u.clone(),
        sodium: p.sodium,
      };
    });
  const light = lampLight(heads);
  const out: TileGeometry = {};
  for (const [m, builder] of Object.entries(by) as [RoadMaterial, Builder][]) {
    const g = builder.build(m === 'sodium' || m === 'led' ? undefined : light);
    if (g) out[m] = g;
  }
  return out;
}
