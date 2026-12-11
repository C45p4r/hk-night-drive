/**
 * Draws the route's streets: the legs in view, as 100 m tiles like the Corridor's
 * treadmill (road/Treadmill.tsx), each placed in the world by its leg's `place`
 * (routes/trip.ts) and then relative to the eye. Shown are the there leg from about
 * 700 m before the car reaches it, the leg the car is on, and the back leg for a
 * while after the car has rejoined, so the mirrors see where it came from.
 */
import { useFrame } from '@react-three/fiber';
import { useEffect, useRef } from 'react';
import { Group, Matrix4, Mesh } from 'three/webgpu';
import { REFLECT } from '../look/wet';
import { TILE } from '../road/centreline';
import { roadMat, type RoadMaterial } from '../road/materials';
import { drive } from '../sim';
import { line } from './index';
import { buildStreetTile } from './streetTile';
import { trip, type Leg } from './trip';

const BEHIND = 2;
const AHEAD = 6;
/** The there leg shows from this far before the car reaches it (m). */
const PREVIEW = 700;
const REFLECTS = new Set<RoadMaterial>(['sodium', 'led', 'concrete', 'steel']);

type Tile = { key: string; leg: Leg; group: Group; world: Matrix4 };

function wanted(): { leg: Leg; centre: number }[] {
  const out: { leg: Leg; centre: number }[] = [];
  if (!trip.route) return out;
  if (trip.leg === 'there') out.push({ leg: 'there', centre: trip.ls });
  else if (trip.leg === 'back') out.push({ leg: 'back', centre: trip.ls });
  else {
    if (trip.placed.there && trip.destination && drive.s > trip.attachS - PREVIEW && drive.s <= trip.attachS) out.push({ leg: 'there', centre: 0 });
    if (trip.placed.back && drive.s < trip.showBackUntil) out.push({ leg: 'back', centre: line(trip.route, 'back').length });
  }
  return out;
}

export default function Streets() {
  const root = useRef<Group>(null);
  const tiles = useRef(new Map<string, Tile>());

  const free = (t: Tile) => {
    for (const o of t.group.children) if (o instanceof Mesh) o.geometry.dispose();
    t.group.removeFromParent();
    tiles.current.delete(t.key);
  };

  useEffect(
    () => () => {
      for (const t of [...tiles.current.values()]) free(t);
    },
    [],
  );

  useFrame(() => {
    const group = root.current;
    if (!group) return;
    const keep = new Set<string>();
    let budget = tiles.current.size ? 1 : Infinity;
    for (const { leg, centre } of wanted()) {
      const id = trip.route!;
      const l = line(id, leg);
      const last = Math.floor(l.length / TILE);
      const here = Math.floor(centre / TILE);
      const first = Math.max(0, here - BEHIND);
      const end = Math.min(last, here + AHEAD);
      for (let k = first; k <= end; k++) {
        const key = `${id}-${leg}-${k}`;
        keep.add(key);
        if (tiles.current.has(key)) continue;
        if (budget <= 0 && !(k === here)) continue;
        const world = l.matrixAt(k * TILE, 0, 0);
        const g = new Group();
        g.name = `street-${key}`;
        g.matrixAutoUpdate = false;
        const geometry = buildStreetTile(l, `${id}-${leg}`, k, world.clone().invert());
        for (const [m, geo] of Object.entries(geometry) as [RoadMaterial, NonNullable<(typeof geometry)[RoadMaterial]>][]) {
          const mesh = new Mesh(geo, roadMat[m]);
          mesh.name = m;
          mesh.matrixAutoUpdate = false;
          if (REFLECTS.has(m)) mesh.layers.enable(REFLECT);
          g.add(mesh);
        }
        group.add(g);
        tiles.current.set(key, { key, leg, group: g, world });
        budget--;
      }
    }
    for (const t of [...tiles.current.values()]) if (!keep.has(t.key)) free(t);
    const m = new Matrix4();
    for (const t of tiles.current.values()) {
      m.multiplyMatrices(trip.place[t.leg], t.world);
      t.group.matrix.multiplyMatrices(drive.worldToEye, m);
      t.group.matrixWorldNeedsUpdate = true;
    }
  }, -150);

  return <group ref={root} name="streets" />;
}
