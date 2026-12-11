/** Mounts the route's streets once the routes chunk has loaded (a destination was chosen). */
import { useFrame } from '@react-three/fiber';
import { useState } from 'react';
import { trip, type RoutesModule } from './trip';

export function RouteStreets() {
  const [mod, setMod] = useState<RoutesModule | null>(trip.mod);
  useFrame(() => {
    if (!mod && trip.mod) setMod(trip.mod);
  });
  return mod ? <mod.Streets /> : null;
}
