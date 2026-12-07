/**
 * The music: one <audio> element streaming the playlist's AAC files through the Web
 * Audio graph (so the car's volume, mute, the fade at start-up and the duck under a
 * page are gains, which iOS honours, unlike element.volume).
 *
 * It follows `car.audio` once a frame, as the cluster does: the cockpit, the wheel and
 * the OS's media keys (Media Session) only change that state. A track loads when it's
 * about to play, never ahead.
 *
 *   element → music gain (volume × mute × fade × duck) → master → speakers
 */
import { car, START_UP } from '../car';
import { $about, $sound } from '../state';
import { publicUrl } from '../../lib/paths';
import { artworkUrl } from './artwork';
import { currentTrack, previousTrack, stepTrack } from './playlist';

/** Under a parked page the music drops to this (brief: ducks under a parked page). */
const DUCK = 0.3;
/** Seconds for the music to fade in once the car has started, and for play / pause. */
const FADE_START = 2.5;
const FADE_TAP = 0.25;

/**
 * The car's volume steps as gain: 24 is the files as mastered, 12 (the default) about
 * 7 dB down, 40 about 5 dB up (the master's limiter keeps it from clipping).
 */
export function volumeGain(volume: number): number {
  return Math.pow(Math.max(0, volume) / 24, 1.15);
}

/** An element can only be wired into the graph once, so its source node outlives the player. */
const sources = new WeakMap<HTMLAudioElement, MediaElementAudioSourceNode>();

export class Music {
  readonly gain: GainNode;
  private source: MediaElementAudioSourceNode;
  private loaded = '';
  private fade = 0;
  private fadeTime = FADE_TAP;
  private lastGain = -1;
  private errors = 0;
  private sessionAt = 0;
  private wasOn = false;
  private disposers: (() => void)[] = [];

  constructor(
    private ctx: AudioContext,
    private element: HTMLAudioElement,
    out: AudioNode,
  ) {
    let source = sources.get(element);
    if (!source) {
      source = ctx.createMediaElementSource(element);
      sources.set(element, source);
    }
    this.source = source;
    this.gain = ctx.createGain();
    this.gain.gain.value = 0;
    this.source.connect(this.gain).connect(out);

    const on = <K extends keyof HTMLMediaElementEventMap>(type: K, fn: () => void) => {
      element.addEventListener(type, fn);
      this.disposers.push(() => element.removeEventListener(type, fn));
    };
    on('ended', () => {
      if (!this.loaded) return;
      stepTrack(1);
    });
    on('playing', () => {
      this.errors = 0;
    });
    on('error', () => {
      if (!this.loaded) return;
      // Offline or a missing file: try the next one, but give up after a lap.
      this.loaded = '';
      if (++this.errors < 12) setTimeout(() => stepTrack(1), 800);
      else car.audio.playing = false;
    });
    this.mediaSession();
  }

  /** Should the music be audible right now? */
  private wanted(): boolean {
    const a = car.audio;
    const powered = car.power === 'on' || (car.power === 'starting' && car.startT >= START_UP.phone);
    return $sound.get() && powered && a.source === 'media' && a.playing;
  }

  update(dt: number) {
    const a = car.audio;
    const el = this.element;
    const track = currentTrack();
    if (!track) return;
    const want = this.wanted();

    // A fresh start (car started, or sound turned on) fades in slowly; taps quickly.
    const poweredOn = car.power !== 'off';
    if (poweredOn && !this.wasOn) this.fadeTime = FADE_START;
    this.wasOn = poweredOn;

    if (want && this.loaded !== track.file) {
      this.loaded = track.file;
      el.preload = 'auto';
      el.src = publicUrl(track.file);
      this.setMetadata();
    }
    if (a.seek >= 0) {
      if (this.loaded === track.file && Number.isFinite(el.duration)) el.currentTime = Math.min(a.seek, el.duration - 0.25);
      else if (a.seek === 0) el.currentTime = 0;
      a.seek = -1;
    }

    if (want) {
      if (el.paused && this.loaded) el.play().catch(() => {});
      this.fade = Math.min(1, this.fade + dt / this.fadeTime);
      if (this.fade >= 1) this.fadeTime = FADE_TAP;
    } else {
      this.fade = Math.max(0, this.fade - dt / FADE_TAP);
      if (this.fade === 0 && !el.paused) el.pause();
    }

    const duck = $about.get() ? DUCK : 1;
    const target = (a.muted ? 0 : volumeGain(a.volume)) * this.fade * this.fade * duck;
    if (Math.abs(target - this.lastGain) > 0.002) {
      this.gain.gain.setTargetAtTime(target, this.ctx.currentTime, 0.05);
      this.lastGain = target;
    }

    if (this.loaded === track.file) {
      a.position = el.currentTime;
      a.duration = Number.isFinite(el.duration) ? el.duration : 0;
    }
    this.sessionState();
  }

  private setMetadata() {
    if (!('mediaSession' in navigator)) return;
    const t = currentTrack();
    navigator.mediaSession.metadata = new MediaMetadata({
      title: t.title,
      artist: t.artist,
      album: t.album,
      artwork: [{ src: artworkUrl(t), sizes: '256x256', type: 'image/png' }],
    });
  }

  /** The OS's own now-playing controls and media keys. */
  private mediaSession() {
    if (!('mediaSession' in navigator)) return;
    const a = car.audio;
    const handlers: [MediaSessionAction, MediaSessionActionHandler][] = [
      [
        'play',
        () => {
          a.source = 'media';
          a.playing = true;
        },
      ],
      ['pause', () => (a.playing = false)],
      ['stop', () => (a.playing = false)],
      ['previoustrack', () => previousTrack()],
      ['nexttrack', () => stepTrack(1)],
      ['seekto', (d) => d.seekTime != null && (a.seek = d.seekTime)],
      ['seekbackward', (d) => (a.seek = Math.max(0, a.position - (d.seekOffset ?? 10)))],
      ['seekforward', (d) => (a.seek = a.position + (d.seekOffset ?? 10))],
    ];
    for (const [action, fn] of handlers) {
      try {
        navigator.mediaSession.setActionHandler(action, fn);
      } catch {
        // Not supported here.
      }
    }
    this.disposers.push(() => {
      for (const [action] of handlers) {
        try {
          navigator.mediaSession.setActionHandler(action, null);
        } catch {
          // Not supported here.
        }
      }
      navigator.mediaSession.metadata = null;
    });
  }

  private sessionState() {
    if (!('mediaSession' in navigator)) return;
    const now = performance.now();
    if (now - this.sessionAt < 1000) return;
    this.sessionAt = now;
    const a = car.audio;
    const playing = !this.element.paused;
    navigator.mediaSession.playbackState = this.loaded ? (playing ? 'playing' : 'paused') : 'none';
    if (a.duration > 0) {
      try {
        navigator.mediaSession.setPositionState({ duration: a.duration, position: Math.min(a.position, a.duration), playbackRate: 1 });
      } catch {
        // Ignore a position past the end while a track changes.
      }
    }
  }

  dispose() {
    this.element.pause();
    this.disposers.forEach((d) => d());
    this.source.disconnect();
    this.gain.disconnect();
  }
}
