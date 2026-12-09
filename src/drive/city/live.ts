/**
 * What the city chunk (City.tsx, loaded on its own) shares with the main drive chunk:
 * the signs beside the road as light sources for the cabin's spill, and whether the
 * city is in yet (golden frames wait for it).
 */
import type { SignLight } from './kit';

export const cityLive = {
  /** Signs of each live city tile, in world space, keyed by tile. */
  signs: new Map<number, SignLight[]>(),
  /** The first tiles and the shore are built. */
  ready: false,
};

/** The signs beside the road right now, in world space, as light sources (for the cabin's spill). */
export function* liveSigns(): Generator<SignLight> {
  for (const list of cityLive.signs.values()) yield* list;
}
