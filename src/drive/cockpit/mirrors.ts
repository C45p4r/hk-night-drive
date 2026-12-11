/**
 * The mirrors: the driver's door mirror and the rear-view mirror show the road behind.
 *
 * Each is a planar reflection. A mirror camera sits at the eye reflected in the glass's
 * plane and sees the scene with the driver's own lens, cropped to the glass's box on
 * screen, so the render target is only as big as the mirror and everything outside
 * its view is culled. As for the wet road (look/WetRoad.tsx), the camera is flipped
 * left to right to stay a proper camera, and the glass shader flips it back.
 *
 * The cabin and the windscreen's drizzle are hidden for the mirror pass: they sit
 * between the reflected eye and the glass. What the cabin would show instead is
 * painted in the glass shader:
 * - the rear-view mirror: the hatch's rear window, framed by a dark interior, with
 *   the rear headrests along its foot (no people: the seats are empty);
 * - the door mirror: a sliver of the car's own white flank along its inner edge.
 *
 * Each is aimed as a driver sets it, by the mirror law (the normal bisects the way to
 * the eye and the way the mirror should look), not by the glass as modelled, which
 * keeps T_12831's angles: the rear-view mirror looks back through the middle of the
 * rear window, a little down; the door mirror looks back past the flank, a little
 * outward and down, plus what the mirror switch adds (car.mirror). The intro's
 * out-of-line rear-view mirror turns its view too. The rear-view mirror dims while
 * auto-dimming is on. Nothing human can appear: the scene has no people,
 * and other vehicles have tinted glass.
 */
import { Fn, float, max, min, mix, screenUV, smoothstep, texture, uniform, vec2, vec3 } from 'three/tsl';
import {
  HalfFloatType,
  Matrix4,
  type Mesh,
  MeshBasicNodeMaterial,
  type Object3D,
  PerspectiveCamera,
  RenderTarget,
  type Scene,
  Vector2,
  Vector3,
  Vector4,
  type WebGPURenderer,
} from 'three/webgpu';
import { car } from '../car';
import { introMirror } from '../intro/state';
import type { Tier } from '../state';
import { type Part, replaceMaterial } from './parts';

/** Mirror resolution as a fraction of its size on screen, per tier. */
const RESOLUTION: Record<Tier, number> = { ultra: 0.75, high: 0.6, medium: 0.4 };
/** The largest a mirror's target gets (px). */
const MAX_SIZE = 640;
const FLIP_X = new Matrix4().makeScale(-1, 1, 1);
/**
 * Where each mirror looks from its glass when set (degrees from straight back: + to the
 * right, + up). The rear-view mirror: through the rear window, onto a car following.
 */
const AIM = { door: { yaw: 14, pitch: -2 }, rear: { yaw: -1.2, pitch: -1.5 } };

type Kind = 'door' | 'rear';

const boxUniform = () => uniform(new Vector4(0, 0, 1, 1));
const dimUniform = () => uniform(1);

type Mirror = {
  kind: Kind;
  mesh: Mesh;
  target: RenderTarget;
  /** The glass's box on screen (screen UV, y down): u0, v0, u1, v1. */
  box: ReturnType<typeof boxUniform>;
  dim: ReturnType<typeof dimUniform>;
  camera: PerspectiveCamera;
  visible: boolean;
};

const reflectAcross = (n: Vector3, p: Vector3, out: Matrix4) => {
  const d = -n.dot(p);
  const { x, y, z } = n;
  // prettier-ignore
  return out.set(
    1 - 2 * x * x, -2 * x * y, -2 * x * z, -2 * x * d,
    -2 * y * x, 1 - 2 * y * y, -2 * y * z, -2 * y * d,
    -2 * z * x, -2 * z * y, 1 - 2 * z * z, -2 * z * d,
    0, 0, 0, 1,
  );
};

/** A rounded box's mask (1 inside), in a 0…1 frame. */
const roundBox = (p: ReturnType<typeof vec2>, centre: [number, number], half: [number, number], r: number, soft: number) => {
  const q = p.sub(vec2(...centre)).abs().sub(vec2(half[0] - r, half[1] - r));
  const d = max(q, 0).length().add(min(max(q.x, q.y), 0)).sub(r);
  return float(1).sub(smoothstep(-soft, soft, d));
};

function glassMaterial(kind: Kind, target: RenderTarget, box: Mirror['box'], dim: Mirror['dim']) {
  const material = new MeshBasicNodeMaterial();
  // Keeps the slot's name, so the glass is still found by it.
  material.name = 'glass';
  material.colorNode = Fn(() => {
    // Where this pixel is across the mirror's box (0…1, left to right and top to bottom on screen).
    const local = vec2(screenUV.x.sub(box.x).div(box.z.sub(box.x)), screenUV.y.sub(box.y).div(box.w.sub(box.y)));
    // The flipped camera's image, cropped to the box: left and right swap back here.
    const seen = texture(target.texture, vec2(float(1).sub(local.x), local.y)).rgb;
    if (kind === 'rear') {
      // The rear window fills most of the glass (it's about ±5° from the driver's eye,
      // the mirror about ±4°): the dark interior shows round its edges, the rear
      // headrests along its foot.
      const window = roundBox(local, [0.5, 0.42], [0.47, 0.4], 0.14, 0.03);
      const rests = max(
        max(roundBox(local, [0.2, 0.93], [0.11, 0.13], 0.07, 0.02), roundBox(local, [0.5, 0.98], [0.08, 0.1], 0.06, 0.02)),
        roundBox(local, [0.8, 0.93], [0.11, 0.13], 0.07, 0.02),
      );
      const interior = vec3(0.012, 0.012, 0.015).add(seen.mul(0.04));
      const rest = vec3(0.006, 0.006, 0.007);
      const view = mix(interior, seen, window);
      return mix(view, rest, rests).mul(dim);
    }
    // The car's own flank along the inner (left) edge, white paint catching a little light.
    const flank = float(1).sub(smoothstep(0.15, 0.2, local.x.add(local.y.sub(0.5).mul(local.y.sub(0.5)).mul(0.12))));
    const paint = vec3(0.05, 0.052, 0.058).add(seen.mul(0.25));
    return mix(seen, paint, flank).mul(dim);
  })();
  return material;
}

function makeMirror(kind: Kind, part: Part | null): Mirror | null {
  const mesh = part?.meshes.find((m) => (m.material as { name?: string }).name === 'glass');
  if (!mesh) return null;
  const target = new RenderTarget(1, 1, { type: HalfFloatType, depthBuffer: true });
  const box = boxUniform();
  const dim = dimUniform();
  replaceMaterial(mesh, glassMaterial(kind, target, box, dim));
  const mirrorCamera = new PerspectiveCamera();
  mirrorCamera.matrixAutoUpdate = false;
  mirrorCamera.matrixWorldAutoUpdate = false;
  // Its projection is built from ours, which the renderer has already made reversed-depth (see WetRoad.tsx).
  (mirrorCamera as unknown as { _reversedDepth: boolean })._reversedDepth = true;
  return { kind, mesh, target, box, dim, camera: mirrorCamera, visible: false };
}

const centre = new Vector3();
const normal = new Vector3();
const v = new Vector3();
const n = new Vector3();
const toEye = new Vector3();
const reflect = new Matrix4();
const crop = new Matrix4();
const size = new Vector2();
const look = new Vector3();

const ta = new Vector3();
const tb = new Vector3();
const tc = new Vector3();
const tn = new Vector3();

/**
 * The glass's centre and its normal (toward the eye), in eye space: the area-weighted
 * normals of the triangles that face the eye (the glass is a thin slab, so its back
 * and edges are left out).
 */
function plane(mesh: Mesh, eye: Vector3) {
  mesh.updateWorldMatrix(true, false);
  const pos = mesh.geometry.getAttribute('position');
  const index = mesh.geometry.getIndex();
  const count = index ? index.count : pos.count;
  const at = (i: number) => (index ? index.getX(i) : i);
  centre.set(0, 0, 0);
  for (let i = 0; i < pos.count; i++) centre.add(v.fromBufferAttribute(pos, i).applyMatrix4(mesh.matrixWorld));
  centre.divideScalar(Math.max(1, pos.count));
  toEye.subVectors(eye, centre).normalize();
  normal.set(0, 0, 0);
  for (let i = 0; i + 2 < count; i += 3) {
    ta.fromBufferAttribute(pos, at(i)).applyMatrix4(mesh.matrixWorld);
    tb.fromBufferAttribute(pos, at(i + 1)).applyMatrix4(mesh.matrixWorld);
    tc.fromBufferAttribute(pos, at(i + 2)).applyMatrix4(mesh.matrixWorld);
    tn.subVectors(tc, tb).cross(n.subVectors(ta, tb)); // length = 2 × area
    const len = tn.length();
    if (len < 1e-12) continue;
    // Either winding: take the side facing the eye; skip edges seen side-on.
    const facing = tn.dot(toEye) / len;
    if (Math.abs(facing) < 0.35) continue;
    normal.addScaledVector(tn, Math.sign(facing));
  }
  if (normal.lengthSq() < 1e-16) normal.copy(toEye);
  normal.normalize();
}

export type Mirrors = ReturnType<typeof createMirrors>;

export function createMirrors(parts: { door: Part | null; rear: Part | null }) {
  const list = [makeMirror('door', parts.door), makeMirror('rear', parts.rear)].filter((m): m is Mirror => !!m);
  let frame = 0;

  /** Renders the mirrors' views, before the frame itself. `hide` are the objects the mirrors don't see. */
  function render(gl: WebGPURenderer, scene: Scene, main: PerspectiveCamera, tier: Tier, hide: Object3D[]) {
    frame++;
    // Medium renders each mirror every other frame.
    if (tier === 'medium' && frame % 2) return;
    gl.getDrawingBufferSize(size);
    main.updateMatrixWorld();
    const eye = main.getWorldPosition(v.clone());
    const shown = hide.map((o) => o.visible);
    let hidden = false;
    for (const m of list) {
      m.dim.value = m.kind === 'rear' ? (car.autoDim ? 0.42 : 0.82) : 0.78;
      plane(m.mesh, eye);
      // Aim: the way it should look, from the set angles, the mirror switch, or the intro's offset (a mirror turned by θ turns its view by 2θ).
      const deg = Math.PI / 180;
      const extra = m.kind === 'door' ? car.mirror : { yaw: (-2 * introMirror.yaw) / deg, pitch: (2 * introMirror.pitch) / deg };
      const yaw = (AIM[m.kind].yaw + extra.yaw) * deg;
      const pitch = (AIM[m.kind].pitch + extra.pitch) * deg;
      look.set(Math.sin(yaw) * Math.cos(pitch), Math.sin(pitch), Math.cos(yaw) * Math.cos(pitch));
      normal.copy(toEye.subVectors(eye, centre).normalize()).add(look).normalize();

      // The glass's box on screen, in NDC, then screen UV (y down).
      const pos = m.mesh.geometry.getAttribute('position');
      let x0 = Infinity;
      let x1 = -Infinity;
      let y0 = Infinity;
      let y1 = -Infinity;
      let behind = false;
      for (let i = 0; i < pos.count; i++) {
        v.fromBufferAttribute(pos, i).applyMatrix4(m.mesh.matrixWorld).project(main);
        if (v.z > 1 || v.z < -1) behind = true;
        x0 = Math.min(x0, v.x);
        x1 = Math.max(x1, v.x);
        y0 = Math.min(y0, v.y);
        y1 = Math.max(y1, v.y);
      }
      x0 = Math.max(-1, x0);
      x1 = Math.min(1, x1);
      y0 = Math.max(-1, y0);
      y1 = Math.min(1, y1);
      m.visible = !behind && x1 - x0 > 0.004 && y1 - y0 > 0.004;
      if (!m.visible) continue;
      const u0 = (x0 + 1) / 2;
      const u1 = (x1 + 1) / 2;
      const v0 = (1 - y1) / 2;
      const v1 = (1 - y0) / 2;
      m.box.value.set(u0, v0, u1, v1);

      // The reflected eye, flipped left to right to stay a proper camera.
      reflectAcross(normal, centre, reflect);
      m.camera.matrixWorld.multiplyMatrices(reflect, main.matrixWorld).multiply(FLIP_X);
      m.camera.matrixWorldInverse.copy(m.camera.matrixWorld).invert();
      // Our lens (its sideways shift mirrored), cropped to the glass's box in the flipped image.
      const a = 1 - 2 * u1;
      const b = 1 - 2 * u0;
      const c = y0;
      const d = y1;
      // prettier-ignore
      crop.set(
        2 / (b - a), 0, 0, -(a + b) / (b - a),
        0, 2 / (d - c), 0, -(c + d) / (d - c),
        0, 0, 1, 0,
        0, 0, 0, 1,
      );
      m.camera.projectionMatrix.copy(main.projectionMatrix);
      m.camera.projectionMatrix.elements[8] *= -1;
      m.camera.projectionMatrix.premultiply(crop);
      m.camera.projectionMatrixInverse.copy(m.camera.projectionMatrix).invert();
      m.camera.near = main.near;
      m.camera.far = main.far;

      const scale = RESOLUTION[tier];
      const w = Math.min(MAX_SIZE, Math.max(8, Math.round(((u1 - u0) * size.x * scale) / 2) * 2));
      const h = Math.min(MAX_SIZE, Math.max(8, Math.round(((v1 - v0) * size.y * scale) / 2) * 2));
      if (m.target.width !== w || m.target.height !== h) m.target.setSize(w, h);

      if (!hidden) {
        hide.forEach((o) => (o.visible = false));
        hidden = true;
      }
      const previous = gl.getRenderTarget();
      gl.setRenderTarget(m.target);
      gl.render(scene, m.camera);
      gl.setRenderTarget(previous);
    }
    if (hidden) hide.forEach((o, i) => (o.visible = shown[i]));
  }

  function dispose() {
    for (const m of list) m.target.dispose();
  }

  return { render, dispose, count: list.length };
}
