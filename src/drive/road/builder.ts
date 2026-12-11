/**
 * Builds road geometry in a tile's local frame. Points are made in world space from
 * the centreline (doubles), then moved into the tile frame, so the floats the GPU
 * sees stay small however far the drive has gone.
 *
 * Every vertex also gets:
 * - `roadUv`: (metres right of the centreline, distance along the road mod 1000 m),
 *   on swept surfaces, for the wet-road puddle pattern;
 * - `lamp`, when built with a light function: the light the street lamps bake onto
 *   it, sodium and LED kept apart so their colours and strength stay tunable.
 */
import { BufferGeometry, Float32BufferAttribute, Matrix3, Matrix4, Vector3 } from 'three/webgpu';
import { frameAt, matrixAt, type Frame } from './centreline';

export type Section = readonly (readonly [number, number])[];

/** Baked lamp light at a world point with a world normal: [sodium, LED]. */
export type LightFn = (p: Vector3, n: Vector3) => readonly [number, number];

/** roadUv wraps its distance here (a seam in the fine puddle detail once a kilometre). */
const UV_WRAP = 1000;
const NO_UV = [0, 0] as const;

const BOX = [
  [-1, -1, -1],
  [1, -1, -1],
  [1, 1, -1],
  [-1, 1, -1],
  [-1, -1, 1],
  [1, -1, 1],
  [1, 1, 1],
  [-1, 1, 1],
] as const;
/** A unit icosahedron: the base of a foliage blob. */
const T = (1 + Math.sqrt(5)) / 2;
const ICO = (
  [
    [-1, T, 0], [1, T, 0], [-1, -T, 0], [1, -T, 0],
    [0, -1, T], [0, 1, T], [0, -1, -T], [0, 1, -T],
    [T, 0, -1], [T, 0, 1], [-T, 0, -1], [-T, 0, 1],
  ] as const
).map(([a, b, c]) => new Vector3(a, b, c).normalize());
// prettier-ignore
const ICO_FACES = [
  [0, 11, 5], [0, 5, 1], [0, 1, 7], [0, 7, 10], [0, 10, 11],
  [1, 5, 9], [5, 11, 4], [11, 10, 2], [10, 7, 6], [7, 1, 8],
  [3, 9, 4], [3, 4, 2], [3, 2, 6], [3, 6, 8], [3, 8, 9],
  [4, 9, 5], [2, 4, 11], [6, 2, 10], [8, 6, 7], [9, 8, 1],
] as const;

const BOX_FACES = [
  [0, 3, 2, 1],
  [4, 5, 6, 7],
  [0, 1, 5, 4],
  [3, 7, 6, 2],
  [0, 4, 7, 3],
  [1, 2, 6, 5],
] as const;

/** The road a Builder sweeps along: the Corridor by default, or a route's street (routes/street.ts). */
export type RoadLine = {
  frameAt(s: number, out?: Frame): Frame;
  matrixAt(s: number, x: number, y: number, out?: Matrix4): Matrix4;
};

const CORRIDOR: RoadLine = { frameAt, matrixAt };

export class Builder {
  private pos: number[] = [];
  private world: number[] = [];
  private uvs: number[] = [];
  private readonly v = new Vector3();
  private readonly fa: Frame = { p: new Vector3(), t: new Vector3(), r: new Vector3(), u: new Vector3() };
  private readonly fb: Frame = { p: new Vector3(), t: new Vector3(), r: new Vector3(), u: new Vector3() };
  private readonly pa: Vector3[] = [];
  private readonly pb: Vector3[] = [];

  constructor(
    private readonly toLocal: Matrix4,
    private readonly road: RoadLine = CORRIDOR,
  ) {}

  private push(p: Vector3, uv: readonly [number, number]) {
    this.world.push(p.x, p.y, p.z);
    this.v.copy(p).applyMatrix4(this.toLocal);
    this.pos.push(this.v.x, this.v.y, this.v.z);
    this.uvs.push(uv[0], uv[1] % UV_WRAP);
  }

  /** A quad, optionally with road coordinates (x, s) at its corners. */
  quad(a: Vector3, b: Vector3, c: Vector3, d: Vector3, uv?: readonly (readonly [number, number])[]) {
    const [ua, ub, uc, ud] = uv ?? [NO_UV, NO_UV, NO_UV, NO_UV];
    this.push(a, ua);
    this.push(b, ub);
    this.push(c, uc);
    this.push(a, ua);
    this.push(c, uc);
    this.push(d, ud);
  }

  private place(f: Frame, sec: Section, out: Vector3[]) {
    for (let i = 0; i < sec.length; i++) {
      const [x, y] = sec[i];
      (out[i] ??= new Vector3()).copy(f.p).addScaledVector(f.r, x).addScaledVector(f.u, y);
    }
  }

  /**
   * Sweep a cross-section (lateral x, height y) along the road from sA to sB. For each
   * step the section is asked for both ends with the step's midpoint, so it can keep
   * the same number of points across the step even where the road changes shape.
   */
  sweep(sA: number, sB: number, step: number, section: (s: number, mid: number) => Section) {
    const n = Math.max(1, Math.ceil((sB - sA) / step));
    for (let i = 0; i < n; i++) {
      const s0 = sA + ((sB - sA) * i) / n;
      const s1 = sA + ((sB - sA) * (i + 1)) / n;
      const mid = (s0 + s1) / 2;
      const a = section(s0, mid);
      const b = section(s1, mid);
      if (a.length < 2 || a.length !== b.length) continue;
      this.place(this.road.frameAt(s0, this.fa), a, this.pa);
      this.place(this.road.frameAt(s1, this.fb), b, this.pb);
      for (let j = 0; j < a.length - 1; j++) {
        this.quad(this.pa[j], this.pb[j], this.pb[j + 1], this.pa[j + 1], [
          [a[j][0], s0],
          [b[j][0], s1],
          [b[j + 1][0], s1],
          [a[j + 1][0], s0],
        ]);
      }
    }
  }

  /** A quad from road coordinates (s, x, y) corners. */
  roadQuad(c: readonly (readonly [number, number, number])[]) {
    const pts = c.map(([s, x, y]) => {
      const f = this.road.frameAt(s, this.fa);
      return f.p.clone().addScaledVector(f.r, x).addScaledVector(f.u, y);
    });
    this.quad(
      pts[0],
      pts[1],
      pts[2],
      pts[3],
      c.map(([s, x]) => [x, s] as const),
    );
  }

  /**
   * A box in the road frame at (s, x, y): `local` positions it within that frame
   * (applied to a unit cube of half-size 1, so include the scale).
   */
  box(s: number, x: number, y: number, local: Matrix4) {
    const m = this.road.matrixAt(s, x, y).multiply(local);
    const c = BOX.map(([a, b, d]) => new Vector3(a, b, d).applyMatrix4(m));
    for (const [i, j, k, l] of BOX_FACES) this.quad(c[i], c[j], c[k], c[l]);
  }

  /**
   * An irregular blob in the road frame at (s, x, y): an icosahedron with each corner
   * pushed in or out by `jitter()` (about 1), centred at (cx, cy, cz) in that frame
   * with radii (rx, ry, rz). Foliage is built from clumps of these.
   */
  blob(s: number, x: number, y: number, c: readonly [number, number, number], r: readonly [number, number, number], jitter: () => number) {
    const m = this.road.matrixAt(s, x, y);
    const pts = ICO.map((v) => {
      const k = jitter();
      return new Vector3(c[0] + v.x * r[0] * k, c[1] + v.y * r[1] * k, c[2] + v.z * r[2] * k).applyMatrix4(m);
    });
    const uv = [x + c[0], s] as const;
    for (const [a, b, d] of ICO_FACES) {
      this.push(pts[a], uv);
      this.push(pts[b], uv);
      this.push(pts[d], uv);
    }
  }

  build(light?: LightFn): BufferGeometry | null {
    if (!this.pos.length) return null;
    const g = new BufferGeometry();
    g.setAttribute('position', new Float32BufferAttribute(this.pos, 3));
    g.setAttribute('roadUv', new Float32BufferAttribute(this.uvs, 2));
    g.computeVertexNormals();
    if (light) {
      // The tile frame is rigid, so its rotation takes local normals back to world.
      const toWorld = new Matrix3().setFromMatrix4(this.toLocal.clone().invert());
      const normals = g.getAttribute('normal');
      const out = new Float32Array((this.pos.length / 3) * 2);
      const p = new Vector3();
      const n = new Vector3();
      for (let i = 0; i < out.length / 2; i++) {
        p.fromArray(this.world, i * 3);
        n.fromBufferAttribute(normals, i).applyMatrix3(toWorld);
        const [sodium, led] = light(p, n);
        out[i * 2] = sodium;
        out[i * 2 + 1] = led;
      }
      g.setAttribute('lamp', new Float32BufferAttribute(out, 2));
    }
    g.computeBoundingSphere();
    return g;
  }
}

/** A box's local matrix: centre (x, y, z) in the frame, size (w, h, l), optional lean about the road axis. */
export function boxAt(x: number, y: number, z: number, w: number, h: number, l: number, lean = 0): Matrix4 {
  const m = new Matrix4().makeRotationZ(lean);
  return m.multiply(new Matrix4().makeTranslation(x, y, z)).multiply(new Matrix4().makeScale(w / 2, h / 2, l / 2));
}
