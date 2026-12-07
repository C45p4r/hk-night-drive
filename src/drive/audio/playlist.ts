/**
 * The phone's playlist (src/data/playlist.json, every track CC0 and in CREDITS.md), in an
 * order of the visitor's own. The first visit shuffles it with the visit's seed;
 * after that the order and the track they were on are remembered, and the track
 * starts again from the top (brief: Phone music player).
 */
import data from '../../data/playlist.json';
import { car, notify } from '../car';
import { storageKey } from '../../lib/paths';
import { hash, Rng, SEED } from '../rng';

export type Track = (typeof data.tracks)[number];
export const TRACKS: Track[] = data.tracks;

const KEY = storageKey('playlist');

/** Indices into TRACKS, in the visitor's order. */
export const order: number[] = [];

function load() {
  let saved: { order?: string[]; at?: string } = {};
  try {
    saved = JSON.parse(localStorage.getItem(KEY) ?? '{}');
  } catch {
    // Blocked storage: a fresh order every visit.
  }
  const known = (saved.order ?? []).map((file) => TRACKS.findIndex((t) => t.file === file)).filter((i, n, all) => i >= 0 && all.indexOf(i) === n);
  // Tracks added since the last visit go on the end, shuffled.
  const fresh = TRACKS.map((_, i) => i).filter((i) => !known.includes(i));
  const r = new Rng(hash('playlist', SEED));
  for (let i = fresh.length - 1; i > 0; i--) {
    const j = Math.floor(r.float() * (i + 1));
    [fresh[i], fresh[j]] = [fresh[j], fresh[i]];
  }
  order.push(...known, ...fresh);
  const at = order.findIndex((i) => TRACKS[i].file === saved.at);
  car.audio.track = at >= 0 ? at + 1 : 1;
}

function save() {
  try {
    localStorage.setItem(KEY, JSON.stringify({ order: order.map((i) => TRACKS[i].file), at: currentTrack().file }));
  } catch {
    // Not remembered.
  }
}

if (TRACKS.length) {
  load();
  save();
}

export function currentTrack(): Track {
  return TRACKS[order[car.audio.track - 1] ?? 0];
}

/** Skips forward or back through the playlist (wrapping), and names the track on the cluster. */
export function stepTrack(step: number) {
  const n = TRACKS.length;
  if (!n) return;
  car.audio.track = ((((car.audio.track - 1 + step) % n) + n) % n) + 1;
  car.audio.position = 0;
  car.audio.duration = 0;
  save();
  notify(currentTrack().title.toUpperCase(), 2.4);
}

/** ⏮: back to the top of the track, or to the one before if it's only just begun. */
export function previousTrack() {
  if (car.audio.position > 3) car.audio.seek = 0;
  else stepTrack(-1);
}

export function formatTime(s: number): string {
  if (!Number.isFinite(s) || s < 0) return '-:--';
  const m = Math.floor(s / 60);
  return `${m}:${String(Math.floor(s % 60)).padStart(2, '0')}`;
}
