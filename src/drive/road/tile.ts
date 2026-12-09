/**
 * One 100 m road tile: decks, gore, lay-by, parapets with drainage slots, markings,
 * expansion joints and lamp posts, built in the tile's local frame.
 */
import type { BufferGeometry, Matrix4 } from 'three/webgpu';
import { frameAt, TILE } from './centreline';
import { boxAt, Builder, type Section } from './builder';
import { lampLight, type LampHead } from './lamps';
import { DRAINS, JOINTS, LAMPS_LEFT, LAMPS_RIGHT, lampStyle, placements, type LampStyle, type Sequence } from './dressing';
import { edges, LANE, laneCentre, LANES, laybyWidth, LOOP, MARGIN, MARKING, SLIP_LANES, slipDrop, slipLine, slipShift, SPLIT } from './layout';
import type { RoadMaterial } from './materials';
import type { Post } from '../signs/roadside';
import { buildFurniture } from './furniture';

const STEP = 2;
const DECK = 1.2;
const LIFT = 0.012;
/** Marginal strip on the gore side of each deck once they've separated. */
const GORE_MARGIN = 0.6;
/** Widest gap between deck vertices across the road, so baked lamp pools stay round. */
const DECK_CROSS_STEP = 1.5;

/** Parapet section from its road-side foot, going outward over the top and down the deck fascia. */
const PARAPET: Section = [
  [0, 0],
  [0.08, 0.25],
  [0.33, 1.05],
  [0.36, 1.1],
  [0.55, 1.1],
  [0.55, -DECK - 0.1],
  [-0.4, -DECK - 0.1],
];
const PARAPET_TOP = 1.1;
/** How many PARAPET points are above the deck. */
const PARAPET_ABOVE = 5;

function joined(s: number) {
  return edges(s).separation < SPLIT.goreDeck;
}

/** Deck surfaces at s, as sections. Joined: one deck across the gore. Split: slip deck, main deck. */
function decks(s: number, mid: number, dy = 0): Section[] {
  const e = edges(s);
  const d = slipDrop(s);
  if (joined(mid)) {
    return [
      [
        [e.left - MARGIN, d + dy],
        [e.slipRight, d + dy],
        [0, dy],
        [e.right + MARGIN, dy],
      ],
    ];
  }
  return [
    [
      [e.left - MARGIN, d + dy],
      [e.slipRight + GORE_MARGIN, d + dy],
    ],
    [
      [-GORE_MARGIN, dy],
      [e.right + MARGIN, dy],
    ],
  ];
}

/**
 * Extra points across a deck section, so the baked lamp light has vertices to land
 * on. Each gap is split by the count `mid` (the step's midpoint section) needs, so
 * both ends of a step get the same number of points.
 */
function densify(sec: Section, mid: Section): Section {
  if (sec.length !== mid.length) return sec;
  const out: [number, number][] = [];
  for (let i = 0; i < sec.length - 1; i++) {
    const parts = Math.max(1, Math.ceil(Math.abs(mid[i + 1][0] - mid[i][0]) / DECK_CROSS_STEP));
    for (let j = 0; j < parts; j++) {
      const t = j / parts;
      out.push([sec[i][0] + (sec[i + 1][0] - sec[i][0]) * t, sec[i][1] + (sec[i + 1][1] - sec[i][1]) * t]);
    }
  }
  out.push([sec[sec.length - 1][0], sec[sec.length - 1][1]]);
  return out;
}

type Parapet = { foot: (s: number) => number; base: (s: number) => number; outward: 1 | -1; onlySplit: boolean };

const PARAPETS: Parapet[] = [
  { foot: (s) => edges(s).right + MARGIN, base: () => 0, outward: 1, onlySplit: false },
  { foot: (s) => edges(s).left - MARGIN, base: (s) => slipDrop(s), outward: -1, onlySplit: false },
  { foot: () => -GORE_MARGIN, base: () => 0, outward: -1, onlySplit: true },
  { foot: (s) => edges(s).slipRight + GORE_MARGIN, base: (s) => slipDrop(s), outward: 1, onlySplit: true },
];

function parapetSection(p: Parapet, s: number): Section {
  const foot = p.foot(s);
  const base = p.base(s);
  return PARAPET.map(([a, y]) => [foot + p.outward * a, base + y] as const);
}

const LAMP = { height: 9, arm: 2.4 };

type LampPost = { s: number; x: number; y: number; inward: number; style: LampStyle };

/** Lamp posts on the outer parapets within [sA, sB), arms reaching over the road. */
function lampPosts(sA: number, sB: number): LampPost[] {
  const out: LampPost[] = [];
  for (const [p, seq] of [
    [PARAPETS[0], LAMPS_RIGHT],
    [PARAPETS[1], LAMPS_LEFT],
  ] as [Parapet, Sequence][]) {
    for (const { s, n } of placements(seq, sA, sB)) {
      out.push({ s, x: p.foot(s) + p.outward * 0.3, y: p.base(s) + PARAPET_TOP, inward: -p.outward, style: lampStyle(seq, n) });
    }
  }
  return out;
}

/** Where each lit head's light leaves it (for baking, and for the light spilling into the cabin), lamps within [s0 − 45, s1 + 45). */
export function lampHeads(s0: number, s1: number): LampHead[] {
  return lampPosts(s0 - 45, s1 + 45)
    .filter((l) => !l.style.out)
    .map((l) => {
      const f = frameAt(l.s);
      const p = f.p
        .clone()
        .addScaledVector(f.r, l.x + l.inward * (LAMP.arm - 0.2))
        .addScaledVector(f.u, l.y + LAMP.height - 0.3);
      return { p, up: f.u.clone(), sodium: l.style.sodium };
    });
}

/** A painted line centred on x(s), of width w, at height y(s). */
function line(b: Builder, sA: number, sB: number, x: (s: number) => number, y: (s: number) => number, w: number) {
  b.sweep(sA, sB, STEP, (s) => [
    [x(s) - w / 2, y(s) + LIFT],
    [x(s) + w / 2, y(s) + LIFT],
  ]);
}

type Broken = { mark: number; gap: number; width: number };
const LANE_LINE: Broken = { mark: MARKING.laneMark, gap: MARKING.laneGap, width: MARKING.laneWidth };
const DROP_LINE: Broken = { mark: MARKING.dropMark, gap: MARKING.dropGap, width: MARKING.dropWidth };
const BAY_LINE: Broken = { mark: MARKING.bayMark, gap: MARKING.bayGap, width: MARKING.bayWidth };

/** Broken line dashes overlapping [sA, sB), on a global rhythm so they continue across tiles. */
function dashes(b: Builder, sA: number, sB: number, x: (s: number) => number, y: (s: number) => number, style: Broken, keep: (s: number) => boolean) {
  const cycle = style.mark + style.gap;
  for (let n = Math.floor(sA / cycle) - 1; n * cycle < sB; n++) {
    const a = Math.max(sA, n * cycle);
    const c = Math.min(sB, n * cycle + style.mark);
    if (c <= a || !keep((a + c) / 2)) continue;
    line(b, a, c, x, y, style.width);
  }
}

/** Split a range into the parts where `test` holds, sampled every metre. */
function spans(sA: number, sB: number, test: (s: number) => boolean): [number, number][] {
  const out: [number, number][] = [];
  let start: number | null = null;
  for (let s = sA; s <= sB; s += 1) {
    const ok = s < sB && test(s + 0.5);
    if (ok && start === null) start = s;
    if (!ok && start !== null) {
      out.push([start, Math.min(sB, s)]);
      start = null;
    }
  }
  return out;
}

export type TileGeometry = Partial<Record<RoadMaterial, BufferGeometry>>;

export function buildTile(k: number, toLocal: Matrix4, posts: readonly Post[] = []): TileGeometry {
  const s0 = k * TILE;
  const s1 = s0 + TILE;
  const by: Partial<Record<RoadMaterial, Builder>> = {};
  const b = (m: RoadMaterial) => (by[m] ??= new Builder(toLocal));

  // Decks and their undersides.
  for (const [i, dy] of [
    [0, 0],
    [1, -DECK],
  ] as const) {
    const mat = i === 0 ? 'asphalt' : 'deckUnder';
    for (const which of [0, 1]) {
      b(mat).sweep(s0, s1, STEP, (s, mid) => {
        const sec = decks(s, mid, dy)[which];
        return sec ? densify(sec, decks(mid, mid, dy)[which]) : [];
      });
    }
  }

  // Parapets: the outer pair always, the gore pair once the decks have separated.
  for (const p of PARAPETS) {
    const ranges = p.onlySplit ? spans(s0, s1, (s) => !joined(s)) : [[s0, s1] as [number, number]];
    for (const [a, c] of ranges) {
      // Above the deck, and the fascia down its outer side (apart, so the wet-road
      // reflection can leave out everything below the road surface).
      b('concrete').sweep(a, c, STEP, (s) => parapetSection(p, s).slice(0, PARAPET_ABOVE));
      b('fascia').sweep(a, c, STEP, (s) => parapetSection(p, s).slice(PARAPET_ABOVE - 1));
    }
  }

  // Drainage slots at the foot of the outer parapets.
  for (const [p, seq] of [
    [PARAPETS[0], DRAINS],
    [PARAPETS[1], { ...DRAINS, stream: 'drains-left' }],
  ] as const) {
    for (const { s } of placements(seq, s0, s1)) {
      b('dark').box(s, p.foot(s) + p.outward * 0.03, p.base(s), boxAt(0, 0.05, 0, 0.08, 0.1, 0.4));
    }
  }

  // Edge lines.
  const yMain = () => 0;
  line(b('marking'), s0, s1, (s) => edges(s).right + MARKING.edgeWidth / 2, yMain, MARKING.edgeWidth);
  line(b('marking'), s0, s1, (s) => edges(s).left - MARKING.edgeWidth / 2, slipDrop, MARKING.edgeWidth);

  // The lay-by's mouth, along lane 1's own edge (the edge line above follows the bay).
  dashes(
    b('marking'),
    s0,
    s1,
    (s) => edges(s).laneLeft - MARKING.bayWidth / 2,
    slipDrop,
    BAY_LINE,
    (s) => laybyWidth(s) > 0.3,
  );

  // Lane lines between the slip road's lanes (they move with it), and between the mainline's.
  for (let lane = 1; lane < SLIP_LANES; lane++) {
    const x = (s: number) => laneCentre(lane) + LANE / 2 + slipShift(s);
    dashes(b('marking'), s0, s1, x, slipDrop, LANE_LINE, () => true);
  }
  for (let lane = SLIP_LANES + 1; lane < LANES; lane++) {
    dashes(
      b('marking'),
      s0,
      s1,
      () => laneCentre(lane) + LANE / 2,
      yMain,
      LANE_LINE,
      () => true,
    );
  }

  // Exit lane / mainline: lane line, then the lane-drop line up to the gantry, double
  // white lines from the gantry to the split, the chevron outline (or each deck's
  // edge line once they've parted), then warning lines after the rejoin.
  const together = (s: number) => edges(s).separation < 0.01;
  const where = (kind: ReturnType<typeof slipLine>) => (s: number) => together(s) && slipLine(s) === kind;
  dashes(b('marking'), s0, s1, () => 0, yMain, LANE_LINE, where('lane'));
  dashes(b('marking'), s0, s1, () => 0, yMain, DROP_LINE, where('drop'));
  const offset = (MARKING.doubleGap + MARKING.doubleWidth) / 2;
  for (const [a, c] of spans(s0, s1, where('double'))) {
    for (const side of [-1, 1]) line(b('marking'), a, c, () => side * offset, yMain, MARKING.doubleWidth);
  }
  for (let k = Math.floor(s0 / LOOP) - 1; k * LOOP < s1; k++) {
    for (let i = 0; i < MARKING.warnMarks; i++) {
      const a = k * LOOP + SPLIT.mergeTo + i * (MARKING.warnMark + MARKING.warnGap);
      const c = Math.min(s1, a + MARKING.warnMark);
      if (c > Math.max(s0, a)) line(b('marking'), Math.max(s0, a), c, () => 0, yMain, MARKING.warnWidth);
    }
  }
  for (const [a, c] of spans(s0, s1, (s) => !together(s))) {
    for (const [sa, sc, w] of [
      ...spans(a, c, joined).map(([p, q]) => [p, q, MARKING.goreWidth] as const),
      ...spans(a, c, (s) => !joined(s)).map(([p, q]) => [p, q, MARKING.edgeWidth] as const),
    ]) {
      line(b('marking'), sa, sc, () => 0, yMain, w);
      line(b('marking'), sa, sc, (s) => edges(s).slipRight, slipDrop, w);
    }
  }

  // Gore chevrons on the shared deck, each pointing back toward oncoming traffic.
  const cycle = MARKING.chevronSpacing;
  for (let n = Math.floor(s0 / cycle); n * cycle < s1; n++) {
    const s = n * cycle;
    if (s < s0) continue;
    const e = edges(s);
    if (e.separation < 0.8 || !joined(s)) continue;
    const half = e.separation / 2;
    const xm = e.slipRight / 2;
    const d = slipDrop(s);
    const yAt = (x: number) => (e.slipRight === 0 ? 0 : d * (x / e.slipRight)) + LIFT;
    const w = MARKING.chevronWidth;
    // From the inner edge of each outline line, with no gap (5.3.2.41).
    const inset = MARKING.goreWidth / 2;
    for (const xa of [e.slipRight + inset, -inset]) {
      b('marking').roadQuad([
        [s, xa, yAt(xa)],
        [s - half + inset, xm, yAt(xm)],
        [s - half + inset - w, xm, yAt(xm)],
        [s - w, xa, yAt(xa)],
      ]);
    }
  }

  // Crash cushions at the gore noses, where the decks part and where they meet again.
  for (const [a, c] of spans(s0 - 1, s1 + 1, (s) => !joined(s))) {
    for (const [end, dir] of [
      [a, -1],
      [c, 1],
    ] as const) {
      if (end <= s0 || end >= s1) continue;
      const sc = end - dir * 1.5;
      const x = edges(sc).slipRight / 2;
      b('cushion').box(sc, x, slipDrop(sc) / 2, boxAt(0, 0.45, 0, 0.9, 0.9, 3));
    }
  }

  // Expansion joints across each deck.
  for (const { s } of placements(JOINTS, s0, s1 - 0.1)) {
    for (const which of [0, 1]) {
      b('dark').sweep(s, s + 0.08, 1, (ss) => decks(ss, s, 0.006)[which] ?? []);
    }
  }

  // Lamp posts on the outer parapets, arms reaching over the road.
  for (const { s, x, y, inward, style } of lampPosts(s0, s1)) {
    const { height, arm } = LAMP;
    b('steel').box(s, x, y, boxAt(0, height / 2, 0, 0.2, height, 0.2, style.lean));
    b('steel').box(s, x, y, boxAt((inward * arm) / 2, height - 0.05, 0, arm, 0.12, 0.12, style.lean));
    const head = style.out ? 'dark' : style.sodium ? 'sodium' : 'led';
    b(head).box(s, x, y, boxAt(inward * (arm - 0.2), height - 0.2, 0, 0.7, 0.12, 0.3, style.lean));
  }

  // Noise barriers, planters, CCTV.
  buildFurniture(b, s0, s1);

  // Posts for the roadside signs (signs/roadside.ts).
  for (const p of posts) b('steel').box(p.s, p.x, p.y0, boxAt(0, (p.y1 - p.y0) / 2, 0, p.size, p.y1 - p.y0, p.size));

  // Lamp light baked onto everything the lamps can light (not the glowing heads themselves).
  const light = lampLight(lampHeads(s0, s1));
  const out: TileGeometry = {};
  for (const [m, builder] of Object.entries(by) as [RoadMaterial, Builder][]) {
    const g = builder.build(m === 'sodium' || m === 'led' ? undefined : light);
    if (g) out[m] = g;
  }
  return out;
}
