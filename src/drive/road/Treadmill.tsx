/**
 * The endless road. About eight 100 m tiles exist at once (two behind the car, for the mirrors, five
 * or six ahead); the tile that falls behind is freed and a new one is built at the
 * front. Every frame each tile is placed relative to the driver's eye on the CPU in
 * double precision, so nothing drifts however long the drive runs.
 *
 * The gantries (four a loop) are real 3D objects inside the tiles that hold them,
 * signed for that loop's exit (road/exits.ts).
 */
import { useFrame } from '@react-three/fiber';
import { useEffect, useMemo, useRef } from 'react';
import { Group, Matrix4, Mesh } from 'three/webgpu';
import { drive } from '../sim';
import { buildGantries, disposeGantries, gantryKey, type Gantries } from '../signs/gantry';
import { buildJti, buildRoadsideAtlas, disposeJti, jtisBetween, roadsideMaterial, roadsideSigns, type RoadsideAtlas } from '../signs/roadside';
import type { MeshBasicMaterial } from 'three/webgpu';
import { matrixAt, releaseTilesBefore, TILE } from './centreline';
import { exitIndex } from './exits';
import { gantriesBetween } from './layout';
import { roadMat, type RoadMaterial } from './materials';
import { buildTile } from './tile';
import { REFLECT } from '../look/wet';

/** What shows in the wet road: the bright and the tall, not the road surface itself. */
const REFLECTS = new Set<RoadMaterial>(['sodium', 'led', 'concrete', 'steel', 'cushion', 'barrier']);

const BEHIND = 2;
const AHEAD = 5;

type Tile = { k: number; group: Group; world: Matrix4 };

type Kit = { gantries: Gantries; atlas: RoadsideAtlas; signs: MeshBasicMaterial };

function makeTile(k: number, kit: Kit): Tile {
  const { gantries } = kit;
  const world = matrixAt(k * TILE, 0, 0);
  const toLocal = world.clone().invert();
  const group = new Group();
  group.name = `road-tile-${k}`;
  group.matrixAutoUpdate = false;
  const roadside = roadsideSigns(k * TILE, (k + 1) * TILE, toLocal, kit.atlas);
  const geometry = buildTile(k, toLocal, roadside.posts);
  if (roadside.faces) {
    const mesh = new Mesh(roadside.faces, kit.signs);
    mesh.name = 'roadside-signs';
    mesh.matrixAutoUpdate = false;
    mesh.layers.enable(REFLECT);
    group.add(mesh);
  }
  for (const [m, g] of Object.entries(geometry) as [RoadMaterial, NonNullable<(typeof geometry)[RoadMaterial]>][]) {
    const mesh = new Mesh(g, roadMat[m]);
    mesh.name = m;
    mesh.matrixAutoUpdate = false;
    if (REFLECTS.has(m)) mesh.layers.enable(REFLECT);
    group.add(mesh);
  }
  // The gantries this tile holds.
  for (const { s: gs, kind } of gantriesBetween(k * TILE, (k + 1) * TILE)) {
    const g = gantries.get(gantryKey(exitIndex(gs), kind))!.clone();
    g.matrix.copy(toLocal).multiply(matrixAt(gs, 0, 0));
    g.matrixAutoUpdate = false;
    g.traverse((o) => o.layers.enable(REFLECT));
    group.add(g);
  }
  // The journey time indicator, in the loops that have one.
  for (const js of jtisBetween(k * TILE, (k + 1) * TILE)) {
    const j = buildJti(js);
    j.updateMatrixWorld(true);
    j.matrix.copy(toLocal).multiply(matrixAt(js, 0, 0));
    j.matrixAutoUpdate = false;
    j.traverse((o) => {
      o.layers.enable(REFLECT);
      if (o !== j) {
        o.updateMatrix();
        o.matrixAutoUpdate = false;
      }
    });
    group.add(j);
  }
  return { k, group, world };
}

function freeTile(t: Tile) {
  t.group.traverse((o) => {
    if (o instanceof Mesh && o.parent === t.group) o.geometry.dispose();
  });
  for (const o of t.group.children) if (o.name === 'jti') disposeJti(o as Group);
  t.group.removeFromParent();
}

export function Treadmill() {
  const root = useRef<Group>(null);
  const tiles = useRef(new Map<number, Tile>());
  const kit = useMemo<Kit>(() => {
    const atlas = buildRoadsideAtlas();
    return { gantries: buildGantries(), atlas, signs: roadsideMaterial(atlas) };
  }, []);

  useEffect(
    () => () => {
      for (const t of tiles.current.values()) freeTile(t);
      tiles.current.clear();
      disposeGantries(kit.gantries);
      kit.atlas.texture.dispose();
      kit.signs.dispose();
    },
    [kit],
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
      const t = makeTile(k, kit);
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
