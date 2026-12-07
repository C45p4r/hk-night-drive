/**
 * Instrument cluster: recessed in its binnacle under an arched hood, behind the
 * wheel (whose rim hides the lower edge, as from the real seat). The dials are a
 * live canvas texture fed from the drive snapshot. `Cluster` is that screen, which
 * stays code-built; the binnacle and hood come from the cabin model (or, in the
 * blockout, from `ClusterShell`).
 */
import { useFrame } from '@react-three/fiber';
import { useEffect, useMemo } from 'react';
import { MeshBasicMaterial } from 'three/webgpu';
import { car, currentNotice, flasherOn, START_UP, startPhase } from '../car';
import { exitAt } from '../road/exits';
import { gantryAhead } from '../road/layout';
import { drive } from '../sim';
import { $drive } from '../state';
import { CLUSTER_RECT, ClusterTexture, type ClusterState } from './clusterTexture';
import { faces } from './faces';
import { mat } from './materials';
import { Meshes, type MeshSpec } from './parts';
import { outline } from './trace';

function buildShell(): MeshSpec[] {
  // The blockout's binnacle and hood. The Blender cabin has its own.
  const { cluster, clusterHood } = faces;
  const hood = outline('M518 366 Q556 298 704 294 Q866 298 908 366 L890 370 Q850 316 704 313 Q576 316 536 370 Z');
  return [
    {
      name: 'cluster-binnacle',
      geometry: cluster.slab(outline('M520 472 L524 362 Q560 302 704 298 Q862 302 904 362 L902 472 Z'), -0.03),
      material: mat.recess,
    },
    { name: 'cluster-hood', geometry: clusterHood.slab(hood, -0.12), material: mat.shellLight },
  ];
}

/** The blockout's binnacle and hood around the cluster screen. */
export function ClusterShell() {
  return <Meshes build={buildShell} />;
}

/** What the cluster shows, from the drive snapshot and the car's systems (car.ts). */
const ease = (t: number) => t * t * (3 - 2 * t);

function clusterState(): ClusterState {
  const d = $drive.get();
  const on = car.power !== 'off';
  const parked = d.phase === 'parked';
  // Start-up: the needle sweeps to the end stop and back while the backlight fades in.
  const sweep = car.power === 'starting' ? ease(startPhase(START_UP.sweepUp)) * (1 - ease(startPhase(START_UP.sweepDown))) : 0;
  const hybrid = car.power === 'starting' ? sweep * 2 - 1 : parked ? 0 : Math.max(-1, Math.min(car.ev ? 0.3 : 1, 0.12 + drive.accel / 2.2));

  // The exit lane leads to the next gantry's exit; the mainline is Route 4.
  const lane = d.lane === 1 ? `EXIT ${exitAt(drive.s + gantryAhead(drive.s)).number} LANE` : 'ROUTE 4';
  let status = d.gantryMetres >= 0 ? `GANTRY ${Math.round(d.gantryMetres / 10) * 10} m · ${lane}` : lane;
  if (car.pullOver && !parked) status = 'PULLING OVER · NEXT LAY-BY';
  else if (d.phase === 'exiting') status = 'LAY-BY AHEAD';
  else if (parked) status = 'PARKED';

  const lit = flasherOn();
  return {
    speedKmh: car.power === 'starting' ? sweep * 220 : d.speedKmh,
    readoutKmh: d.speedKmh,
    gear: on ? d.gear : 'P',
    mode: car.mode,
    hybrid,
    fuel: 0.68,
    midLine: currentNotice() || status,
    ready: car.power === 'on' || (car.power === 'starting' && car.startT >= START_UP.ready),
    ev: car.ev,
    trcOff: car.trcOff,
    left: lit && (car.hazard || (on && d.signal < 0)),
    right: lit && (car.hazard || (on && d.signal > 0)),
    backlight: car.power === 'off' ? 0 : startPhase(START_UP.backlight),
    security: car.power === 'off' && performance.now() % 2400 < 160,
  };
}

export function Cluster() {
  const display = useMemo(() => new ClusterTexture(), []);
  const screen = useMemo(() => {
    const { x0, y0, x1, y1 } = CLUSTER_RECT;
    return {
      geometry: faces.cluster.quad(x0, y0, x1, y1, 0.002),
      material: new MeshBasicMaterial({ map: display.texture }),
    };
  }, [display]);
  useEffect(
    () => () => {
      screen.geometry.dispose();
      screen.material.dispose();
      display.texture.dispose();
    },
    [screen, display],
  );

  let lastDraw = 0;
  useFrame((state) => {
    const now = state.clock.elapsedTime;
    if (now - lastDraw < 1 / 30) return;
    lastDraw = now;
    display.draw(clusterState());
  });

  return (
    <group name="cluster">
      <mesh name="cluster-screen" geometry={screen.geometry} material={screen.material} />
    </group>
  );
}
