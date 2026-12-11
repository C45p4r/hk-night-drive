/**
 * Draws the road reflection (look/wet.ts) each frame, before the main pass.
 *
 * The mirror plane runs along the chord from the road under the car to the road
 * REFLECT_AHEAD metres in front, so it stays close to the road we can see over the
 * dash however the road climbs or dips. A mirror camera sees the scene reflected in
 * that plane, flipped left to right so it stays a proper camera (the road shader
 * flips it back), and draws only the `REFLECT` layer.
 *
 * Why not three's ReflectorNode: it fits an oblique clip plane into the projection
 * with maths that assume a normal depth buffer, which breaks depth testing with our
 * reversed one. Nothing on the `REFLECT` layer reaches below the road (the parapets'
 * fascias are a separate mesh), so no clip plane is needed.
 *
 * Also feeds the `wet` tunables and sizes the reflection for the quality tier.
 */
import { useFrame, useThree } from '@react-three/fiber';
import { useStore } from '@nanostores/react';
import { useMemo } from 'react';
import { Matrix4, PerspectiveCamera, Vector2, Vector3, type WebGPURenderer } from 'three/webgpu';
import type { Frame } from '../road/centreline';
import { drive, roadFrame } from '../sim';
import { introHidesRoad } from '../intro/state';
import { $renderInfo, type Tier } from '../state';
import { tune } from '../tunables';
import { REFLECT, reflectionSize, reflectionTarget, wet } from './wet';

const REFLECT_AHEAD = 120;
/** Reflection resolution per tier, as a fraction of the render size. */
const RESOLUTION: Record<Tier, number> = {
  ultra: 0.5,
  high: 0.5,
  medium: 0.25,
};
const FLIP_X = new Matrix4().makeScale(-1, 1, 1);

const rf: Frame = { p: new Vector3(), t: new Vector3(), r: new Vector3(), u: new Vector3() };
const near = new Vector3();
const far = new Vector3();
const forward = new Vector3();
const right = new Vector3();
const up = new Vector3();
const size = new Vector2();

/** Reflection through the plane with unit normal n through point p. */
function mirrorMatrix(n: Vector3, p: Vector3, out: Matrix4): Matrix4 {
  const d = -n.dot(p);
  const { x, y, z } = n;
  // prettier-ignore
  return out.set(
    1 - 2 * x * x, -2 * x * y, -2 * x * z, -2 * x * d,
    -2 * y * x, 1 - 2 * y * y, -2 * y * z, -2 * y * d,
    -2 * z * x, -2 * z * y, 1 - 2 * z * z, -2 * z * d,
    0, 0, 0, 1,
  );
}

function makeMirrorCamera() {
  const camera = new PerspectiveCamera();
  camera.matrixAutoUpdate = false;
  camera.matrixWorldAutoUpdate = false;
  camera.layers.set(REFLECT);
  // Its projection is copied from ours, which the renderer has already made reversed-depth;
  // say so, or the renderer would rebuild it from this camera's own (default) settings.
  (camera as unknown as { _reversedDepth: boolean })._reversedDepth = true;
  return camera;
}

export function WetRoad() {
  const gl = useThree((s) => s.gl) as unknown as WebGPURenderer;
  const scene = useThree((s) => s.scene);
  const camera = useThree((s) => s.camera);
  const tier = useStore($renderInfo, { keys: ['tier'] }).tier;
  const mirror = useMemo(makeMirrorCamera, []);
  const plane = useMemo(() => ({ m: new Matrix4(), n: new Vector3(), p: new Vector3() }), []);

  useFrame(() => {
    const t = tune.wet;
    wet.wetness.value = t.wetness;
    wet.puddles.value = t.puddles;
    wet.reflection.value = t.reflection;
    wet.streak.value = t.streak;
    wet.ripple.value = t.ripple;
    if (t.wetness <= 0 || t.reflection <= 0 || introHidesRoad()) return;

    // The mirror plane, in world space, then into eye space (where the scene lives).
    near.copy(roadFrame(0, rf).p);
    far.copy(roadFrame(REFLECT_AHEAD, rf).p);
    forward.subVectors(far, near).normalize();
    right.copy(roadFrame(REFLECT_AHEAD / 2, rf).r);
    up.crossVectors(right, forward).normalize();
    plane.p.copy(far).applyMatrix4(drive.worldToEye);
    plane.n.copy(up).transformDirection(drive.worldToEye);

    camera.updateMatrixWorld();
    mirrorMatrix(plane.n, plane.p, plane.m);
    mirror.matrixWorld.multiplyMatrices(plane.m, camera.matrixWorld).multiply(FLIP_X);
    mirror.matrixWorldInverse.copy(mirror.matrixWorld).invert();
    mirror.projectionMatrix.copy(camera.projectionMatrix);
    mirror.projectionMatrix.elements[8] *= -1;
    mirror.projectionMatrixInverse.copy(mirror.projectionMatrix).invert();
    mirror.near = (camera as PerspectiveCamera).near;
    mirror.far = (camera as PerspectiveCamera).far;

    gl.getDrawingBufferSize(size);
    const scale = RESOLUTION[tier];
    const w = Math.max(1, Math.round(size.x * scale));
    const h = Math.max(1, Math.round(size.y * scale));
    if (reflectionTarget.width !== w || reflectionTarget.height !== h) {
      reflectionTarget.setSize(w, h);
      reflectionSize.value.set(w, h);
    }

    const previous = gl.getRenderTarget();
    gl.setRenderTarget(reflectionTarget);
    gl.render(scene, mirror);
    gl.setRenderTarget(previous);
  }, -10);

  return null;
}
