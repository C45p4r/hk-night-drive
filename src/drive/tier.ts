/**
 * Quality tiers (docs/brief.md, Quality tiers). M1 is greybox, so the tiers only
 * change render resolution and roadside density; the reflection and lighting
 * differences arrive with the look milestone.
 *
 * - `?tier=ultra|high|medium` forces a tier (golden frames use this).
 * - Otherwise the drive starts at High and drops one tier after 3 s over budget,
 *   never below Medium. Ultra is opt-in until GPU timing can prove the headroom
 *   (rAF timing alone can't see below the display's refresh interval).
 * - Still over budget at Medium, the render resolution steps down (`scale`, to 0.55).
 * - Touch screens (phones, tablets) start at Medium with the pixel ratio capped at 1.5
 *   and aim for 30 fps (the brief's phone budget). A phone that can't hold that even at
 *   the lowest resolution falls back to Simple view, as a slow device should.
 */
import { $renderInfo, fallBackToSimple, type Tier } from './state';

/** A touch screen as the main pointer: phones and tablets. */
export const handheld =
  typeof matchMedia !== 'undefined' && matchMedia('(pointer: coarse)').matches && !matchMedia('(pointer: fine)').matches;
/** A phone rather than a tablet, by its shorter screen side. */
const phone = handheld && typeof screen !== 'undefined' && Math.min(screen.width, screen.height) < 600;

const SCALES = [1, 0.85, 0.7, 0.55];

export const TIERS: Record<Tier, { resolution: number; propDensity: number }> = {
  ultra: { resolution: 1, propDensity: 1 },
  high: { resolution: 0.85, propDensity: 1 },
  medium: { resolution: 0.7, propDensity: 0.7 },
};

const ORDER: Tier[] = ['ultra', 'high', 'medium'];

export function forcedTier(): Tier | null {
  if (typeof location === 'undefined') return null;
  const asked = new URLSearchParams(location.search).get('tier');
  return asked && asked in TIERS ? (asked as Tier) : null;
}

/** Device pixel ratio to render at for a tier (capped at 2 so Retina doesn't quadruple cost). */
export function pixelRatioFor(tier: Tier, scale = 1): number {
  const device = typeof devicePixelRatio === 'number' ? devicePixelRatio : 1;
  return Math.min(device, handheld ? 1.5 : 2) * TIERS[tier].resolution * scale;
}

/**
 * Watches frame times and steps down a tier when the scene stays over budget.
 * Budget: 1.25× the display interval, so a 60 Hz panel trips at about 48 fps.
 */
export class TierGovernor {
  readonly forced = forcedTier();
  private overBudgetFor = 0;
  /** Seconds since start: the first few (chunks arriving, tiles building) don't count. */
  private elapsed = 0;
  private interval = 1 / 60;
  private samples: number[] = [];

  /** Call once the scene is mounted (not during render: it writes to a store). */
  start() {
    $renderInfo.setKey('tier', this.forced ?? (handheld ? 'medium' : 'high'));
    $renderInfo.setKey('scale', 1);
  }

  get tier(): Tier {
    return $renderInfo.get().tier;
  }

  /** Feed the last frame's duration in seconds. Returns true when the tier changed. */
  sample(dt: number): boolean {
    // A gap of seconds is a tab coming back or a breakpoint; anything shorter counts, even a
    // device crawling at two frames a second.
    if (dt <= 0 || dt > 2) return false;
    dt = Math.min(dt, 0.5);
    // Learn the display interval from the fastest recent frames.
    this.samples.push(dt);
    if (this.samples.length > 120) this.samples.shift();
    if (this.samples.length === 120) {
      const sorted = [...this.samples].sort((a, b) => a - b);
      this.interval = Math.max(1 / 240, sorted[12]);
    }
    if (this.forced) return false;
    this.elapsed += dt;
    if (this.elapsed < 5) return false;
    // Touch screens aim for 30 fps; anything else for the display's own rate.
    const budget = handheld ? Math.max(this.interval, 1 / 30) * 1.15 : this.interval * 1.25;
    if (dt > budget) this.overBudgetFor += dt;
    else this.overBudgetFor = Math.max(0, this.overBudgetFor - dt * 0.5);
    const last = !ORDER[ORDER.indexOf(this.tier) + 1] && !SCALES[SCALES.indexOf($renderInfo.get().scale) + 1];
    // Giving up on the drive takes longer than a step down.
    if (this.overBudgetFor < (last ? 6 : 3)) return false;
    this.overBudgetFor = 0;
    const next = ORDER[ORDER.indexOf(this.tier) + 1];
    if (next) {
      $renderInfo.setKey('tier', next);
      return true;
    }
    const scale = SCALES[SCALES.indexOf($renderInfo.get().scale) + 1];
    if (scale) {
      $renderInfo.setKey('scale', scale);
      return true;
    }
    if (phone) fallBackToSimple('slow');
    return false;
  }
}
