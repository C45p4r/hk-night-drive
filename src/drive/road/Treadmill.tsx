/**
 * The endless road. About seven 100 m tiles exist at once (one behind the car, five
 * or six ahead); the tile that falls behind is freed and a new one is built at the
 * front. Every frame each tile is placed relative to the driver's eye on the CPU in
 * double precision, so nothing drifts however long the drive runs.
 *
 * The gantry repeats every loop as a real 3D object inside the tile that holds it,
 * signed for that loop's exit (road/exits.ts).
 */
import { useFrame } from '@react-three/fiber';
import { useEffect, useMemo, useRef } from 'react';
import { Group, Matrix4, Mesh } from 'three/webgpu';
import { drive } from '../sim';
import { buildGantries, disposeGantries } from '../signs/gantry';
import { matrixAt, releaseTilesBefore, TILE } from './centreline';
import { exitIndex } from './exits';
import { GANTRY_S, LOOP } from './layout';
import { roadMat, type RoadMaterial } from './materials';
import { buildTile } from './tile';
import { REFLECT } from '../look/wet';

/** What shows in the wet road: the bright and the tall, not the road surface itself. */
const REFLECTS = new Set<RoadMaterial>(['sodium', 'led', 'concrete', 'steel', 'cushion']);

const BEHIND = 1;
const AHEAD = 5;

type Tile = { k: number; group: Group; world: Matrix4 };

function makeTile(k: number, gantries: Group[]): Tile {
  const world = matrixAt(k * TILE, 0, 0);
  const toLocal = world.clone().invert();
  const group = new Group();
  group.name = `road-tile-${k}`;
  group.matrixAutoUpdate = false;
  const geometry = buildTile(k, toLocal);
  for (const [m, g] of Object.entries(geometry) as [RoadMaterial, NonNullable<(typeof geometry)[RoadMaterial]>][]) {
    const mesh = new Mesh(g, roadMat[m]);
    mesh.name = m;
    mesh.matrixAutoUpdate = false;
    if (REFLECTS.has(m)) mesh.layers.enable(REFLECT);
    group.add(mesh);
  }
  // The gantry, if this tile holds one.
  const loopStart = Math.floor((k * TILE) / LOOP) * LOOP;
  const gs = loopStart + GANTRY_S;
  if (gs >= k * TILE && gs < (k + 1) * TILE) {
    const g = gantries[exitIndex(gs)].clone();
    g.matrix.copy(toLocal).multiply(matrixAt(gs, 0, 0));
    g.matrixAutoUpdate = false;
    g.traverse((o) => o.layers.enable(REFLECT));
    group.add(g);
  }
  return { k, group, world };
}

function freeTile(t: Tile) {
  t.group.traverse((o) => {
    if (o instanceof Mesh && o.parent === t.group) o.geometry.dispose();
  });
  t.group.removeFromParent();
}

export function Treadmill() {
  const root = useRef<Group>(null);
  const tiles = useRef(new Map<number, Tile>());
  const gantries = useMemo(() => buildGantries(), []);

  useEffect(
    () => () => {
      for (const t of tiles.current.values()) freeTile(t);
      tiles.current.clear();
      disposeGantries(gantries);
    },
    [gantries],
  );

  useFrame(() => {
    const group = root.current;
    if (!group) return;
    const here = Math.floor(drive.s / TILE);
    const first = Math.max(0, here - BEHIND);
    const last = here + AHEAD;

    for (const [k, t] of tiles.current) {
      if (k < first || k > last) {
        freeTile(t);
        tiles.current.delete(k);
      }
    }
    // Build what's missing: all at once at the start or after a jump (golden presets),
    // otherwise at most one tile per frame so a new tile never costs a dropped frame.
    let budget = tiles.current.has(here) ? 1 : Infinity;
    for (let k = first; k <= last && budget > 0; k++) {
      if (tiles.current.has(k)) continue;
      const t = makeTile(k, gantries);
      tiles.current.set(k, t);
      group.add(t.group);
      budget--;
    }
    releaseTilesBefore(first - 1);

    for (const t of tiles.current.values()) {
      t.group.matrix.multiplyMatrices(drive.worldToEye, t.world);
      t.group.matrixWorldNeedsUpdate = true;
    }
  }, -150);

  return <group ref={root} name="road" />;
}
