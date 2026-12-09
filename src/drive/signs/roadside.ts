/**
 * Roadside traffic signs, after TPDM Vol. 3 (August 2026 edition):
 *
 * - Speed limit repeaters (2.3.2.80–81, Table 2.3.2.4): the IEC is 70 km/h, so a
 *   750 mm roundel, on both sides of the carriageway, 400–900 m apart. Two pairs a
 *   loop, on short posts on the parapets.
 * - Chainage markers (3.3.11, Diagram 3.3.11.1): white on expressway green, the route
 *   shield and direction (西 4 W). Supplementary plates (425 × 350 mm) every 100 m on
 *   both parapets, parallel to traffic; a main sign (850 × 700 mm) facing traffic at
 *   each whole kilometre, 0.9–1.5 m above the carriageway.
 * - The journey time indicator (TD's Journey Time Indication System): three modules
 *   for the Western, Cross-Harbour and Eastern tunnels, with minutes in green, amber
 *   or red. TD lists two on the IEC westbound, near Lei King Wan (before the Eastern
 *   Harbour Crossing exit) and near City Garden (before Causeway Bay), so it stands in
 *   the loops for exits 5 and 6B (docs/refs/README.md).
 *
 * Every Chinese character here is in the sign font subset (scripts/subset-fonts.py
 * scans this file).
 */
import {
  BoxGeometry,
  BufferGeometry,
  CanvasTexture,
  Color,
  Float32BufferAttribute,
  Group,
  Matrix4,
  Mesh,
  MeshBasicMaterial,
  PlaneGeometry,
  SRGBColorSpace,
  Vector3,
} from 'three/webgpu';
import { SIGN_CJK, SIGN_LATIN } from '../fonts';
import { matrixAt } from '../road/centreline';
import { EXITS } from '../road/exits';
import { edges, LOOP, loopIndex, loopS, MARGIN, slipDrop } from '../road/layout';
import { rng } from '../rng';
import { plainSteel } from '../road/materials';
import { EXPRESSWAY_GREEN } from './panels';

/** Height of the parapet top above its deck (road/tile.ts PARAPET). */
const PARAPET_TOP = 1.1;

/** Route 4 westbound, as the chainage markers show it. */
const ROUTE = { number: '4', chinese: '西', english: 'W' } as const;

/**
 * Chainage (km) at the start of the loop for exit 5. Each loop stands for the 1.6 km
 * before one exit, so the three loops cover about 4.8 km of the corridor, and the
 * markers count up through them and start again with the next exit 5. TD doesn't
 * publish the IEC's chainage; this puts the Eastern Harbour Crossing exit at about
 * km 5 of Route 4 from its eastern end (an estimate from the map, to confirm).
 */
export const CHAINAGE_BASE_KM = 3.6;
const CYCLE = LOOP * EXITS.length;

/** The chainage at road distance s, in tenths of a kilometre. */
export function chainageTenths(s: number): number {
  const c = ((s % CYCLE) + CYCLE) % CYCLE;
  return Math.round(CHAINAGE_BASE_KM * 10 + c / 100);
}

/** Speed limit repeaters, in loop metres (each pair is moved a little per loop). */
const SPEED_LIMIT_S = [260, 1000] as const;
/** The journey time indicator, in loop metres, in the loops for these exits (EXITS order). */
const JTI = { s: 450, exits: [0, 2] } as const;

// ---------------------------------------------------------------- the atlas

const CELL = 256;
type Cell = { u0: number; v0: number; u1: number; v1: number };

/** One canvas for every roadside face: the roundel, then each chainage plate in the cycle. */
export type RoadsideAtlas = { texture: CanvasTexture; speed: Cell; plate: Map<number, Cell>; main: Map<number, Cell> };

function roundRect(c: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, r: number) {
  c.beginPath();
  c.roundRect(x, y, w, h, r);
}

function shield(c: CanvasRenderingContext2D, cx: number, top: number, w: number, h: number) {
  // The route shield: yellow, flat top, pointed bottom (Diagram 3.3.11.1).
  c.fillStyle = '#ffd200';
  c.beginPath();
  c.moveTo(cx - w / 2, top);
  c.lineTo(cx + w / 2, top);
  c.lineTo(cx + w / 2, top + h * 0.55);
  c.quadraticCurveTo(cx + w / 2, top + h * 0.85, cx, top + h);
  c.quadraticCurveTo(cx - w / 2, top + h * 0.85, cx - w / 2, top + h * 0.55);
  c.closePath();
  c.fill();
  c.fillStyle = '#000000';
  c.font = `800 ${Math.round(h * 0.78)}px ${SIGN_LATIN}`;
  c.textAlign = 'center';
  c.textBaseline = 'middle';
  c.fillText(ROUTE.number, cx, top + h * 0.45);
}

/** A chainage face, w × h px at (x, y): the figure over 西 [4] W. */
function chainageFace(c: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, tenths: number) {
  c.fillStyle = EXPRESSWAY_GREEN;
  roundRect(c, x, y, w, h, h * 0.08);
  c.fill();
  c.fillStyle = '#ffffff';
  c.textAlign = 'center';
  c.textBaseline = 'alphabetic';
  c.font = `700 ${Math.round(h * 0.5)}px ${SIGN_LATIN}`;
  c.fillText((tenths / 10).toFixed(1), x + w / 2, y + h * 0.52, w * 0.92);
  const row = y + h * 0.58;
  const rowH = h * 0.36;
  shield(c, x + w / 2, row, rowH * 0.85, rowH);
  c.fillStyle = '#ffffff';
  c.textBaseline = 'middle';
  c.font = `700 ${Math.round(rowH * 0.85)}px ${SIGN_CJK}`;
  c.fillText(ROUTE.chinese, x + w * 0.22, row + rowH * 0.47);
  c.font = `700 ${Math.round(rowH * 0.95)}px ${SIGN_LATIN}`;
  c.fillText(ROUTE.english, x + w * 0.78, row + rowH * 0.47);
}

export function buildRoadsideAtlas(): RoadsideAtlas {
  // Every chainage value the cycle passes: plates every 100 m, mains at whole km.
  const tenths = new Set<number>();
  for (let s = 0; s < CYCLE; s += 100) tenths.add(chainageTenths(s));
  const values = [...tenths].sort((a, b) => a - b);
  const mains = values.filter((t) => t % 10 === 0);
  const cells = 1 + values.length + mains.length;
  const cols = 8;
  const rows = Math.ceil(cells / cols);
  const canvas = document.createElement('canvas');
  canvas.width = cols * CELL;
  canvas.height = rows * CELL;
  const c = canvas.getContext('2d')!;
  let n = 0;
  const next = (w = CELL, h = CELL): [number, number, Cell] => {
    const x = (n % cols) * CELL;
    const y = Math.floor(n / cols) * CELL;
    n++;
    const ox = x + (CELL - w) / 2;
    const oy = y + (CELL - h) / 2;
    // v runs up the texture (flipY): the canvas top is v = 1.
    return [ox, oy, { u0: ox / canvas.width, u1: (ox + w) / canvas.width, v0: 1 - (oy + h) / canvas.height, v1: 1 - oy / canvas.height }];
  };

  // The 70 km/h roundel: red ring, white disc, black figures (TS 174 family).
  const [sx, sy, speed] = next(CELL - 8, CELL - 8);
  const r = (CELL - 8) / 2;
  c.fillStyle = '#ffffff';
  c.beginPath();
  c.arc(sx + r, sy + r, r, 0, Math.PI * 2);
  c.fill();
  c.strokeStyle = '#d2232a';
  c.lineWidth = r * 0.2;
  c.beginPath();
  c.arc(sx + r, sy + r, r * 0.9, 0, Math.PI * 2);
  c.stroke();
  c.fillStyle = '#000000';
  c.font = `700 ${Math.round(r * 0.95)}px ${SIGN_LATIN}`;
  c.textAlign = 'center';
  c.textBaseline = 'middle';
  c.fillText('70', sx + r, sy + r * 1.04);

  const plate = new Map<number, Cell>();
  for (const t of values) {
    const [x, y, cell] = next(CELL - 8, Math.round(((CELL - 8) * 350) / 425));
    chainageFace(c, x, y, cell.u1 * canvas.width - x, (cell.v1 - cell.v0) * canvas.height, t);
    plate.set(t, cell);
  }
  const main = new Map<number, Cell>();
  for (const t of mains) {
    const [x, y, cell] = next(CELL - 8, Math.round(((CELL - 8) * 700) / 850));
    chainageFace(c, x, y, cell.u1 * canvas.width - x, (cell.v1 - cell.v0) * canvas.height, t);
    main.set(t, cell);
  }
  const texture = new CanvasTexture(canvas);
  texture.colorSpace = SRGBColorSpace;
  texture.anisotropy = 8;
  return { texture, speed, plate, main };
}

/** Retroreflective faces: they read in the lamps' light without glowing like the lit gantry panels. */
export function roadsideMaterial(atlas: RoadsideAtlas): MeshBasicMaterial {
  return new MeshBasicMaterial({ map: atlas.texture, color: new Color(0.62, 0.62, 0.62), transparent: true, alphaTest: 0.5 });
}

// ---------------------------------------------------------------- per tile

type Side = { foot: (s: number) => number; base: (s: number) => number; outward: 1 | -1 };
const RIGHT: Side = { foot: (s) => edges(s).right + MARGIN, base: () => 0, outward: 1 };
const LEFT: Side = { foot: (s) => edges(s).left - MARGIN, base: (s) => slipDrop(s), outward: -1 };

const v = new Vector3();

class FaceWriter {
  pos: number[] = [];
  uv: number[] = [];
  constructor(private readonly toLocal: Matrix4) {}
  /**
   * A face centred at road (s, x, y), w wide and h tall. `facing` 'traffic' faces the
   * oncoming car (+Z); 'left'/'right' face across the road toward that side.
   */
  face(s: number, x: number, y: number, w: number, h: number, facing: 'traffic' | 'left' | 'right', cell: Cell) {
    const m = matrixAt(s, x, y);
    const corners: [number, number, number][] =
      facing === 'traffic'
        ? [
            [-w / 2, -h / 2, 0],
            [w / 2, -h / 2, 0],
            [w / 2, h / 2, 0],
            [-w / 2, h / 2, 0],
          ]
        : facing === 'right'
          ? // Seen from the left of it, looking right: its left edge is toward the oncoming car (+Z).
            [
              [0, -h / 2, w / 2],
              [0, -h / 2, -w / 2],
              [0, h / 2, -w / 2],
              [0, h / 2, w / 2],
            ]
          : [
              [0, -h / 2, -w / 2],
              [0, -h / 2, w / 2],
              [0, h / 2, w / 2],
              [0, h / 2, -w / 2],
            ];
    const uvs = [
      [cell.u0, cell.v0],
      [cell.u1, cell.v0],
      [cell.u1, cell.v1],
      [cell.u0, cell.v1],
    ];
    for (const i of [0, 1, 2, 0, 2, 3]) {
      v.set(...corners[i]).applyMatrix4(m).applyMatrix4(this.toLocal);
      this.pos.push(v.x, v.y, v.z);
      this.uv.push(uvs[i][0], uvs[i][1]);
    }
  }
  build(): BufferGeometry | null {
    if (!this.pos.length) return null;
    const g = new BufferGeometry();
    g.setAttribute('position', new Float32BufferAttribute(this.pos, 3));
    g.setAttribute('uv', new Float32BufferAttribute(this.uv, 2));
    g.computeVertexNormals();
    g.computeBoundingSphere();
    return g;
  }
}

/** A post from (s, x, y0) up to y1, as a box in the road frame. */
export type Post = { s: number; x: number; y0: number; y1: number; size: number };

/** The roadside sign faces in [s0, s1), in the tile's frame, and the posts that hold them. */
export function roadsideSigns(s0: number, s1: number, toLocal: Matrix4, atlas: RoadsideAtlas): { faces: BufferGeometry | null; posts: Post[] } {
  const w = new FaceWriter(toLocal);
  const posts: Post[] = [];

  // Supplementary chainage plates every 100 m, on the inner face of both parapets.
  for (let s = Math.ceil(s0 / 100) * 100; s < s1; s += 100) {
    const t = chainageTenths(s);
    const cell = atlas.plate.get(t);
    if (!cell) continue;
    for (const side of [LEFT, RIGHT]) {
      // Just proud of the parapet's sloping face, at about 0.65 m.
      const x = side.foot(s) + side.outward * 0.19;
      w.face(s, x, side.base(s) + 0.65, 0.425, 0.35, side.outward === 1 ? 'left' : 'right', cell);
    }
    // The main sign at each whole kilometre, facing traffic on the nearside parapet.
    const main = atlas.main.get(t);
    if (main) {
      const x = LEFT.foot(s) - 0.28;
      const base = LEFT.base(s);
      w.face(s, x, base + 1.55, 0.85, 0.7, 'traffic', main);
      posts.push({ s: s + 0.03, x, y0: base + PARAPET_TOP, y1: base + 1.25, size: 0.07 });
    }
  }

  // Speed limit repeaters, a pair (both sides) at each spot, moved up to ±30 m per loop.
  for (let k = Math.floor(s0 / LOOP) - 1; k * LOOP < s1; k++) {
    SPEED_LIMIT_S.forEach((at, i) => {
      const s = k * LOOP + at + rng('speed-limit', `${k}:${i}`).range(-30, 30);
      if (s < s0 || s >= s1 || s < 0) return;
      for (const side of [LEFT, RIGHT]) {
        const x = side.foot(s) + side.outward * 0.28;
        const base = side.base(s);
        w.face(s, x, base + PARAPET_TOP + 1.55, 0.75, 0.75, 'traffic', atlas.speed);
        posts.push({ s: s + 0.03, x, y0: base + PARAPET_TOP, y1: base + PARAPET_TOP + 1.3, size: 0.08 });
      }
    });
  }
  return { faces: w.build(), posts };
}

// ---------------------------------------------------------------- journey time indicator

type Tunnel = { chinese: string; letter: string; free: [number, number]; slow: [number, number]; jam: [number, number]; odds: [number, number] };

/**
 * The three harbour tunnels, west to east, as the indicator orders them. Minutes are
 * seeded per visit and loop: green for smooth, amber for slow, red for congested (TD).
 * At night the Cross-Harbour Tunnel is still the one most often slow.
 */
const TUNNELS: readonly Tunnel[] = [
  { chinese: '西', letter: 'W', free: [9, 14], slow: [15, 20], jam: [21, 28], odds: [0.75, 0.2] },
  { chinese: '中', letter: 'C', free: [8, 12], slow: [13, 19], jam: [20, 32], odds: [0.45, 0.35] },
  { chinese: '東', letter: 'E', free: [7, 11], slow: [12, 17], jam: [18, 25], odds: [0.7, 0.22] },
];
const DIGIT = { free: '#3ad15a', slow: '#ffd21f', jam: '#ff3b30' } as const;

/** The indicator's face for loop k: three modules side by side. */
function jtiCanvas(k: number): HTMLCanvasElement {
  const MW = 300;
  const MH = 380;
  const GAP = 24;
  const canvas = document.createElement('canvas');
  canvas.width = 3 * MW + 2 * GAP;
  canvas.height = MH;
  const c = canvas.getContext('2d')!;
  const r = rng('jti', k);
  TUNNELS.forEach((t, i) => {
    const x = i * (MW + GAP);
    // White surround, blue sign above, black display below.
    c.fillStyle = '#f2f2f2';
    roundRect(c, x, 0, MW, MH, 16);
    c.fill();
    c.fillStyle = '#1f4ea8';
    roundRect(c, x + 10, 10, MW - 20, MH * 0.46, 10);
    c.fill();
    // The harbour: three wavy lines across the top.
    c.strokeStyle = '#ffffff';
    c.lineWidth = 6;
    for (let w = 0; w < 3; w++) {
      c.beginPath();
      const y = 30 + w * 13;
      for (let px = x + 22; px <= x + MW - 22; px += 4) {
        const yy = y + Math.sin((px - x) / 14) * 3;
        if (px === x + 22) c.moveTo(px, yy);
        else c.lineTo(px, yy);
      }
      c.stroke();
    }
    // The tunnel portal.
    const cx = x + MW / 2;
    c.fillStyle = '#ffffff';
    c.beginPath();
    c.moveTo(cx - 44, 172);
    c.lineTo(cx - 44, 104);
    c.quadraticCurveTo(cx - 44, 80, cx, 80);
    c.quadraticCurveTo(cx + 44, 80, cx + 44, 104);
    c.lineTo(cx + 44, 172);
    c.closePath();
    c.fill();
    c.fillStyle = '#1f4ea8';
    c.beginPath();
    c.moveTo(cx - 28, 172);
    c.lineTo(cx - 28, 110);
    c.quadraticCurveTo(cx - 28, 96, cx, 96);
    c.quadraticCurveTo(cx + 28, 96, cx + 28, 110);
    c.lineTo(cx + 28, 172);
    c.closePath();
    c.fill();
    c.fillStyle = '#ffffff';
    c.textAlign = 'center';
    c.textBaseline = 'middle';
    c.font = `700 52px ${SIGN_CJK}`;
    c.fillText(t.chinese, x + 58, 136);
    c.font = `700 52px ${SIGN_LATIN}`;
    c.fillText(t.letter, x + MW - 58, 136);

    // The display: minutes in the condition's colour, "mins 分鐘" on blue.
    const top = MH * 0.46 + 22;
    const h = MH - top - 10;
    c.fillStyle = '#0b0b0d';
    roundRect(c, x + 10, top, MW * 0.6, h, 8);
    c.fill();
    c.fillStyle = '#1f4ea8';
    roundRect(c, x + 10 + MW * 0.6, top, MW - 20 - MW * 0.6, h, 8);
    c.fill();
    const roll = r.float();
    const state = roll < t.odds[0] ? 'free' : roll < t.odds[0] + t.odds[1] ? 'slow' : 'jam';
    const minutes = r.int(...t[state]);
    c.fillStyle = DIGIT[state];
    c.font = `600 132px ${SIGN_LATIN}`;
    c.fillText(String(minutes), x + 10 + MW * 0.3, top + h / 2 + 6);
    c.fillStyle = '#ffffff';
    c.font = `600 36px ${SIGN_LATIN}`;
    c.fillText('mins', x + MW * 0.8 - 5, top + h * 0.32);
    c.font = `600 34px ${SIGN_CJK}`;
    c.fillText('分鐘', x + MW * 0.8 - 5, top + h * 0.7);
  });
  return canvas;
}

const JTI_SIZE = { width: 5.6, height: 2.2, bottom: 2.6 } as const;

/** Absolute positions of journey time indicators within [from, to). */
export function jtisBetween(from: number, to: number): number[] {
  const out: number[] = [];
  for (let k = Math.max(0, Math.floor(from / LOOP)); k * LOOP < to; k++) {
    const exit = ((loopIndex(k * LOOP) % EXITS.length) + EXITS.length) % EXITS.length;
    if (!(JTI.exits as readonly number[]).includes(exit)) continue;
    const s = k * LOOP + JTI.s;
    if (s >= from && s < to) out.push(s);
  }
  return out;
}

/**
 * The indicator at road distance s, in the road frame there: on the nearside, beyond
 * the parapet, on two posts down to the deck edge, facing traffic.
 */
export function buildJti(s: number): Group {
  const g = new Group();
  g.name = 'jti';
  const texture = new CanvasTexture(jtiCanvas(loopIndex(s)));
  texture.colorSpace = SRGBColorSpace;
  texture.anisotropy = 8;
  const foot = LEFT.foot(s);
  const base = LEFT.base(s);
  const x = foot - 0.6 - JTI_SIZE.width / 2;
  const y = base + JTI_SIZE.bottom + JTI_SIZE.height / 2;
  const face = new Mesh(new PlaneGeometry(JTI_SIZE.width, JTI_SIZE.height), new MeshBasicMaterial({ map: texture }));
  face.name = 'jti-face';
  face.position.set(x, y, 0.06);
  const back = new Mesh(new BoxGeometry(JTI_SIZE.width + 0.2, JTI_SIZE.height + 0.2, 0.1), plainSteel);
  back.position.set(x, y, 0);
  g.add(face, back);
  for (const px of [x - JTI_SIZE.width * 0.35, x + JTI_SIZE.width * 0.35]) {
    const h = JTI_SIZE.bottom + 1.3;
    const post = new Mesh(new BoxGeometry(0.25, h, 0.25), plainSteel);
    post.position.set(px, base - 1.3 + h / 2, -0.1);
    g.add(post);
  }
  g.userData.loop = loopS(s);
  return g;
}

/** Frees an indicator's own GPU resources (its face texture and geometries). */
export function disposeJti(g: Group) {
  g.traverse((o) => {
    if (!(o instanceof Mesh)) return;
    o.geometry.dispose();
    if (o.material instanceof MeshBasicMaterial) {
      o.material.map?.dispose();
      o.material.dispose();
    }
  });
}
