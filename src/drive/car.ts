/**
 * The car's own systems, shared by the drive (sim, cluster, lighting) and the
 * cockpit's controls, which load in their own chunk (cockpit/). Plain objects,
 * read every frame; nothing here touches three.js.
 *
 * - Power: off → starting (the start-up sequence) → on. The car only turns off
 *   while parked; anything that sets off again starts it first.
 * - Drive mode (the dial), EV, TRC OFF, hazard, seat heaters and the climate panel.
 *   The climate panel's jobs on the site: temperature sets the rain, the fan sets
 *   the wipers (brief: Centre panel).
 */
import type { DriveMode } from './state';

export type Power = 'off' | 'starting' | 'on';
export type Airflow = 'face' | 'face-feet' | 'feet' | 'feet-screen';
export const AIRFLOWS: Airflow[] = ['face', 'face-feet', 'feet', 'feet-screen'];

export type AudioSource = 'radio' | 'media';
/** Volume steps on the audio unit. */
export const VOLUME_MAX = 40;
/** FM stations the RADIO button steps through (MHz). */
export const STATIONS = [96.9, 92.6, 88.1, 104.0];

export const CLIMATE_DEFAULTS = {
  /** Set temperatures (°C), passenger (left) and driver (right). */
  tempLeft: 22,
  tempRight: 22,
  /** Fan speed 0 (off) … 7. */
  fan: 3,
  auto: true,
  ac: true,
  recirc: false,
  dual: false,
  front: false,
  rear: false,
  airflow: 'face' as Airflow,
  /** S-FLOW: air to the front seats only (the button left of the display). */
  sFlow: false,
};

export const car = {
  power: 'on' as Power,
  /** Seconds since START was pressed, while starting. */
  startT: 0,
  /** Set off again as soon as the car is ready (a page closed while it was off). */
  pendingRejoin: false,
  mode: 'NORMAL' as DriveMode,
  /**
   * The shift lever's gear while driving (P is the P switch, shown while parked): D, B
   * (engine braking: the car slows harder off the pedals), N (no drive) or R (only
   * from a standstill, and there's nowhere to reverse to).
   */
  gear: 'D' as 'R' | 'N' | 'D' | 'B',
  ev: false,
  trcOff: false,
  hazard: false,
  /** Pull over and park at the next lay-by (P switch, P or Space, hazard). */
  pullOver: false,
  /** Seat heater levels 0–3: passenger (left), driver (right). */
  seatHeat: [0, 0] as [number, number],
  climate: { ...CLIMATE_DEFAULTS },
  /** FRONT defog runs the fan flat out until this time (performance.now() s), then gives back `fanBefore`. */
  defog: { until: 0, fanBefore: 3 },
  /**
   * The audio unit and the phone's player (audio/). `track` counts from 1 through the
   * visitor's playlist order; `position` and `duration` (s) are read back from the
   * stream; set `seek` (s) to jump, and the player clears it. Nothing sounds until
   * the visitor turns the sound on ($sound).
   */
  audio: {
    source: 'media' as AudioSource,
    volume: 12,
    muted: false,
    playing: true,
    track: 1,
    station: 0,
    position: 0,
    duration: 0,
    seek: -1,
  },
  /** The rear-view mirror's auto-dimming (its button has a green lamp). */
  autoDim: true,
  /** The driver's door mirror's aim from where it was set (degrees: + right, + up), set with the mirror switch. */
  mirror: { yaw: 0, pitch: 0 },
  /** Windows open (front right is the driver's): the cabin hears more of the road. Window lock stops the others. */
  windows: { 'front-right': false, 'front-left': false, 'rear-right': false, 'rear-left': false } as Record<string, boolean>,
  windowLock: false,
  locked: false,
  /** The wiper stalk asks for one mist wipe (Drizzle.tsx clears it). */
  wipeNow: false,
  /** The flasher's clock (s), kept by the drive; golden frames hold it. */
  flasherT: 0,
  /** A short message on the cluster's information line (drive mode, EV, …) until `until` (performance.now() s). */
  notice: { text: '', until: 0 },
};

/**
 * The start-up sequence, in seconds after START (brief: Press START): the cluster
 * lights and its needles sweep, the centre screen boots with its splash, READY
 * lights, the screens and the phone come on.
 */
export const START_UP = {
  backlight: [0, 0.35],
  sweepUp: [0.25, 1.05],
  sweepDown: [1.05, 1.85],
  ready: 1.85,
  splash: [0.3, 2.5],
  map: [2.5, 3.0],
  phone: 1.1,
  done: 3.0,
} as const;

const clamp01 = (x: number) => Math.min(1, Math.max(0, x));
/** Progress 0–1 through a [from, to] stretch of the start-up. */
export function startPhase([from, to]: readonly [number, number]): number {
  if (car.power === 'on') return 1;
  if (car.power === 'off') return 0;
  return clamp01((car.startT - from) / (to - from));
}

/** Press START: the car starts (from off). */
export function startCar() {
  if (car.power !== 'off') return;
  car.power = 'starting';
  car.startT = 0;
}

/** Turn the car off (only while parked; the cockpit checks). */
export function stopCar() {
  car.power = 'off';
  car.startT = 0;
  car.hazard = false;
}

export function notify(text: string, seconds = 2.2) {
  car.notice.text = text;
  car.notice.until = performance.now() / 1000 + seconds;
}

/** The current notice, or '' when it has run out. */
export function currentNotice(): string {
  return car.notice.text && performance.now() / 1000 < car.notice.until ? car.notice.text : '';
}

/** Temperatures the panel can set (°C); below and above read LO and HI. */
export const TEMP_MIN = 18;
export const TEMP_MAX = 28;

/** Rain on the glass relative to the tuned look, from the driver's set temperature. */
export function rainScale(): number {
  const c = car.climate;
  if (car.power !== 'on' || c.fan === 0) return 1;
  return Math.min(2.2, Math.max(0.15, 1 + (c.tempRight - 22) * 0.22));
}

/** Seconds between wipes relative to the tuned interval, from the fan speed (0 parks the wipers). */
export function wipeScale(): number {
  const fan = car.climate.fan;
  return fan === 0 ? Infinity : 3 / fan;
}

/** Indicator flasher: about 85 flashes a minute, lit for half of each. */
export function flasherOn(): boolean {
  return car.flasherT % (60 / 85) < 30 / 85;
}

/** Drive pace by mode: pedals and lane changes livelier in Sport, gentler in Eco. */
export function pace(): number {
  return car.mode === 'SPORT' ? 1.4 : car.mode === 'ECO' ? 0.7 : 1;
}

/** Panel lighting (button symbols, displays): 0 with the car off, fading in with the cluster at start-up. */
export function illumination(): number {
  return startPhase(START_UP.backlight);
}

/**
 * The visitor's local time, or a fixed 1:30 (as in the press photo) for golden
 * frames, so captures repeat. Set by golden.ts.
 */
export const clock = { fixed: null as Date | null };
export function now(): Date {
  return clock.fixed ?? new Date();
}

/** 12-hour h:mm, as the climate display and the phone show it. */
export function clockText(d = now()): string {
  return `${d.getHours() % 12 || 12}:${String(d.getMinutes()).padStart(2, '0')}`;
}
