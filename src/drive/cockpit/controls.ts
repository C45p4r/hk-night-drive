/**
 * What every control in the cockpit does (brief: Instrument cluster, Centre panel).
 * Keyed by the model's part names. A control can act on press, while held (pedals,
 * the Remote Touch), or on the scroll wheel (the audio knobs); `label` is the hover
 * tooltip.
 *
 * The car's jobs in the drive: the hazard pulls over, the P switch parks, the shift
 * lever works its real gate (R, N, D, B; D or B set off), the mirror switch aims the
 * door mirror, the window switches open the cabin to the road's noise,
 * POWER turns the car off and on (only while parked), the drive-mode dial sets the
 * pace and the cluster colour, temperature sets the rain and the fan the wipers, and
 * the centre screen pulls over or opens About this drive.
 */
import { announceDestination, cycleDestination } from '../routes/trip';
import { type Airflow, AIRFLOWS, car, notify, startCar, STATIONS, stopCar, TEMP_MAX, TEMP_MIN, VOLUME_MAX } from '../car';
import { introHooks } from '../intro/state';
import { changeLane, drive, pullOver, rejoin, touch } from '../sim';
import { $about, type DriveMode } from '../state';
import { soundOn } from '../audio/unlock';
import { previousTrack, stepTrack } from '../audio/playlist';
import { nav, type Target } from './navScreen';
import { phoneAction } from './phone';
import { audioNotice } from './screens';
import { dragWheel, grabWheel, releaseWheel } from './steering';

export type Press = {
  /** Where the press landed across the part, −1 (left edge) … 1 (right edge), and −1 (bottom) … 1 (top), on screen. */
  across: number;
  up: number;
  /** The display's texture coordinates under the pointer (0 … 1, v down), for the screens. */
  uv?: { u: number; v: number };
};

export type Control = {
  label: string | (() => string);
  press?: (p: Press) => void;
  /** Held controls: `down` on press, `move` with the pointer's travel (CSS px), `up` on release with the whole push. */
  hold?: { down: (p: Press) => void; move?: (dx: number, dy: number) => void; up: (moved: boolean, dx: number, dy: number) => void };
  wheel?: (step: -1 | 1) => void;
  /** Pressing doesn't move the part (displays, the phone mount). */
  still?: boolean;
};

/** Screen actions the cockpit hands in (it owns the centre screen's canvas). */
export const screenHooks = {
  moveCursorBy: (_dx: number, _dy: number) => {},
  moveCursorTo: (_u: number, _v: number) => {},
};

const on = () => car.power === 'on';
const parked = () => drive.phase === 'parked';

/** Acts on a centre-screen target: pull over at the next lay-by, open About this drive, or back to the map. */
function open(target: Target | null) {
  if (!target) return;
  nav.menu = false;
  if (target.kind === 'layby') {
    if (on() && !parked()) pullOver();
  } else if (target.kind === 'about') $about.set(true);
  else if (target.kind === 'destination' && on()) {
    if (cycleDestination() === false) notify('ON THE WAY · CHANGE BACK ON THE CORRIDOR', 2.5);
    else announceDestination(notify);
  }
}

/** Sets off from the lay-by. */
function setOff() {
  if (parked()) rejoin();
}

export type Gate = 'R' | 'N' | 'D' | 'B' | null;

/**
 * Where a push of the CT200h's lever goes, from its home position (screen px, y down):
 * left and up is R, left is N, left and down is D, straight down is B. Too short a
 * push is a click (null).
 */
export function gateOf(dx: number, dy: number): Gate {
  if (Math.hypot(dx, dy) < 14) return null;
  const left = dx < -10;
  if (!left) return dy > 10 ? 'B' : dy < -10 ? 'R' : null;
  if (dy < -Math.abs(dx) * 0.4) return 'R';
  if (dy > Math.abs(dx) * 0.4) return 'D';
  return 'N';
}

/** The lever's gear, where it applies. A momentary lever: it springs back home after each push. */
function shift(gate: Exclude<Gate, null>) {
  if (gate === 'D' && introHooks.shift?.()) return;
  if (!on()) {
    notify(car.power === 'off' ? 'PRESS POWER FIRST' : 'NOT READY');
    return;
  }
  if (gate === 'R') {
    notify(drive.v > 0.5 ? 'STOP TO SELECT R' : 'NO REVERSING IN THE LAY-BY');
    return;
  }
  if (gate === 'N') {
    if (parked()) return notify('N');
    car.gear = 'N';
    touch();
    notify('N: NO DRIVE, COASTING');
    return;
  }
  car.gear = gate;
  if (parked()) setOff();
  else notify(gate === 'B' ? 'B: ENGINE BRAKING' : 'D');
}

/** The mirror switch: nudges the driver's door mirror toward the edge pressed. */
function aimMirror(p: Press) {
  if (car.power === 'off') return;
  const m = car.mirror;
  const step = 1.2;
  const clamp = (x: number) => Math.max(-8, Math.min(8, x));
  if (Math.abs(p.across) > Math.abs(p.up)) m.yaw = clamp(m.yaw + Math.sign(p.across) * step);
  else m.pitch = clamp(m.pitch + Math.sign(p.up) * step);
}

/** A window switch: down or up (the driver's opens any; the lock stops the rest). */
function window(which: string) {
  if (car.power === 'off') return notify('WINDOWS NEED POWER', 1.6);
  if (which !== 'front-right' && car.windowLock) return notify('WINDOW LOCK ON', 1.6);
  car.windows[which] = !car.windows[which];
  const name = which === 'front-right' ? 'WINDOW' : `${which.replace('-', ' ').toUpperCase()} WINDOW`;
  notify(`${name} ${car.windows[which] ? 'DOWN' : 'UP'}`, 1.6);
}

function mode(m: DriveMode) {
  if (!on()) return;
  car.mode = m;
  notify(`${m} MODE`);
}

function setTemp(side: 'left' | 'right', delta: number) {
  if (!on()) return;
  const c = car.climate;
  const step = (t: number) => Math.min(TEMP_MAX + 0.5, Math.max(TEMP_MIN - 0.5, t + delta));
  if (c.fan === 0) c.fan = 3;
  if (side === 'left') {
    // The passenger's side splits the zones.
    if (!c.dual) c.tempLeft = c.tempRight;
    c.dual = true;
    c.tempLeft = step(c.tempLeft);
  } else {
    c.tempRight = step(c.tempRight);
    if (!c.dual) c.tempLeft = c.tempRight;
  }
}

function setFan(fan: number) {
  if (!on()) return;
  const c = car.climate;
  c.fan = Math.min(7, Math.max(1, fan));
  c.auto = false;
  car.defog.until = 0;
}

function toggle(key: 'ac' | 'recirc' | 'rear' | 'sFlow') {
  if (!on()) return;
  if (car.climate.fan === 0 && key !== 'rear') car.climate.fan = 3;
  car.climate[key] = !car.climate[key];
}

function volume(step: number) {
  if (!on()) return;
  const a = car.audio;
  a.muted = false;
  a.volume = Math.min(VOLUME_MAX, Math.max(0, a.volume + step));
  audioNotice.until = performance.now() / 1000 + 2;
}

function track(step: number) {
  if (!on()) return;
  const a = car.audio;
  if (a.source === 'radio') a.station = (a.station + step + STATIONS.length) % STATIONS.length;
  else if (step < 0) previousTrack();
  else stepTrack(step);
}

function playPause() {
  if (!on()) return;
  const a = car.audio;
  if (a.source !== 'media') {
    a.source = 'media';
    a.playing = true;
  } else a.playing = !a.playing;
}

/** A tap on the phone: wakes the music (turning the sound on), or works the player. */
function tapPhone(p: Press) {
  if (!p.uv || car.power === 'off') return;
  const action = phoneAction(p.uv.u, p.uv.v);
  const a = car.audio;
  if (action === 'wake') {
    soundOn();
    a.source = 'media';
    a.playing = true;
  } else if (action === 'play') {
    a.source = 'media';
    a.playing = !a.playing;
  } else if (action === 'prev') previousTrack();
  else if (action === 'next') stepTrack(1);
  else if (action === 'mute') a.muted = !a.muted;
  else if (action && 'seek' in action) {
    if (a.duration > 0) a.seek = action.seek * a.duration;
  } else if (action && 'volume' in action) {
    a.muted = false;
    a.volume = action.volume;
  }
}

let pedalHeld = 0;

function pedal(dir: 1 | -1): Control['hold'] {
  return {
    down: () => {
      if (!on() || parked()) return;
      touch();
      pedalHeld = dir;
      drive.pedal = dir;
    },
    up: () => {
      if (pedalHeld === dir) drive.pedal = 0;
      pedalHeld = 0;
    },
  };
}

const button = (label: string): Control => ({ label });

export const CONTROLS: Record<string, Control> = {
  // Dash.
  'hazard-button': {
    label: () => (car.hazard ? 'Hazard lights off' : 'Hazard lights: pull over and park'),
    press: () => {
      car.hazard = !car.hazard;
      if (car.hazard) pullOver();
    },
  },
  'power-button': {
    label: () => (car.power === 'off' ? 'POWER: start the car' : 'POWER'),
    press: () => {
      if (car.power === 'off') startCar();
      else if (car.power === 'on' && parked()) stopCar();
      else if (car.power === 'on') notify('STOP THE CAR TO SWITCH OFF', 2.6);
    },
  },
  'screen-face': {
    label: 'Navigation',
    still: true,
    press: (p) => {
      if (car.power !== 'on' || !p.uv) return;
      screenHooks.moveCursorTo(p.uv.u, p.uv.v);
      open(nav.hover);
    },
  },
  'temp-up-left': { label: 'Passenger temperature up', press: () => setTemp('left', 0.5) },
  'temp-down-left': { label: 'Passenger temperature down', press: () => setTemp('left', -0.5) },
  'temp-up-right': { label: 'Temperature up: heavier rain', press: () => setTemp('right', 0.5) },
  'temp-down-right': { label: 'Temperature down: lighter rain', press: () => setTemp('right', -0.5) },
  'climate-fan-up': { label: 'Fan up: faster wipers', press: () => setFan(car.climate.fan + 1) },
  'climate-fan-down': { label: 'Fan down: slower wipers', press: () => setFan(car.climate.fan - 1) },
  'climate-off': {
    label: 'Climate off: wipers park',
    press: () => {
      if (!on()) return;
      car.climate.fan = 0;
      car.climate.auto = false;
      car.climate.front = false;
      car.defog.until = 0;
    },
  },
  'climate-auto': {
    label: 'AUTO',
    press: () => {
      if (!on()) return;
      Object.assign(car.climate, { auto: true, fan: 3, ac: true });
      car.defog.until = 0;
    },
  },
  'climate-ac': { label: 'A/C', press: () => toggle('ac') },
  'climate-recirc': { label: 'Recirculated air', press: () => toggle('recirc') },
  'climate-dual': {
    label: 'DUAL',
    press: () => {
      if (!on()) return;
      const c = car.climate;
      c.dual = !c.dual;
      if (!c.dual) c.tempLeft = c.tempRight;
    },
  },
  'climate-mode': {
    label: 'Airflow',
    press: () => {
      if (!on()) return;
      const c = car.climate;
      c.airflow = AIRFLOWS[(AIRFLOWS.indexOf(c.airflow) + 1) % AIRFLOWS.length] as Airflow;
      c.auto = false;
    },
  },
  'climate-airflow': { label: 'S-FLOW', press: () => toggle('sFlow') },
  'climate-front': {
    label: 'Front defog',
    press: () => {
      if (!on()) return;
      const c = car.climate;
      c.front = !c.front;
      if (c.front) {
        // Full fan for a while, then back to where it was.
        car.defog.fanBefore = c.fan || 3;
        car.defog.until = performance.now() / 1000 + 12;
        c.fan = 7;
        c.ac = true;
      } else if (car.defog.until) {
        c.fan = car.defog.fanBefore;
        car.defog.until = 0;
      }
    },
  },
  'climate-rear': { label: 'Rear defog', press: () => toggle('rear') },
  'vent-knob-left': button('Vent'),
  'vent-knob-right': button('Vent'),
  'vent-thumbwheel-left': button('Vent'),
  'vent-thumbwheel-right': button('Vent'),
  'right-vent-knob': button('Vent'),
  'right-vent-thumbwheel': button('Vent'),

  // Audio.
  'audio-knob-volume': {
    label: 'Volume (scroll), mute (press)',
    press: () => {
      if (!on()) return;
      car.audio.muted = !car.audio.muted;
    },
    wheel: (step) => volume(step),
  },
  'audio-knob-tune': { label: 'Tune (scroll)', wheel: (step) => track(step), press: () => track(1) },
  'audio-eject': {
    label: 'Eject',
    press: () => {
      if (on()) notify('NO DISC');
    },
  },
  'audio-radio': {
    label: 'RADIO',
    press: () => {
      if (on()) car.audio.source = 'radio';
    },
  },
  'audio-media': {
    label: 'MEDIA',
    press: () => {
      if (on()) car.audio.source = 'media';
    },
  },
  'audio-prev': { label: 'Previous', press: () => track(-1) },
  'audio-next': { label: 'Next', press: () => track(1) },
  'audio-play': { label: 'Play / pause', press: () => playPause() },
  'phone-screen': {
    label: () => (car.power === 'off' ? 'Phone' : 'Phone: music (play, skip, seek, volume)'),
    still: true,
    press: (p) => tapPhone(p),
  },

  // Console.
  'shift-lever': {
    label: () =>
      parked()
        ? 'Shift lever: click or push left and down for D to set off'
        : 'Shift lever: push left and up R, left N, left and down D, straight down B',
    hold: {
      down: () => {},
      // A click is D; a push goes where the gate takes it.
      up: (moved, dx, dy) => {
        const gate = moved ? gateOf(dx, dy) : 'D';
        if (gate) shift(gate);
      },
    },
  },
  'p-switch': {
    label: 'P: pull over and park',
    press: () => {
      if (on()) pullOver();
    },
  },
  'drive-mode-dial': {
    label: 'Drive mode: left ECO, press NORMAL, right SPORT',
    press: (p) => mode(p.across < -0.3 ? 'ECO' : p.across > 0.3 ? 'SPORT' : 'NORMAL'),
  },
  'ev-button': {
    label: 'EV MODE',
    press: () => {
      if (!on()) return;
      car.ev = !car.ev;
      notify(car.ev ? 'EV MODE ON' : 'EV MODE OFF');
    },
  },
  'trc-off': {
    label: 'TRC OFF',
    press: () => {
      if (!on()) return;
      car.trcOff = !car.trcOff;
      notify(car.trcOff ? 'TRC OFF' : 'TRC ON');
    },
  },
  'seat-heat-left': {
    label: 'Passenger seat heater',
    press: () => {
      if (on()) car.seatHeat[0] = (car.seatHeat[0] + 1) % 4;
    },
  },
  'seat-heat-right': {
    label: 'Seat heater: warms the picture',
    press: () => {
      if (on()) car.seatHeat[1] = (car.seatHeat[1] + 1) % 4;
    },
  },
  'remote-touch': {
    label: 'Remote Touch: drag to move the cursor, click to choose',
    hold: {
      down: () => {},
      move: (dx, dy) => {
        if (car.power === 'on') screenHooks.moveCursorBy(dx, dy);
      },
      up: (moved) => {
        if (!moved && car.power === 'on') open(nav.hover);
      },
    },
  },
  'remote-menu': {
    label: 'MENU',
    press: () => {
      if (!on()) return;
      nav.menu = !nav.menu;
      nav.hover = null;
    },
  },

  // Wheel and column.
  wheel: {
    label: 'Steering wheel: drag to turn; turn it well over to change lane',
    still: true,
    hold: {
      down: () => {
        if (on()) grabWheel();
      },
      move: (dx) => dragWheel(dx),
      up: () => releaseWheel(),
    },
  },
  'wheel-audio-pad': {
    label: 'Audio: up and down for volume, left and right to skip',
    press: (p) => {
      if (Math.abs(p.up) > Math.abs(p.across)) volume(p.up > 0 ? 2 : -2);
      else track(p.across > 0 ? 1 : -1);
    },
  },
  'wheel-mode': { label: 'MODE: play / pause', press: () => playPause() },
  'stalk-indicators': {
    label: 'Indicators: up changes lane right, down left',
    press: (p) => {
      if (!on() || parked()) return;
      touch();
      changeLane(p.up > 0 ? 1 : -1);
    },
  },
  'stalk-wipers': {
    label: 'Wipers: one wipe',
    press: () => {
      if (on()) car.wipeNow = true;
    },
  },
  'stalk-cruise': {
    label: () => (drive.autopilot ? 'Cruise' : 'Cruise: resume autopilot'),
    press: () => {
      if (!on() || parked()) return;
      drive.autopilot = true;
      car.pullOver = false;
      notify('AUTOPILOT');
    },
  },
  accelerator: { label: 'Accelerator (hold)', hold: pedal(1) },
  'brake-pedal': { label: 'Brake (hold)', hold: pedal(-1) },

  // Overhead and door.
  'rear-mirror-dim': {
    label: 'Mirror auto-dimming',
    press: () => {
      car.autoDim = !car.autoDim;
    },
  },
  'door-lock': {
    label: () => (car.locked ? 'Door lock: unlock' : 'Door lock: lock'),
    press: () => {
      car.locked = !car.locked;
      notify(car.locked ? 'DOORS LOCKED' : 'DOORS UNLOCKED', 1.6);
    },
  },
  'door-handle': { label: 'Door handle', press: () => notify('DOOR STAYS SHUT', 1.6) },
  'window-front-right': { label: () => (car.windows['front-right'] ? 'Window up' : 'Window down: hear the road'), press: () => window('front-right') },
  'window-front-left': { label: 'Passenger window', press: () => window('front-left') },
  'window-rear-right': { label: 'Rear right window', press: () => window('rear-right') },
  'window-rear-left': { label: 'Rear left window', press: () => window('rear-left') },
  'window-lock': {
    label: () => (car.windowLock ? 'Window lock: off' : 'Window lock: on'),
    press: () => {
      car.windowLock = !car.windowLock;
      notify(car.windowLock ? 'WINDOW LOCK ON' : 'WINDOW LOCK OFF', 1.6);
    },
  },
  'memory-1': { label: 'Seat memory 1', press: () => notify('SEAT POSITION 1', 1.6) },
  'memory-2': { label: 'Seat memory 2', press: () => notify('SEAT POSITION 2', 1.6) },
  'memory-3': { label: 'Seat memory 3', press: () => notify('SEAT POSITION 3', 1.6) },
  'memory-set': { label: 'Seat memory SET', press: () => notify('PRESS 1, 2 OR 3 TO SAVE', 1.8) },
  'mirror-knob': { label: 'Door mirror adjust: press an edge to aim the mirror that way', press: (p) => aimMirror(p) },
  'switch-left': button('Switch'),
  'switch-p-auto': button('Switch'),
};

/** The label for a part right now. */
export function labelOf(name: string): string {
  const c = CONTROLS[name];
  if (!c) return '';
  return typeof c.label === 'function' ? c.label() : c.label;
}

/** For tests and keyboard shortcuts: press a control by name, as if clicked in the middle. */
export function pressControl(name: string, p: Press = { across: 0, up: 0 }): boolean {
  const c = CONTROLS[name];
  if (!c) return false;
  if (c.press) c.press(p);
  else if (c.hold) {
    c.hold.down(p);
    c.hold.up(false, 0, 0);
  }
  return true;
}
