/**
 * One leg of a route as a road the car can follow: its centreline sampled every metre
 * by distance `s`, like the Corridor's (road/centreline.ts), but from the OSM polyline
 * (routes/data.ts) rather than from noise.
 *
 * The polyline's corners are rounded with arcs (a junction turn gets a radius of up to
 * 12 m, less where the streets either side are short), heights follow the data, and
 * the street spans and features, given in the polyline's own metres, are mapped onto
 * the rounded path.
 *
 * Leg space: +X east, +Y up, −Z north, origin at the leg's first point; the trip
 * (routes/trip.ts) places it in the world.
 */
import { Matrix4, Vector3 } from 'three/webgpu';
import type { Frame } from '../road/centreline';
import type { Feature, LegData, StreetSpan } from './types';

const STEP = 1;
/** Largest corner radius at a junction (m), and the share of a side a corner may take. */
const CORNER_R = 12;
const CORNER_SHARE = 0.45;
/** Lane widths (m): expressway (TPDM 3.65 m, as the Corridor), street, service road. */
const W_DECK = 3.65;
const W_STREET = 3.3;
const W_SERVICE = 3.0;
/** Near the Corridor, a leg's deck is held to the one slip-road lane it leaves from or joins (m). */
const SLIP_HOLD = 260;
/** Lane offsets ease over this distance where the street changes (m). */
const LANE_EASE = 40;

const DECK_KINDS = new Set(['motorway', 'motorway_link', 'trunk', 'trunk_link', 'primary_link']);

export type Surface = 'deck' | 'street';

export class StreetLine {
  readonly length: number;
  /** Per sample: x, y, z (leg space), heading (radians, 0 = −Z), grade, and the polyline metres it stands for. */
  private readonly px: Float64Array;
  private readonly py: Float64Array;
  private readonly pz: Float64Array;
  private readonly head: Float64Array;
  private readonly orig: Float64Array;
  private readonly laneX: Float64Array;
  private readonly halfW: Float64Array;

  constructor(
    readonly data: LegData,
    readonly which: 'there' | 'back',
  ) {
    const path = rounded(data.points);
    const n = Math.max(2, Math.floor(path.length / STEP) + 1);
    this.length = (n - 1) * STEP;
    this.px = new Float64Array(n);
    this.py = new Float64Array(n);
    this.pz = new Float64Array(n);
    this.head = new Float64Array(n);
    this.orig = new Float64Array(n);
    this.laneX = new Float64Array(n);
    this.halfW = new Float64Array(n);
    const p = { x: 0, y: 0, z: 0, o: 0 };
    for (let i = 0; i < n; i++) {
      path.at(i * STEP, p);
      this.px[i] = p.x;
      this.py[i] = p.y;
      this.pz[i] = p.z;
      this.orig[i] = p.o;
    }
    for (let i = 0; i < n; i++) {
      const a = Math.max(0, i - 1);
      const b = Math.min(n - 1, i + 1);
      this.head[i] = Math.atan2(this.px[b] - this.px[a], -(this.pz[b] - this.pz[a]));
    }
    // The car keeps to the leftmost lane (traffic keeps left); eased where the street changes.
    const target = new Float64Array(n);
    for (let i = 0; i < n; i++) {
      const st = this.streetAt(i * STEP);
      const { lanes, width } = this.lanesAt(i * STEP, st);
      target[i] = -(lanes / 2 - 0.5) * width;
      this.halfW[i] = (lanes * width) / 2;
    }
    const k = Math.round(LANE_EASE / STEP / 2);
    for (let i = 0; i < n; i++) {
      let sum = 0;
      let cnt = 0;
      for (let j = Math.max(0, i - k); j <= Math.min(n - 1, i + k); j++) {
        sum += target[j];
        cnt++;
      }
      this.laneX[i] = sum / cnt;
    }
    // The ends meet the slip road exactly.
    this.laneX[0] = target[0];
    this.laneX[n - 1] = target[n - 1];
  }

  /** The street span at s. */
  streetAt(s: number): StreetSpan {
    const o = this.origAt(s);
    const list = this.data.streets;
    for (const st of list) if (o >= st.frm && o <= st.to) return st;
    return o < list[0].frm ? list[0] : list[list.length - 1];
  }

  /** Lanes drawn at s and their width: OSM's, but one lane where the leg meets the Corridor's slip road. */
  lanesAt(s: number, st = this.streetAt(s)): { lanes: number; width: number } {
    const deck = DECK_KINDS.has(st.kind);
    const width = deck ? W_DECK : st.kind === 'service' ? W_SERVICE : W_STREET;
    const nearCorridor = this.which === 'there' ? s < SLIP_HOLD : s > this.length - SLIP_HOLD;
    const lanes = deck && nearCorridor ? 1 : Math.max(1, st.lanes);
    return { lanes, width };
  }

  surfaceAt(s: number): Surface {
    const st = this.streetAt(s);
    return DECK_KINDS.has(st.kind) ? 'deck' : 'street';
  }

  /** Metres along the polyline that s stands for (where street spans and features are measured). */
  origAt(s: number): number {
    return this.sample(this.orig, s);
  }

  /** Features (signals, crossings, …) with their s on this line. */
  features(): (Feature & { at: number })[] {
    return this.data.features.map((f) => ({ ...f, at: this.sFromOrig(f.s) }));
  }

  sFromOrig(o: number): number {
    let lo = 0;
    let hi = this.orig.length - 1;
    while (hi - lo > 1) {
      const m = (lo + hi) >> 1;
      if (this.orig[m] < o) lo = m;
      else hi = m;
    }
    return hi * STEP;
  }

  /** Centre of the car's lane at s, metres right of the centreline. */
  carX(s: number): number {
    return this.sample(this.laneX, s);
  }

  halfWidth(s: number): number {
    return this.sample(this.halfW, s);
  }

  /** Curvature at s (1/m, + bending right). */
  curvature(s: number): number {
    const a = this.sample(this.head, Math.max(0, s - 3));
    const b = this.sample(this.head, Math.min(this.length, s + 3));
    let d = b - a;
    while (d > Math.PI) d -= 2 * Math.PI;
    while (d < -Math.PI) d += 2 * Math.PI;
    return d / 6;
  }

  private sample(arr: Float64Array, s: number): number {
    const x = Math.min(this.length, Math.max(0, s)) / STEP;
    const i = Math.min(arr.length - 2, Math.floor(x));
    const t = x - i;
    if (arr === this.head) {
      let d = arr[i + 1] - arr[i];
      while (d > Math.PI) d -= 2 * Math.PI;
      while (d < -Math.PI) d += 2 * Math.PI;
      return arr[i] + d * t;
    }
    return arr[i] + (arr[i + 1] - arr[i]) * t;
  }

  frameAt(s: number, out?: Frame): Frame {
    const f = out ?? { p: new Vector3(), t: new Vector3(), r: new Vector3(), u: new Vector3() };
    const h = this.sample(this.head, s);
    const g = (this.sample(this.py, Math.min(this.length, s + 2)) - this.sample(this.py, Math.max(0, s - 2))) / 4;
    f.p.set(this.sample(this.px, s), this.sample(this.py, s), this.sample(this.pz, s));
    f.t.set(Math.sin(h), g, -Math.cos(h)).normalize();
    f.r.crossVectors(f.t, UP).normalize();
    f.u.crossVectors(f.r, f.t);
    return f;
  }

  pointAt(s: number, x: number, y: number, out = new Vector3()): Vector3 {
    const f = this.frameAt(s, tmp);
    return out.copy(f.p).addScaledVector(f.r, x).addScaledVector(f.u, y);
  }

  matrixAt(s: number, x: number, y: number, out = new Matrix4()): Matrix4 {
    const f = this.frameAt(s, tmp);
    const p = f.p.clone().addScaledVector(f.r, x).addScaledVector(f.u, y);
    return out.makeBasis(f.r, f.u, f.t.clone().negate()).setPosition(p);
  }
}

const UP = new Vector3(0, 1, 0);
const tmp: Frame = { p: new Vector3(), t: new Vector3(), r: new Vector3(), u: new Vector3() };

type Piece =
  | { kind: 'line'; ax: number; az: number; bx: number; bz: number; len: number; o0: number; o1: number }
  | { kind: 'arc'; cx: number; cz: number; r: number; a0: number; da: number; len: number; o0: number; o1: number };

/** The polyline with its corners rounded, measured by arc length. Heights follow the polyline's own metres. */
function rounded(points: LegData['points']) {
  // Leg space: x east, z = −north.
  const P = points.map(([e, nth, y]) => ({ x: e, z: -nth, y }));
  const so = [0];
  for (let i = 1; i < P.length; i++) so.push(so[i - 1] + Math.hypot(P[i].x - P[i - 1].x, P[i].z - P[i - 1].z));
  const heightAt = (o: number) => {
    let i = 1;
    while (i < so.length - 1 && so[i] < o) i++;
    const t = (o - so[i - 1]) / Math.max(1e-6, so[i] - so[i - 1]);
    return P[i - 1].y + (P[i].y - P[i - 1].y) * Math.min(1, Math.max(0, t));
  };

  // Corner cuts: at each interior vertex, how far back along each side the arc starts.
  const cut = P.map(() => 0);
  const radius = P.map(() => 0);
  for (let i = 1; i < P.length - 1; i++) {
    const ax = P[i].x - P[i - 1].x;
    const az = P[i].z - P[i - 1].z;
    const bx = P[i + 1].x - P[i].x;
    const bz = P[i + 1].z - P[i].z;
    const la = Math.hypot(ax, az);
    const lb = Math.hypot(bx, bz);
    if (la < 1e-6 || lb < 1e-6) continue;
    const cos = (ax * bx + az * bz) / (la * lb);
    const theta = Math.acos(Math.min(1, Math.max(-1, cos)));
    if (theta < 0.01) continue;
    const tanHalf = Math.tan(theta / 2);
    let t = CORNER_R * tanHalf;
    t = Math.min(t, CORNER_SHARE * la, CORNER_SHARE * lb);
    cut[i] = t;
    radius[i] = t / tanHalf;
  }

  const pieces: Piece[] = [];
  let cx = P[0].x;
  let cz = P[0].z;
  let co = 0;
  for (let i = 1; i < P.length; i++) {
    const dx = P[i].x - P[i - 1].x;
    const dz = P[i].z - P[i - 1].z;
    const l = Math.hypot(dx, dz) || 1e-6;
    const ux = dx / l;
    const uz = dz / l;
    const endCut = i < P.length - 1 ? cut[i] : 0;
    const ex = P[i].x - ux * endCut;
    const ez = P[i].z - uz * endCut;
    const eo = so[i] - endCut;
    const len = Math.hypot(ex - cx, ez - cz);
    if (len > 1e-4) pieces.push({ kind: 'line', ax: cx, az: cz, bx: ex, bz: ez, len, o0: co, o1: eo });
    cx = ex;
    cz = ez;
    co = eo;
    if (i < P.length - 1 && cut[i] > 0) {
      const nx = P[i + 1].x - P[i].x;
      const nz = P[i + 1].z - P[i].z;
      const nl = Math.hypot(nx, nz);
      const vx = nx / nl;
      const vz = nz / nl;
      const r = radius[i];
      // Turning right (clockwise seen from above, with z = −north) when the cross product is positive.
      const cross = ux * vz - uz * vx;
      const side = cross > 0 ? 1 : -1;
      // Centre: perpendicular to the incoming direction, toward the turn.
      const pxn = -uz * side;
      const pzn = ux * side;
      const ccx = cx + pxn * r;
      const ccz = cz + pzn * r;
      const a0 = Math.atan2(cz - ccz, cx - ccx);
      const theta = Math.acos(Math.min(1, Math.max(-1, ux * vx + uz * vz)));
      const da = theta * side;
      const len2 = r * theta;
      const so1 = so[i] + cut[i];
      pieces.push({ kind: 'arc', cx: ccx, cz: ccz, r, a0, da, len: len2, o0: co, o1: so1 });
      cx = P[i].x + vx * cut[i];
      cz = P[i].z + vz * cut[i];
      co = so1;
    }
  }
  const starts: number[] = [];
  let total = 0;
  for (const p of pieces) {
    starts.push(total);
    total += p.len;
  }
  return {
    length: total,
    at(d: number, out: { x: number; y: number; z: number; o: number }) {
      d = Math.min(total, Math.max(0, d));
      let i = 0;
      let lo = 0;
      let hi = pieces.length - 1;
      while (lo <= hi) {
        const m = (lo + hi) >> 1;
        if (starts[m] <= d) {
          i = m;
          lo = m + 1;
        } else hi = m - 1;
      }
      const p = pieces[i];
      const t = p.len > 0 ? (d - starts[i]) / p.len : 0;
      if (p.kind === 'line') {
        out.x = p.ax + (p.bx - p.ax) * t;
        out.z = p.az + (p.bz - p.az) * t;
      } else {
        const a = p.a0 + p.da * t;
        out.x = p.cx + Math.cos(a) * p.r;
        out.z = p.cz + Math.sin(a) * p.r;
      }
      out.o = p.o0 + (p.o1 - p.o0) * t;
      out.y = heightAt(out.o);
      return out;
    },
  };
}
