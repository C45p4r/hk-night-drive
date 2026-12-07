/**
 * The cabin modelled in Blender (scripts/blender), exported as glTF and compressed
 * with meshopt (scripts/optimize-cabin.mjs) into public/models/cabin.glb. It is in
 * eye space like the blockout, so it mounts as it is.
 *
 * Each material slot in the model is named after a key of `mat` (materials.ts), and
 * the loader's own materials are swapped for those, so the model shares the cabin's
 * TSL materials, spill and glow with every code-built part. The loader and decoder
 * load in their own chunk, beside the scene.
 */
import { lazy, Suspense, use, useEffect } from 'react';
import type { Group, Material, Mesh } from 'three/webgpu';
import { publicUrl } from '../../lib/paths';
import { $cabinReady } from '../state';
import { mat } from './materials';

export const CABIN_MODEL_URL = publicUrl('models/cabin.glb');

type MatKey = keyof typeof mat;

async function load(): Promise<Group> {
  const [{ GLTFLoader }, { MeshoptDecoder }] = await Promise.all([
    import('three/addons/loaders/GLTFLoader.js'),
    import('three/addons/libs/meshopt_decoder.module.js'),
  ]);
  const gltf = await new GLTFLoader().setMeshoptDecoder(MeshoptDecoder).loadAsync(CABIN_MODEL_URL);
  const unknown = new Set<string>();
  gltf.scene.traverse((o) => {
    const mesh = o as Mesh;
    if (!mesh.isMesh) return;
    const own = mesh.material as Material;
    const key = own.name as MatKey;
    if (!(key in mat)) unknown.add(own.name);
    mesh.material = mat[key] ?? mat.shell;
    own.dispose();
  });
  if (unknown.size) console.warn(`cabin.glb: no cabin material named ${[...unknown].join(', ')}; using shell`);
  gltf.scene.name = 'cabin-model';
  return gltf.scene;
}

let model: Promise<Group> | undefined;

// The cockpit's controls, lamps and screens: their own chunk, fetched alongside the model.
const loadCockpit = () => import('../cockpit/Cockpit');
const Cockpit = lazy(loadCockpit);

/** Starts loading the model (once), so it can begin before the cabin mounts. */
export function preloadCabinModel(): Promise<Group> {
  if (!model) void loadCockpit();
  model ??= load();
  return model;
}

/** Suspends until the model is loaded; throws (to Cabin's boundary) if it can't be. */
export function CabinModel() {
  const scene = use(preloadCabinModel());
  useEffect(() => $cabinReady.set(true), []);
  return (
    <>
      <primitive object={scene} />
      <Suspense fallback={null}>
        <Cockpit model={scene} />
      </Suspense>
    </>
  );
}
