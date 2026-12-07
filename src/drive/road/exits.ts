/**
 * The exits the loop's slip road stands for, westbound, one per loop in turn. The
 * destinations are the Island Eastern Corridor's own, from the exit tables in the
 * English and Chinese Wikipedia articles (docs/refs/README.md):
 *
 * - Exit 5: Kowloon (East) and the Eastern Harbour Crossing, Route 2.
 * - Exit 6: North Point.
 * - Exit 6B: Causeway Bay and Wan Chai. The table also lists Happy Valley and
 *   Kowloon (Central); a lane panel has room for two.
 *
 * Straight on is Route 4 to Central, by the Central–Wan Chai Bypass.
 */
import { loopIndex } from './layout';

export type Destination = { english: string; chinese: string };

export type Exit = {
  /** Exit number, white on a black plate. */
  number: string;
  /** Route number on a yellow shield, where the exit joins a numbered route. */
  route?: string;
  destinations: Destination[];
};

export const EXITS: readonly Exit[] = [
  {
    number: '5',
    route: '2',
    destinations: [
      { english: 'Kowloon (East)', chinese: '九龍（東）' },
      { english: 'Eastern Harbour Crossing', chinese: '東區海底隧道' },
    ],
  },
  { number: '6', destinations: [{ english: 'North Point', chinese: '北角' }] },
  {
    number: '6B',
    destinations: [
      { english: 'Causeway Bay', chinese: '銅鑼灣' },
      { english: 'Wan Chai', chinese: '灣仔' },
    ],
  },
];

/** Where the mainline goes. */
export const MAINLINE = { route: '4', destinations: [{ english: 'Central', chinese: '中環' }] as Destination[] };

/** Which of EXITS the loop holding `s` (absolute metres) stands for. */
export function exitIndex(s: number): number {
  const n = loopIndex(s) % EXITS.length;
  return n < 0 ? n + EXITS.length : n;
}

export function exitAt(s: number): Exit {
  return EXITS[exitIndex(s)];
}
