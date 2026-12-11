/**
 * A trip off the Corridor (M7): the destination the visitor chose, and the leg of its
 * route the car is on. Small and always loaded; the route data, the street lines and
 * the street tiles load with routes/index.ts once a destination is chosen.
 *
 * How a leg meets the endless Corridor: the "there" leg leaves from the exit lane
 * where the slip road is fully apart (SPLIT.divergeTo) in a loop that stands for the
 * route's exit; the "back" leg arrives at the slip road where it starts to come back
 * (SPLIT.mergeFrom) a couple of loops further on, and the car merges into the
 * mainline from there. While the car is on a leg, `drive.s` holds still at that
 * Corridor point, so everything placed along the Corridor (road, traffic, far frame)
 * stays put around it, and the leg is placed in the world by `place`.
 */
import { Matrix4 } from 'three/webgpu';
import type { RouteId } from './types';

export type RoutesModule = typeof import('./index');

/** The destinations, in the order the picker steps through them (names as on the TD and OSM). */
export const DESTINATIONS: readonly { id: RouteId; en: string; zh: string; area: string; exit: '6' | '6B' }[] = [
  { id: 'A', en: 'Tin Hau Car Park', zh: '天后停車場', area: 'Tin Hau', exit: '6B' },
  { id: 'B', en: 'City Garden car park', zh: '城市花園停車場', area: 'North Point', exit: '6' },
  { id: 'C', en: 'Lai Tak Tsuen car park', zh: '勵德邨停車場', area: 'Tai Hang', exit: '6B' },
];

export type Leg = 'there' | 'back';

export const trip = {
  destination: null as RouteId | null,
  mod: null as RoutesModule | null,
  /** The leg the car is on, and how far along it (m). */
  leg: null as Leg | null,
  ls: 0,
  /** Leg space → world, per leg, and whether it has been worked out for this trip. */
  place: { there: new Matrix4(), back: new Matrix4() },
  placed: { there: false, back: false },
  /** Corridor s (absolute) where the there leg leaves and the back leg joins. */
  attachS: 0,
  joinS: 0,
  /** The route the placed legs belong to (kept after the destination clears, while the back leg is still drawn). */
  route: null as RouteId | null,
  /** Once back on the Corridor, the back leg stays drawn behind the car until here (absolute s). */
  showBackUntil: -Infinity,
};

let loading: Promise<RoutesModule> | null = null;

export function loadRoutes(): Promise<RoutesModule> {
  loading ??= import('./index').then((m) => (trip.mod = m));
  return loading;
}

/** Choose a destination (or none). Changing it mid-trip only takes effect back on the Corridor. */
export function chooseDestination(id: RouteId | null) {
  if (trip.leg) return false;
  trip.destination = id;
  trip.placed.there = false;
  trip.placed.back = false;
  if (id) void loadRoutes();
  return true;
}

export function destinationInfo(id = trip.destination) {
  return DESTINATIONS.find((d) => d.id === id) ?? null;
}

/** Step to the next destination (none, then each in turn). Returns the new one, or false mid-trip. */
export function cycleDestination(): RouteId | null | false {
  const order: (RouteId | null)[] = [null, ...DESTINATIONS.map((d) => d.id)];
  const next = order[(order.indexOf(trip.destination) + 1) % order.length];
  return chooseDestination(next) ? next : false;
}

/** Says it on the cluster and to screen readers (the page's status line). */
export function announceDestination(notify: (text: string, seconds?: number) => void) {
  const d = destinationInfo();
  notify(d ? `TO ${d.en.toUpperCase()} · EXIT ${d.exit}` : 'NO DESTINATION', 3);
  const el = document.querySelector<HTMLElement>('[data-drive-status]');
  if (el) el.textContent = d ? `Destination: ${d.en}, ${d.area}, by exit ${d.exit}. Autopilot will take the exit.` : 'No destination. Autopilot stays on the Corridor.';
}

/** Forget the trip (a jump in the drive: the intro ending, a golden preset). */
export function resetTrip() {
  trip.leg = null;
  trip.ls = 0;
  trip.placed.there = false;
  trip.placed.back = false;
  trip.showBackUntil = -Infinity;
}
