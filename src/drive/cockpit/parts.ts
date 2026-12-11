/**
 * The cockpit's handles on the cabin model: each control found by its part name
 * (scripts/blender: `part=` and `group=`), its meshes, and its own copies of the
 * materials it lights, so one LED can glow while the rest of the panel stays dark.
 *
 * Presses push a part a couple of millimetres away from the eye and let it spring
 * back. Everything is in eye space, where the model already sits.
 */
import { Box3, Color, type Material, type Mesh, MeshBasicMaterial, type Object3D, Vector3 } from 'three/webgpu';

export type Part = {
  name: string;
  root: Object3D;
  meshes: Mesh[];
  centre: Vector3;
  /** Unit vector from the eye through the part's centre; a press pushes the part along it. */
  dir: Vector3;
  base: Vector3;
  /** 0 … 1: how far in the part is pushed right now. */
  press: number;
  held: boolean;
  /** An extra shift (the Remote Touch following a drag); set `moved` after changing it. */
  offset: Vector3;
  moved: boolean;
};

/** How far a press pushes a part (m). */
const TRAVEL = 0.0022;

export function findPart(root: Object3D, name: string): Part | null {
  const node = root.getObjectByName(name);
  if (!node) return null;
  const meshes: Mesh[] = [];
  node.traverse((o) => {
    if ((o as Mesh).isMesh) meshes.push(o as Mesh);
  });
  // In eye space: the meshes' own positions are quantized, with their node scaling them back.
  node.updateWorldMatrix(true, true);
  const box = new Box3().setFromObject(node);
  const centre = box.getCenter(new Vector3());
  return {
    name,
    root: node,
    meshes,
    centre,
    dir: centre.clone().normalize(),
    base: node.position.clone(),
    press: 0,
    held: false,
    offset: new Vector3(),
    moved: false,
  };
}

/** Moves pressed parts in and lets released ones spring back. */
export function animatePress(part: Part, dt: number) {
  const before = part.press;
  part.press = part.held ? 1 : Math.max(0, part.press - dt / 0.12);
  if (part.press === before && !part.moved) return;
  part.moved = false;
  part.root.position
    .copy(part.base)
    .addScaledVector(part.dir, TRAVEL * part.press)
    .add(part.offset);
}

/** A lamp: one mesh's material, cloned so it can be lit on its own. */
export type Lamp = { material: MeshBasicMaterial; off: Color };

const owned: { mesh: Mesh; original: Material; copy: Material }[] = [];

/** Gives the part's mesh that uses material `key` its own copy of it. Null if there's none. */
export function lamp(part: Part | null, key: string): Lamp | null {
  const mesh = part?.meshes.find((m) => (m.material as Material).name === key);
  if (!mesh) return null;
  const original = mesh.material as MeshBasicMaterial;
  const material = original.clone();
  mesh.material = material;
  owned.push({ mesh, original, copy: material });
  return { material, off: original.color.clone() };
}

/** Puts a mesh's material back to the shared one (on unmount). */
export function restoreMaterials() {
  // Newest first, so a mesh swapped more than once ends up with its first material.
  for (const { mesh, original, copy } of owned.splice(0).reverse()) {
    mesh.material = original;
    copy.dispose();
  }
}

/** Gives a mesh a material of its own (the mirror glass), put back on unmount. */
export function replaceMaterial(mesh: Mesh, material: Material) {
  owned.push({ mesh, original: mesh.material as Material, copy: material });
  mesh.material = material;
}

/** Swaps a display mesh's material for one showing `map`. */
export function showOn(part: Part | null, material: MeshBasicMaterial): boolean {
  const mesh = part?.meshes[0];
  if (!mesh) return false;
  owned.push({ mesh, original: mesh.material as Material, copy: material });
  mesh.material = material;
  return true;
}

/**
 * A display quad's size in metres, from its UVs (u right, v down in glTF): the
 * distance from the (0, 0) corner to the (1, 0) and (0, 1) corners, in eye space.
 */
export function displaySize(part: Part | null): { width: number; height: number } {
  const mesh = part?.meshes[0];
  const pos = mesh?.geometry.getAttribute('position');
  const uv = mesh?.geometry.getAttribute('uv');
  if (!mesh || !pos || !uv) return { width: 1, height: 0.4 };
  const corner = (u: number, v: number) => {
    for (let i = 0; i < uv.count; i++) {
      if (Math.abs(uv.getX(i) - u) < 0.01 && Math.abs(uv.getY(i) - v) < 0.01) return new Vector3().fromBufferAttribute(pos, i);
    }
    return new Vector3();
  };
  mesh.updateWorldMatrix(true, false);
  const o = corner(0, 0).applyMatrix4(mesh.matrixWorld);
  return { width: corner(1, 0).applyMatrix4(mesh.matrixWorld).distanceTo(o), height: corner(0, 1).applyMatrix4(mesh.matrixWorld).distanceTo(o) };
}

/** Sets a lamp to `color` × `level` (linear; above 1 it blooms), or to its unlit colour at level 0. */
export function light(l: Lamp | null, color: Color, level: number) {
  if (!l) return;
  if (level <= 0) l.material.color.copy(l.off);
  else l.material.color.copy(color).multiplyScalar(level);
}
