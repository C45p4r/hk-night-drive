/**
 * The car's own sounds, synthesised in Web Audio (no samples), from the drive's speed
 * and load (brief: Sound):
 *
 * - the hybrid: a faint inverter whine and hum whenever it's READY, rising with speed;
 *   the 1.8 petrol engine fading in under load or above town speeds (never in EV),
 *   its note following a CVT's revs, livelier in SPORT;
 * - the road: wind, tyre roar and the hiss of a wet surface, all growing with speed,
 *   and a double thud (front axle, then rear) at each expansion joint;
 * - rain on the glass, the wipers' thunk, the indicator relay's tick and tock;
 * - the car park intro: its fluorescent tubes buzzing, the door's thunk and the exit
 *   barrier's clunk (the intro sets `ambience`).
 *
 * Everything outside reaches the ear through the cabin, so it all passes a low-pass.
 * Random timings come from the visit's seeded stream.
 *
 *   noise ─┬→ wind (band-pass) ─┐
 *          ├→ roar (low-pass) ──┤
 *          ├→ hiss (high-pass) ─┼→ cabin low-pass → car gain → out
 *          └→ rain (band-pass) ─┤
 *   engine, hybrid, one-shots ──┘
 *   tubes ─────────────────────────────────────────→ out
 */
import { car, flasherOn, rainScale } from '../car';
import { rain, STROKE } from '../look/rain';
import { rng } from '../rng';
import { drive, signalDir } from '../sim';
import { $about } from '../state';
import { ambience } from './unlock';

/** Metres between the viaduct's expansion joints, and the CT200h's wheelbase. */
const JOINT = 38;
const WHEELBASE = 2.6;

type Voice = { osc: OscillatorNode; gain: GainNode };

export class CarSound {
  readonly out: GainNode;
  private noise: AudioBuffer;
  private cabin: BiquadFilterNode;
  private wind: { filter: BiquadFilterNode; gain: GainNode };
  private roar: { filter: BiquadFilterNode; gain: GainNode };
  private hiss: { filter: BiquadFilterNode; gain: GainNode };
  private rainBed: { filter: BiquadFilterNode; gain: GainNode };
  private engine: { voices: Voice[]; filter: BiquadFilterNode; gain: GainNode };
  private hybrid: { whine: Voice; hum: Voice; gain: GainNode };
  private tubes: { voices: Voice[]; gain: GainNode; crackle: GainNode };
  private sources: AudioScheduledSourceNode[] = [];
  private r = rng('sound');
  private rpm = 900;
  private engineOn = 0;
  private joint = NaN;
  private flasher = false;
  private stroke = -1;

  constructor(
    private ctx: AudioContext,
    out: AudioNode,
  ) {
    this.out = ctx.createGain();
    this.out.gain.value = 0;
    this.out.connect(out);
    this.cabin = this.filter('lowpass', 3500, 0.5);
    this.cabin.connect(this.out);

    // Two seconds of white noise, looped by every noise voice from its own offset.
    const n = ctx.sampleRate * 2;
    this.noise = ctx.createBuffer(1, n, ctx.sampleRate);
    const data = this.noise.getChannelData(0);
    const r = rng('sound', 'noise');
    for (let i = 0; i < n; i++) data[i] = r.float() * 2 - 1;

    this.wind = this.noiseVoice('bandpass', 600, 0.6);
    this.roar = this.noiseVoice('lowpass', 220, 0.9);
    this.hiss = this.noiseVoice('highpass', 1800, 0.5);
    this.rainBed = this.noiseVoice('bandpass', 3800, 0.8);

    // The engine: firing frequency and its harmonics through a load-dependent low-pass.
    const ef = this.filter('lowpass', 300, 1.2);
    const eg = ctx.createGain();
    eg.gain.value = 0;
    ef.connect(eg).connect(this.cabin);
    this.engine = {
      voices: [this.osc('sawtooth', 50, 0.5, ef), this.osc('sine', 25, 0.8, ef), this.osc('square', 100, 0.12, ef)],
      filter: ef,
      gain: eg,
    };

    // The hybrid's electric whine and hum.
    const hg = ctx.createGain();
    hg.gain.value = 0;
    hg.connect(this.out);
    this.hybrid = { whine: this.osc('sine', 900, 0.12, hg), hum: this.osc('triangle', 95, 1, hg), gain: hg };

    // Fluorescent tubes: mains hum at 100 Hz and its harmonics, with a little crackle.
    const tg = ctx.createGain();
    tg.gain.value = 0;
    const band = this.filter('bandpass', 240, 0.7);
    band.connect(tg).connect(out);
    const crackle = ctx.createGain();
    crackle.gain.value = 0;
    const cf = this.filter('highpass', 3000, 0.7);
    this.loop(cf);
    cf.connect(crackle).connect(tg);
    this.tubes = { voices: [this.osc('sawtooth', 100, 0.6, band), this.osc('sine', 200, 0.5, band), this.osc('sine', 300, 0.25, band)], gain: tg, crackle };
  }

  private filter(type: BiquadFilterType, frequency: number, Q: number) {
    const f = this.ctx.createBiquadFilter();
    f.type = type;
    f.frequency.value = frequency;
    f.Q.value = Q;
    return f;
  }

  private loop(to: AudioNode) {
    const s = this.ctx.createBufferSource();
    s.buffer = this.noise;
    s.loop = true;
    s.connect(to);
    s.start(0, this.r.float() * 2);
    this.sources.push(s);
  }

  private noiseVoice(type: BiquadFilterType, frequency: number, Q: number) {
    const filter = this.filter(type, frequency, Q);
    const gain = this.ctx.createGain();
    gain.gain.value = 0;
    this.loop(filter);
    filter.connect(gain).connect(this.cabin);
    return { filter, gain };
  }

  private osc(type: OscillatorType, frequency: number, level: number, to: AudioNode): Voice {
    const osc = this.ctx.createOscillator();
    osc.type = type;
    osc.frequency.value = frequency;
    const gain = this.ctx.createGain();
    gain.gain.value = level;
    osc.connect(gain).connect(to);
    osc.start();
    this.sources.push(osc);
    return { osc, gain };
  }

  private set(param: AudioParam, value: number, tau = 0.08) {
    param.setTargetAtTime(value, this.ctx.currentTime, tau);
  }

  /** A short percussive hit: a sine thump and a filtered noise burst, `at` seconds from now. */
  private hit(at: number, o: { freq: number; noiseHz: number; level: number; decay: number; noiseType?: BiquadFilterType }) {
    const t = this.ctx.currentTime + at;
    const env = this.ctx.createGain();
    env.gain.setValueAtTime(0, t);
    env.gain.linearRampToValueAtTime(o.level, t + 0.004);
    env.gain.exponentialRampToValueAtTime(0.0001, t + o.decay);
    env.connect(this.out);
    const osc = this.ctx.createOscillator();
    osc.frequency.setValueAtTime(o.freq, t);
    osc.frequency.exponentialRampToValueAtTime(o.freq * 0.6, t + o.decay);
    osc.connect(env);
    osc.start(t);
    osc.stop(t + o.decay + 0.02);
    const src = this.ctx.createBufferSource();
    src.buffer = this.noise;
    const f = this.filter(o.noiseType ?? 'lowpass', o.noiseHz, 0.8);
    const ng = this.ctx.createGain();
    ng.gain.value = 0.6;
    src.connect(f).connect(ng).connect(env);
    src.start(t, this.r.float() * 1.5, o.decay + 0.02);
    osc.onended = () => env.disconnect();
  }

  update(dt: number, audible: boolean) {
    const kmh = Math.max(0, drive.v * 3.6);
    const on = car.power === 'on';
    const ready = car.power !== 'off';
    const load = Math.max(0, drive.accel);
    const v = Math.min(1.4, kmh / 100);
    const rainy = rainScale() * ambience.rain;
    const wet = 0.6 + 0.4 * Math.min(1.5, rainy);
    const duck = $about.get() ? 0.55 : 1;
    // About 8 dB under the music at its default volume, cruising at 70.
    this.set(this.out.gain, audible ? 0.63 * duck : 0, 0.15);

    // Road and wind, louder and brighter through an open window (the driver's most).
    const w = car.windows;
    const open = Math.min(1.4, (w['front-right'] ? 1 : 0) + 0.35 * ((w['front-left'] ? 1 : 0) + (w['rear-right'] ? 1 : 0) + (w['rear-left'] ? 1 : 0)));
    this.set(this.cabin.frequency, 3500 + 5500 * Math.min(1, open), 0.4);
    this.set(this.wind.gain.gain, 0.11 * v * v * (1 + 2.6 * open), 0.4);
    this.set(this.wind.filter.frequency, 350 + kmh * 7);
    this.set(this.roar.gain.gain, 0.36 * Math.pow(v, 1.3) * (1 + 0.6 * open), 0.4);
    this.set(this.roar.filter.frequency, 160 + kmh * 1.6);
    this.set(this.hiss.gain.gain, 0.04 * v * wet * (1 + 2.2 * open), 0.4);
    this.set(this.rainBed.gain.gain, 0.008 * rainy * (1 + v));

    // The petrol engine: on under load or at speed, never in EV, with a little hysteresis.
    const wants = ready && on && !car.ev && (kmh > (this.engineOn > 0.5 ? 38 : 46) || load > 0.9 || (car.mode === 'SPORT' && kmh > 25));
    this.engineOn += ((wants ? 1 : 0) - this.engineOn) * Math.min(1, dt / 0.9);
    const sport = car.mode === 'SPORT' ? 450 : car.mode === 'ECO' ? -150 : 0;
    const targetRpm = Math.min(4800, Math.max(1000, 1150 + kmh * 13 + load * 1100 + sport));
    this.rpm += (targetRpm - this.rpm) * Math.min(1, dt / 0.6);
    const fire = (this.rpm / 60) * 2;
    const [saw, sub, sq] = this.engine.voices;
    this.set(saw.osc.frequency, fire, 0.05);
    this.set(sub.osc.frequency, fire / 2, 0.05);
    this.set(sq.osc.frequency, fire * 2, 0.05);
    this.set(this.engine.filter.frequency, 220 + load * 500 + (this.rpm - 1000) * 0.12);
    this.set(this.engine.gain.gain, 0.02 * this.engineOn * (0.6 + 0.4 * Math.min(1, load + v)));

    // The hybrid: barely there at a standstill, a thin whine rising with speed.
    this.set(this.hybrid.gain.gain, ready ? 0.001 + 0.003 * Math.min(1, v + load * 0.4) : 0);
    this.set(this.hybrid.whine.osc.frequency, 700 + kmh * 28);
    this.set(this.hybrid.hum.osc.frequency, 90 + kmh * 1.5);

    // Expansion joints: front axle, then rear.
    const j = Math.floor(drive.s / JOINT);
    if (j === this.joint + 1 && kmh > 8) {
      const level = 0.08 * Math.min(1, kmh / 70);
      this.hit(0, { freq: 70, noiseHz: 380, level, decay: 0.14 });
      this.hit(WHEELBASE / Math.max(drive.v, 1), { freq: 64, noiseHz: 340, level: level * 0.8, decay: 0.14 });
    }
    this.joint = j;

    // Indicator relay: tick on, tock off.
    const signalling = car.hazard || (on && signalDir() !== 0);
    const lit = signalling && flasherOn();
    if (lit !== this.flasher && (signalling || this.flasher)) {
      this.hit(
        0,
        lit
          ? { freq: 1700, noiseHz: 2500, level: 0.04, decay: 0.03, noiseType: 'highpass' }
          : { freq: 1150, noiseHz: 1800, level: 0.03, decay: 0.03, noiseType: 'highpass' },
      );
    }
    this.flasher = lit;

    // Wipers: a soft thunk as a stroke sets off, another as the blades park.
    const stroke = rain.strokeStart.value;
    if (stroke !== this.stroke) {
      if (this.stroke >= 0 && on) {
        this.hit(0, { freq: 95, noiseHz: 700, level: 0.03, decay: 0.08 });
        this.hit(STROKE, { freq: 85, noiseHz: 600, level: 0.04, decay: 0.1 });
      }
      this.stroke = stroke;
    }

    // Raindrops on the roof and glass, now and then.
    if (this.r.float() < 14 * rainy * dt) {
      this.hit(0, { freq: 2400 + this.r.float() * 2400, noiseHz: 5000, level: 0.003 + this.r.float() * 0.005, decay: 0.02, noiseType: 'highpass' });
    }

    // The intro's one-offs: the door shutting, muffled; the exit barrier's arm.
    for (const e of ambience.events.splice(0)) {
      if (!audible) continue;
      if (e === 'thunk') {
        this.hit(0, { freq: 58, noiseHz: 260, level: 0.16, decay: 0.22 });
        this.hit(0.012, { freq: 120, noiseHz: 500, level: 0.05, decay: 0.08 });
      } else {
        this.hit(0, { freq: 140, noiseHz: 1400, level: 0.05, decay: 0.12, noiseType: 'bandpass' });
        this.hit(0.07, { freq: 90, noiseHz: 600, level: 0.04, decay: 0.16 });
      }
    }

    // The car park's tubes.
    this.set(this.tubes.gain.gain, audible ? 0.05 * ambience.buzz : 0, 0.2);
    this.set(this.tubes.crackle.gain, this.r.float() < 0.06 ? 0.5 : 0.04, 0.01);
  }

  dispose() {
    for (const s of this.sources) {
      try {
        s.stop();
      } catch {
        // Already stopped.
      }
    }
    this.out.disconnect();
  }
}
