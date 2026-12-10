/**
 * Golden frames (skill: Verification). For each frame and tier:
 * - the screenshot matches its baseline in tests/golden/baseline/;
 * - no console errors;
 * - frame times over 5 s (p50/p95/p99), written to test-results/frame-times/;
 * - frame 3 only: the camera puts the skill's anchor points within ±2% of screen
 *   width of where T_12831 has them, and, if public/_ref/T_12831.jpg is present, an
 *   overlay of the press photo is saved to test-results/overlay/ (never committed).
 *
 * Frames: 1 (the car park intro's approach, before the first click), 2 (start-up, 1.2 s
 * after START, pulled over at the lay-by), 3 (lane 2, gantry 150 m ahead), 3b (40 m),
 * 4 (halfway through a lane change on the mainline, lane 2 to 3), 5 (pulled over at
 * the lay-by, About this drive open on the HUD as a modal dialog), and the exterior
 * shots, each held at one moment: 6 (the drone pull-up joining the Corridor), 7 (the
 * tracking shot at the lay-by), 8 (the chase pulling out). The clock reads 1:30 in all of them.
 */
import { existsSync, mkdirSync, writeFileSync } from 'node:fs';
import { expect, test, type Page } from '@playwright/test';

const SEED = 1997;
const TIERS = ['high', 'medium'] as const;
const FRAMES = ['1', '2', '3', '3b', '4', '5', '6', '7', '8'] as const;
/** Frame 5 opens About this drive from the address, as the visor card's link does. */
const HASH: Record<string, string> = { '5': '#about' };
const PHOTO = { width: 1344, cx: 672, cy: 448, lensShiftY: 0.0622 };
const REF = 'public/_ref/T_12831.jpg';

/** Skill table: part, photo pixel, depth along the view (m). */
const ANCHORS: [string, number, number, number][] = [
  ['steering wheel hub', 700, 508, 0.65],
  ['wheel rim top', 704, 301, 0.65],
  ['wheel rim left edge', 475, 508, 0.65],
  ['cluster central dial', 700, 405, 0.9],
  ['centre screen centre', 386, 297, 1.0],
  ['centre vents', 300, 387, 0.95],
  ['POWER button', 489, 384, 0.85],
  ['right vent', 972, 400, 0.8],
  ['door mirror glass', 1255, 305, 1.05],
  ['A-pillar base', 955, 315, 0.95],
];

async function openFrame(page: Page, frame: string, tier: string) {
  const errors: string[] = [];
  page.on('console', (m) => {
    if (m.type() === 'error') errors.push(m.text());
  });
  page.on('pageerror', (e) => errors.push(e.message));
  await page.goto(`/?view=drive&seed=${SEED}&tier=${tier}&golden=${frame}${HASH[frame] ?? ''}`);
  await page.waitForSelector('html[data-golden="ready"]', { state: 'attached', timeout: 45_000 });
  return errors;
}

for (const tier of TIERS) {
  for (const frame of FRAMES) {
    test(`frame ${frame} at ${tier}`, async ({ page }, info) => {
      const errors = await openFrame(page, frame, tier);
      const snapshot = await page.evaluate(() => window.__drive!.snapshot());
      expect(snapshot.tier).toBe(tier);

      if (frame === '1') {
        expect(snapshot.power).toBe('off');
        expect(await page.evaluate(() => document.documentElement.dataset.intro)).toBe('walk');
      } else if (frame === '2') {
        expect(snapshot.phase).toBe('parked');
        expect(snapshot.power).toBe('starting');
      } else {
        expect(snapshot.power).toBe('on');
      }

      if (['6', '7', '8'].includes(frame)) {
        const kind = ({ '6': 'join', '7': 'pullover', '8': 'rejoin' } as Record<string, string>)[frame];
        expect(await page.evaluate(() => document.documentElement.dataset.shot)).toBe(kind);
      }

      if (frame === '5') {
        expect(snapshot.phase).toBe('parked');
        expect(snapshot.gear).toBe('P');
        expect(snapshot.lane).toBe(1);
        const dialog = page.getByRole('dialog', { name: 'About this drive' });
        await expect(dialog).toBeVisible();
        expect(await dialog.evaluate((d) => d.matches(':modal'))).toBe(true);
        await expect(page.locator('#about-title')).toBeFocused();
      }

      await expect(page).toHaveScreenshot(`frame-${frame}-${tier}.png`);

      // Frame times, measured after the capture so screenshotting doesn't skew them.
      await page.evaluate(() => window.__drive!.resetFrames());
      await page.waitForTimeout(5000);
      const times = await page.evaluate(() => window.__drive!.frameStats());
      const record = { frame, tier, backend: snapshot.backend, ...times };
      mkdirSync('test-results/frame-times', { recursive: true });
      writeFileSync(`test-results/frame-times/frame-${frame}-${tier}.json`, JSON.stringify(record, null, 2));
      await info.attach('frame-times', { body: JSON.stringify(record, null, 2), contentType: 'application/json' });
      console.log(
        `frame ${frame} ${tier} (${snapshot.backend}): p50 ${times.p50Ms} ms, p95 ${times.p95Ms} ms, p99 ${times.p99Ms} ms, ${times.fps} fps over ${times.frames} frames`,
      );

      if (frame === '3') {
        const { w, h } = await page.evaluate(() => ({ w: innerWidth, h: innerHeight }));
        const scale = w / PHOTO.width;
        const cy = h / 2 + PHOTO.lensShiftY * h;
        let worst = { name: '', off: 0 };
        for (const [name, px, py, depth] of ANCHORS) {
          const [x, y] = await page.evaluate(([a, b, c]) => window.__drive!.projectPhoto!(a, b, c), [px, py, depth] as const);
          const ex = px * scale;
          const ey = cy - (PHOTO.cy - py) * scale;
          const off = Math.hypot(x - ex, y - ey) / w;
          if (off > worst.off) worst = { name, off };
          expect(off, `${name} is ${(off * 100).toFixed(2)}% of the width from T_12831`).toBeLessThan(0.02);
        }
        console.log(`frame 3 ${tier}: anchors within ${(worst.off * 100).toFixed(3)}% of the width (worst: ${worst.name || 'none'})`);

        if (existsSync(REF)) {
          await page.evaluate(
            ({ cy, scale }) => {
              const img = new Image();
              img.src = '/_ref/T_12831.jpg';
              Object.assign(img.style, {
                position: 'fixed',
                left: '0',
                top: `${cy - 448 * scale}px`,
                width: `${1344 * scale}px`,
                opacity: '0.45',
                pointerEvents: 'none',
                zIndex: '99',
              });
              document.body.appendChild(img);
              return img.decode();
            },
            { cy, scale },
          );
          mkdirSync('test-results/overlay', { recursive: true });
          await page.screenshot({ path: `test-results/overlay/frame-3-${tier}-T_12831.png` });
        }
      }

      expect(errors, 'console errors').toEqual([]);
    });
  }
}
