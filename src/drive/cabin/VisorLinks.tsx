/**
 * Keeps the visor's HTML button on the 3D card: each frame the card's visible corners
 * are projected through the live camera (eyeLift, FOV, bumps and head turns included)
 * and the button is mapped onto them. Under the pointer or keyboard focus the card
 * slides a little further out of the pouch.
 */
import { useFrame } from '@react-three/fiber';
import { useMemo, useRef } from 'react';
import { MathUtils, Vector3, type Camera, type Object3D } from 'three/webgpu';
import { $visorHover } from '../state';
import { placeVisor, type Quad } from '../visorDom';
import { PAPER_SLIDE, visorPapers } from './Overhead';

/** How far a paper slides out on hover (m). */
const SLIDE = 0.018;
const v = new Vector3();

/** The papers' visible corners on screen (CSS px) for this camera and canvas size. */
export function projectVisorPapers(camera: Camera, width: number, height: number): Record<string, Quad> {
  camera.updateMatrixWorld();
  const out: Record<string, Quad> = {};
  for (const p of PAPERS) {
    out[p.id] = p.corners.map((c) => {
      v.copy(c).project(camera);
      return [((v.x + 1) / 2) * width, ((1 - v.y) / 2) * height] as [number, number];
    });
  }
  return out;
}

const PAPERS = visorPapers();

export function VisorLinks() {
  const meshes = useRef(new Map<string, Object3D>());
  const slide = useMemo(() => new Map<string, number>(), []);

  useFrame((state, dt) => {
    placeVisor(projectVisorPapers(state.camera, state.size.width, state.size.height));

    const hover = $visorHover.get();
    for (const p of PAPERS) {
      let mesh = meshes.current.get(p.id);
      if (!mesh) {
        mesh = state.scene.getObjectByName(`paper-${p.id}`);
        if (!mesh) continue;
        meshes.current.set(p.id, mesh);
      }
      const now = slide.get(p.id) ?? 0;
      const next = MathUtils.damp(now, hover === p.id ? SLIDE : 0, 16, dt);
      if (Math.abs(next - now) < 1e-6) continue;
      slide.set(p.id, next);
      mesh.position.copy(PAPER_SLIDE).multiplyScalar(next);
    }
    // After the camera moves (-100). Negative: a positive priority would stop R3F rendering.
  }, -50);

  return null;
}
