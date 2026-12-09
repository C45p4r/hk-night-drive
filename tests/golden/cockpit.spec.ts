/**
 * M3 checkpoint 2: the cockpit's controls work when clicked (brief: Instrument
 * cluster, Centre panel). Real mouse clicks on the canvas, aimed at each control's
 * place on screen, as the camera projects it.
 */
import { expect, test, type Page } from '@playwright/test';

const DRIVE = '/?view=drive&seed=1997&tier=medium&intro=0';

function collectErrors(page: Page) {
  const errors: string[] = [];
  page.on('console', (m) => m.type() === 'error' && errors.push(m.text()));
  page.on('pageerror', (e) => errors.push(e.message));
  return errors;
}

/** Waits for the cockpit chunk to be live on the cabin model. */
async function cockpitLive(page: Page) {
  await page.waitForSelector('html[data-drive="live"]', { state: 'attached', timeout: 45_000 });
  await expect.poll(() => page.evaluate(() => typeof window.__drive?.press), { timeout: 20_000 }).toBe('function');
}

/** Where a control is on screen (CSS px): the middle of its projected vertices, `fx` of its width off centre. */
async function whereIs(page: Page, name: string, fx = 0): Promise<[number, number]> {
  return page.evaluate(
    ([name, fx]) => {
      type V = { fromBufferAttribute(a: unknown, i: number): V; applyMatrix4(m: unknown): V; project(c: unknown): V; x: number; y: number };
      type M = { isMesh?: boolean; geometry: { getAttribute(n: string): { count: number } }; matrixWorld: unknown };
      const { scene, camera } = (
        window.__drive!.three as () => { scene: { getObjectByName(n: string): { traverse(f: (o: M) => void): void } }; camera: { position: { clone(): V } } }
      )();
      const v = camera.position.clone();
      let [x0, x1, y0, y1] = [Infinity, -Infinity, Infinity, -Infinity];
      scene.getObjectByName(name as string).traverse((m) => {
        if (!m.isMesh) return;
        const pos = m.geometry.getAttribute('position');
        for (let i = 0; i < pos.count; i++) {
          v.fromBufferAttribute(pos, i).applyMatrix4(m.matrixWorld).project(camera);
          [x0, x1, y0, y1] = [Math.min(x0, v.x), Math.max(x1, v.x), Math.min(y0, v.y), Math.max(y1, v.y)];
        }
      });
      const x = (x0 + x1) / 2 + ((fx as number) * (x1 - x0)) / 2;
      const y = (y0 + y1) / 2;
      return [((x + 1) / 2) * innerWidth, ((1 - y) / 2) * innerHeight] as [number, number];
    },
    [name, fx] as const,
  );
}

async function click(page: Page, name: string, fx = 0) {
  const [x, y] = await whereIs(page, name, fx);
  await page.mouse.click(x, y);
}

const car = (page: Page) => page.evaluate(() => JSON.parse(JSON.stringify(window.__drive!.car)));

test('the drive-mode dial, EV, seat heater and climate panel answer clicks', async ({ page }) => {
  const errors = collectErrors(page);
  await page.goto(DRIVE);
  await cockpitLive(page);

  await click(page, 'drive-mode-dial', 0.6);
  expect((await car(page)).mode).toBe('SPORT');
  await click(page, 'drive-mode-dial', -0.6);
  expect((await car(page)).mode).toBe('ECO');
  await click(page, 'drive-mode-dial');
  expect((await car(page)).mode).toBe('NORMAL');
  await expect.poll(() => page.evaluate(() => window.__drive!.snapshot().mode)).toBe('NORMAL');

  await click(page, 'ev-button');
  await click(page, 'seat-heat-right');
  await click(page, 'temp-up-right');
  await click(page, 'climate-fan-up');
  const c = await car(page);
  expect(c.ev).toBe(true);
  expect(c.seatHeat[1]).toBe(1);
  expect(c.climate.tempRight).toBe(22.5);
  expect(c.climate.fan).toBe(4);
  expect(c.climate.auto).toBe(false);

  // The hand cursor and a tooltip over a control.
  const [x, y] = await whereIs(page, 'hazard-button');
  await page.mouse.move(x, y);
  const canvas = page.locator('.drive-canvas canvas');
  await expect.poll(() => canvas.evaluate((el: HTMLCanvasElement) => [getComputedStyle(el).cursor, el.title].join('|'))).toMatch(/^pointer\|Hazard/);
  expect(errors).toEqual([]);
});

test('hazard pulls over and parks; POWER turns the car off and back on; D sets off', async ({ page }) => {
  // The next lay-by can be most of a 1.6 km loop away: up to about 85 s at 70 km/h.
  test.setTimeout(150_000);
  const errors = collectErrors(page);
  await page.goto(DRIVE);
  await cockpitLive(page);

  // While driving, POWER only shows a notice.
  await click(page, 'power-button');
  expect((await car(page)).power).toBe('on');

  await click(page, 'hazard-button');
  expect((await car(page)).hazard).toBe(true);
  await expect.poll(() => page.evaluate(() => window.__drive!.sim.phase), { timeout: 110_000 }).toBe('parked');
  await click(page, 'hazard-button');

  await click(page, 'power-button');
  expect((await car(page)).power).toBe('off');
  await click(page, 'power-button');
  expect((await car(page)).power).toBe('starting');
  await expect.poll(() => page.evaluate(() => window.__drive!.car.power), { timeout: 10_000 }).toBe('on');

  await click(page, 'shift-lever');
  await expect.poll(() => page.evaluate(() => window.__drive!.sim.phase)).toMatch(/rejoining|cruise/);
  expect(errors).toEqual([]);
});

test('the Remote Touch picks Pull over from the menu', async ({ page }) => {
  const errors = collectErrors(page);
  await page.goto(DRIVE);
  await cockpitLive(page);

  await click(page, 'remote-menu');
  // The menu's tiles sit in a row, Pull over on the left: drag the cursor left onto it, then press.
  const [x, y] = await whereIs(page, 'remote-touch');
  await page.mouse.move(x, y);
  await page.mouse.down();
  await page.mouse.move(x - 120, y, { steps: 12 });
  await page.mouse.up();
  await page.mouse.click(x, y);
  await expect.poll(() => page.evaluate(() => window.__drive!.car.pullOver)).toBe(true);
  expect(await page.evaluate(() => window.__drive!.sim.autopilot)).toBe(true);
  expect(errors).toEqual([]);
});
