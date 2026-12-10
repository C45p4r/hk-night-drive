/**
 * M5 checkpoint 2: golden frames on a phone held upright (390×844 CSS px at 2×, touch),
 * at Medium. The portrait lens must hold the wheel, the cluster and the phone mount,
 * and frame 3b the whole gantry; About this drive goes full-screen.
 *
 * Frames: 1 (the car park intro's approach), 3 (lane 2, gantry 150 m ahead), 3b (40 m),
 * 5 (pulled over at the lay-by, About this drive open).
 */
import { mkdirSync, writeFileSync } from 'node:fs';
import { expect, test } from '@playwright/test';

test.use({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true });

const FRAMES = ['1', '3', '3b', '5'] as const;
const HASH: Record<string, string> = { '5': '#about' };

/** Skill table parts that must be on a portrait screen: part, photo pixel, depth (m). */
const IN_VIEW: [string, number, number, number][] = [
  ['steering wheel hub', 700, 508, 0.65],
  ['wheel rim top', 704, 301, 0.65],
  ['cluster central dial', 700, 405, 0.9],
  ['right vent (phone mount)', 972, 400, 0.8],
];

for (const frame of FRAMES) {
  test(`phone frame ${frame}`, async ({ page }, info) => {
    const errors: string[] = [];
    page.on('console', (m) => m.type() === 'error' && errors.push(m.text()));
    page.on('pageerror', (e) => errors.push(e.message));
    await page.goto(`/?view=drive&seed=1997&tier=medium&golden=${frame}${HASH[frame] ?? ''}`);
    await page.waitForSelector('html[data-golden="ready"]', { state: 'attached', timeout: 60_000 });
    expect(await page.evaluate(() => matchMedia('(pointer: coarse)').matches)).toBe(true);

    if (frame === '5') {
      const dialog = page.getByRole('dialog', { name: 'About this drive' });
      await expect(dialog).toBeVisible();
      const box = await dialog.boundingBox();
      expect(box, 'full-screen dialog').toMatchObject({ x: 0, y: 0, width: 390, height: 844 });
    }

    if (frame === '3' || frame === '3b') {
      for (const [name, px, py, depth] of IN_VIEW) {
        const [x, y] = await page.evaluate(([a, b, c]) => window.__drive!.projectPhoto!(a, b, c), [px, py, depth] as const);
        expect(x, `${name} x`).toBeGreaterThan(8);
        expect(x, `${name} x`).toBeLessThan(390 - 8);
        expect(y, `${name} y`).toBeGreaterThan(8);
        expect(y, `${name} y`).toBeLessThan(844 - 8);
      }
    }

    await expect(page).toHaveScreenshot(`frame-${frame}-phone.png`);

    await page.evaluate(() => window.__drive!.resetFrames());
    await page.waitForTimeout(5000);
    const times = await page.evaluate(() => window.__drive!.frameStats());
    mkdirSync('test-results/frame-times', { recursive: true });
    writeFileSync(`test-results/frame-times/frame-${frame}-phone.json`, JSON.stringify({ frame, ...times }, null, 2));
    await info.attach('frame-times', { body: JSON.stringify(times, null, 2), contentType: 'application/json' });
    console.log(`phone frame ${frame}: p50 ${times.p50Ms} ms, p95 ${times.p95Ms} ms, ${times.fps} fps over ${times.frames} frames`);

    expect(errors, 'console errors').toEqual([]);
  });
}

test('phone: tapping the visor button opens About this drive, Close shuts it', async ({ page }) => {
  await page.goto('/?view=drive&seed=1997&tier=medium&intro=0');
  await page.waitForSelector('html[data-drive="live"]', { state: 'attached', timeout: 60_000 });
  // The dev-only Leva panel sits over the top right on a phone; production has none.
  await page.addStyleTag({ content: '#leva__root, astro-dev-toolbar { display: none !important }' });
  await page.locator('[data-visor-link="about"]').tap();
  const dialog = page.getByRole('dialog', { name: 'About this drive' });
  await expect(dialog).toBeVisible();
  await expect(dialog.locator('.touch-only')).toBeVisible();
  await dialog.locator('[data-about-close]').tap();
  await expect(dialog).toBeHidden();
});

test('phone: the intro keeps Skip intro clear of the visor button', async ({ page }) => {
  await page.goto('/?view=drive&seed=1997&tier=medium&intro=1');
  const skip = page.getByRole('button', { name: 'Skip intro' });
  await expect(skip).toBeVisible();
  const a = (await skip.boundingBox())!;
  const b = (await page.locator('[data-visor-link="about"]').boundingBox())!;
  const overlap = a.x < b.x + b.width && b.x < a.x + a.width && a.y < b.y + b.height && b.y < a.y + a.height;
  expect(overlap).toBe(false);
});
