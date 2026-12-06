/**
 * The cabin blockout: simple solids at the positions traced from T_12831, in eye
 * space, so the camera and layout can be proven before detailed modelling.
 * One component per part group. It stands in for the Blender cabin (CabinModel)
 * with `?cabin=blockout`, and if the model fails to load. The live parts (the
 * cluster screen, the visor card) are mounted by Cabin either way.
 */
import { useEffect } from 'react';
import { $cabinReady } from '../state';
import { CentreStack } from './CentreStack';
import { ClusterShell } from './Cluster';
import { Console } from './Console';
import { Dash } from './Dash';
import { Door } from './Door';
import { Overhead } from './Overhead';
import { RightVent } from './RightVent';
import { Wheel } from './Wheel';

export function Blockout() {
  useEffect(() => $cabinReady.set(true), []);
  return (
    <group name="cabin-blockout">
      <Dash />
      <CentreStack />
      <ClusterShell />
      <RightVent />
      <Console />
      <Door />
      <Overhead />
      <Wheel />
    </group>
  );
}
