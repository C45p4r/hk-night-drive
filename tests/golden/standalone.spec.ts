/**
 * M4 checkpoint 1: the drive stands alone. About this drive opens from the sun
 * visor by mouse, by keyboard only, in Simple (Lite) view and without JavaScript;
 * it's a modal dialog, and Esc goes back to the road. P pulls over at the lay-by.
 * The old portfolio page URLs are the 404 page.
 */
import { expect, test, type Page } from '@playwright/test';

const DRIVE = '/?view=drive&seed=1997&tier=medium&intro=0';

async function driveLive(page: Page) {
  await page.waitForSelector('html[data-drive="live"]', { state: 'attached', timeout: 45_000 });
}

function collectErrors(page: Page) {
  const errors: string[] = [];
  page.on('console', (m) => m.type() === 'error' && errors.push(m.text()));
  page.on('pageerror', (e) => errors.push(e.message));
  return errors;
}

const about = (page: Page) => page.getByRole('dialog', { name: 'About this drive' });
const card = (page: Page) => page.locator('[data-visor-link="about"]');

test('keyboard only: Tab to the visor card, Enter, then Esc back to the road', async ({ page }) => {
  const errors = collectErrors(page);
  await page.goto(DRIVE);
  await driveLive(page);

  await page.keyboard.press('Tab'); // skip link
  await page.keyboard.press('Tab');
  await expect(card(page)).toBeFocused();
  await page.keyboard.press('Enter');

  await expect(about(page)).toBeVisible();
  expect(await about(page).evaluate((d) => d.matches(':modal'))).toBe(true);
  await expect(page.locator('#about-title')).toBeFocused();
  // The car drives on behind it.
  expect(await page.evaluate(() => window.__drive!.sim.phase)).toBe('cruise');

  // Focus stays inside the dialog.
  for (let i = 0; i < 4; i++) {
    await page.keyboard.press('Tab');
    const inside = await page.evaluate(() => !!document.activeElement?.closest('dialog') || document.activeElement === document.body);
    expect(inside).toBe(true);
  }

  await page.keyboard.press('Escape');
  await expect(page.getByRole('dialog')).toHaveCount(0);
  await expect(card(page)).toBeFocused();
  expect(new URL(page.url()).hash).toBe('');
  expect(errors).toEqual([]);
});

test('mouse: the visor card opens About this drive, Close shuts it', async ({ page }) => {
  const errors = collectErrors(page);
  await page.goto(DRIVE);
  await driveLive(page);
  // The link rides on the 3D card, which moves with the road, so it's never "stable".
  await card(page).click({ force: true });
  await expect(about(page)).toBeVisible();
  await about(page).getByRole('link', { name: /Close/ }).click();
  await expect(page.getByRole('dialog')).toHaveCount(0);
  expect(errors).toEqual([]);
});

test('Simple view: the visor card opens About this drive over the poster', async ({ page }) => {
  const errors = collectErrors(page);
  await page.goto('/?view=simple');
  await expect(page.locator('html')).toHaveAttribute('data-view', 'simple');
  await expect(page.locator('canvas')).toHaveCount(0);
  await card(page).click();
  await expect(about(page)).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(page.getByRole('dialog')).toHaveCount(0);
  expect(errors).toEqual([]);
});

test('P pulls over at the lay-by; Esc drives on', async ({ page }) => {
  // The next lay-by can be most of a 1.6 km loop away: up to about 85 s at 70 km/h.
  test.setTimeout(150_000);
  const errors = collectErrors(page);
  await page.goto(DRIVE);
  await driveLive(page);
  await page.keyboard.press('p');
  await expect.poll(() => page.evaluate(() => window.__drive!.car.pullOver)).toBe(true);
  await expect.poll(() => page.evaluate(() => window.__drive!.sim.phase), { timeout: 110_000 }).toBe('parked');
  const snap = await page.evaluate(() => window.__drive!.snapshot());
  expect(snap.lane).toBe(1);
  expect(snap.gear).toBe('P');
  expect(snap.speedKmh).toBe(0);
  await page.keyboard.press('Escape');
  await expect.poll(() => page.evaluate(() => window.__drive!.sim.phase)).toMatch(/rejoining|cruise/);
  expect(errors).toEqual([]);
});

test('the old portfolio pages are gone', async ({ page }) => {
  for (const path of ['/work', '/notes', '/cv', '/about', '/contact', '/keystatic']) {
    const response = await page.goto(path);
    expect(response?.status(), path).toBe(404);
    await expect(page.getByRole('heading', { name: 'Wrong turn' })).toBeVisible();
  }
  await expect(page.getByRole('link', { name: 'Back to the drive' })).toHaveAttribute('href', '/');
});

test.describe('without JavaScript', () => {
  test.use({ javaScriptEnabled: false });
  test('the visor card is a plain link and #about shows the dialog', async ({ page }) => {
    await page.goto('/');
    await expect(card(page)).toHaveAttribute('href', '#about');
    await expect(page.locator('#about')).toBeHidden();
    await page.goto('/#about');
    await expect(page.locator('#about')).toBeVisible();
    await expect(page.locator('#about-title')).toHaveText('About this drive');
    await expect(page.locator('#about').getByRole('link', { name: /Close/ })).toHaveAttribute('href', '#');
  });
});
