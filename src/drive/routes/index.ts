/** The routes chunk: the route data and the street lines made from it, one per leg, made once. */
import { ROUTE_DATA } from './data';
import { StreetLine } from './street';
import type { RouteId } from './types';
import type { Leg } from './trip';

export { ROUTE_DATA, StreetLine };

const lines = new Map<string, StreetLine>();

export function line(id: RouteId, leg: Leg): StreetLine {
  const key = `${id}-${leg}`;
  let l = lines.get(key);
  if (!l) {
    l = new StreetLine(ROUTE_DATA[id][leg], leg);
    lines.set(key, l);
  }
  return l;
}
export { default as Streets } from './Streets';
