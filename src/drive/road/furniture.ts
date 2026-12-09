/**
 * Roadside furniture beyond the parapets and lamps (brief: Irregular roadside):
 *
 * - Noise barriers on the city side (left): stretches of transparent or solid grey
 *   panels 3–6 m tall on the parapet, some cantilevered over the road as a
 *   semi-enclosure, with the odd panel missing. The real corridor has them along
 *   North Point (a semi-enclosure about 500 m long, 6.9–9.5 m high, on the rebuilt
 *   westbound deck; docs/refs/README.md).
 * - Planter boxes along the parapet tops, in runs, some lush, some sparse.
 * - TD traffic CCTV on tall poles, about one a loop.
 *
 * Each has a base spacing, a seeded offset and a chance of being skipped; stretches
 * are seeded per loop, so every pass is different (CLAUDE.md non-negotiable 8).
 * Emergency telephones are left out until a photo of the IEC shows where they stand.
 */
import { boxAt, type Builder, type Section } from './builder';
import { placements, type Sequence } from './dressing';
import { edges, GANTRIES, LOOP, loopIndex, MARGIN, slipDrop } from './layout';
import type { RoadMaterial } from './materials';
import { rng } from '../rng';

type B = (m: RoadMaterial) => Builder;

const PARAPET_TOP = 1.1;
const STEP = 2;

const leftFoot = (s: number) => edges(s).left - MARGIN;
const rightFoot = (s: number) => edges(s).right + MARGIN;

export type Barrier = { from: number; to: number; height: number; transparent: boolean; cantilever: boolean };

/** Where nothing tall may stand on the left parapet: the journey time indicator's view (loop metres). */
const KEEP_CLEAR: readonly [number, number][] = [[380, 470]];

/** The noise barrier stretches of loop k (absolute metres), one or two a loop, never across a gantry's left post. */
export function barriersOfLoop(k: number): Barrier[] {
  if (k < 0) return [];
  const r = rng('noise-barrier', k);
  const out: Barrier[] = [];
  const count = r.chance(0.25) ? 0 : r.chance(0.5) ? 1 : 2;
  for (let i = 0; i < count; i++) {
    const length = r.range(140, 420);
    const start = r.range(0, LOOP - length);
    let from = k * LOOP + start;
    let to = from + length;
    // Stop short of the gantries and the indicator, so their posts and faces stay clear.
    const blocks = [...GANTRIES.map((g) => [g.s - 6, g.s + 6] as const), ...KEEP_CLEAR];
    for (const [a, c] of blocks) {
      const ga = k * LOOP + a;
      const gc = k * LOOP + c;
      if (ga < to && gc > from) {
        if (ga - from > to - gc) to = ga;
        else from = gc;
      }
    }
    if (to - from < 60) continue;
    const cantilever = r.chance(0.3);
    out.push({ from, to, height: cantilever ? r.range(5, 6) : r.range(3, 6), transparent: r.chance(0.6), cantilever });
  }
  return out;
}

const POSTS: Sequence = { stream: 'barrier-posts', spacing: 2.5, jitter: 0.05, skip: 0 };
const PLANTERS: Sequence = { stream: 'planters', spacing: 3.2, jitter: 0.3, skip: 0.12 };
const CCTV: Sequence = { stream: 'cctv', spacing: LOOP, jitter: 260, skip: 0.15 };

/** Barrier section above the parapet top, on its outer edge: up, then (cantilevered) leaning in over the road. */
function barrierSection(b: Barrier, s: number, inset: number): Section {
  const x = leftFoot(s) - 0.5 + inset;
  const y = slipDrop(s) + PARAPET_TOP;
  // Taper the ends over 4 m so a stretch starts and stops cleanly.
  const t = Math.min(1, (s - b.from) / 4, (b.to - s) / 4);
  const h = Math.max(0.05, b.height * Math.max(0, t));
  if (!b.cantilever) return [
    [x, y],
    [x, y + h],
  ];
  const lean = 2.2 * Math.max(0, t);
  return [
    [x, y],
    [x, y + h * 0.7],
    [x + lean * 0.55, y + h * 0.93],
    [x + lean, y + h],
  ];
}

export function buildFurniture(b: B, s0: number, s1: number) {
  // Noise barriers: panels, a steel post every 2.5 m, a top rail.
  for (let k = loopIndex(s0) - 1; k <= loopIndex(s1); k++) {
    for (const bar of barriersOfLoop(k)) {
      const a = Math.max(s0, bar.from);
      const c = Math.min(s1, bar.to);
      if (c <= a) continue;
      const r = rng('barrier-gaps', k);
      // The odd missing panel on transparent stretches.
      const gaps = bar.transparent ? Array.from({ length: 3 }, () => bar.from + r.range(0, bar.to - bar.from)) : [];
      const panel = bar.transparent ? 'acrylic' : 'barrier';
      let start = a;
      const cuts = gaps.filter((g) => g > a && g < c).sort((p, q) => p - q);
      for (const g of [...cuts, c]) {
        const end = g === c ? c : g - 1.25;
        if (end > start) b(panel).sweep(start, end, STEP, (s) => barrierSection(bar, s, 0));
        start = g + 1.25;
      }
      b('steel').sweep(a, c, STEP, (s) => {
        const sec = barrierSection(bar, s, 0.03);
        const [x, y] = sec[sec.length - 1];
        return [
          [x, y - 0.12],
          [x, y],
        ];
      });
      for (const { s } of placements(POSTS, a, c)) {
        const sec = barrierSection(bar, s, 0.04);
        for (let i = 0; i < sec.length - 1; i++) {
          const [x0, y0] = sec[i];
          const [x1, y1] = sec[i + 1];
          const len = Math.hypot(x1 - x0, y1 - y0);
          const lean = Math.atan2(x0 - x1, y1 - y0);
          b('steel').box(s, (x0 + x1) / 2, (y0 + y1) / 2, boxAt(0, 0, 0, 0.12, len, 0.12, lean));
        }
      }
    }
  }

  // Planter boxes on the parapet tops, in runs where a slow noise says so, shrubs of varied height.
  for (const [foot, base, outward, stream] of [
    [rightFoot, () => 0, 1, 'planters-right'],
    [leftFoot, slipDrop, -1, 'planters-left'],
  ] as const) {
    for (const { s, n } of placements({ ...PLANTERS, stream }, s0, s1)) {
      const run = rng(`${stream}-run`, Math.floor(n / 14));
      if (!run.chance(stream === 'planters-right' ? 0.55 : 0.3)) continue;
      // Not under a noise barrier.
      if (outward < 0 && barriersOfLoop(loopIndex(s)).some((bar) => s > bar.from - 2 && s < bar.to + 2)) continue;
      const r = rng(stream, n);
      const x = foot(s) + outward * 0.46;
      const y = base(s) + PARAPET_TOP;
      b('planter').box(s, x, y, boxAt(0, 0.17, 0, 0.42, 0.34, 2.6));
      const lush = run.float();
      const tufts = Math.round(2 + lush * 4);
      for (let i = 0; i < tufts; i++) {
        if (r.chance(0.2)) continue;
        const h = r.range(0.25, 0.4 + lush * 0.9);
        const w = r.range(0.3, 0.55);
        b('leaf').box(s + r.range(-1.1, 1.1), x + r.range(-0.08, 0.08), y + 0.3, boxAt(0, h / 2, 0, w, h, r.range(0.35, 0.8), r.range(-0.15, 0.15)));
      }
    }
  }

  // CCTV poles: a tall grey pole on the harbour-side parapet, a short arm, a camera housing.
  for (const { s } of placements(CCTV, s0, s1)) {
    if (GANTRIES.some((g) => Math.abs(((s % LOOP) + LOOP) % LOOP - g.s) < 25)) continue;
    const x = rightFoot(s) + 0.45;
    const y = PARAPET_TOP;
    const h = 10.5;
    b('steel').box(s, x, y, boxAt(0, h / 2, 0, 0.26, h, 0.26));
    b('steel').box(s, x, y, boxAt(-0.45, h - 0.2, 0, 0.9, 0.1, 0.1));
    b('dark').box(s, x, y, boxAt(-0.9, h - 0.45, 0.05, 0.28, 0.3, 0.5));
    b('steel').box(s, x, y, boxAt(-0.9, h - 0.25, 0, 0.12, 0.15, 0.12));
  }
}
