/**
 * M5 checkpoint 1: WCAG 2.1 AA with axe over every view (the drive, Simple view, the
 * intro's title card, About this drive open in both views, the 404 page), plus the
 * SEO tags. A serious or critical violation fails the test.
 */
import AxeBuilder from '@axe-core/playwright';
import { expect, test, type Page } from '@playwright/test';

const TAGS = ['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa'];

async function audit(page: Page, label: string) {
  // The Leva panel, stats overlay and Astro's toolbar exist only in local dev, never in production.
  const { violations } = await new AxeBuilder({ page })
    .withTags(TAGS)
    .exclude('[class*="leva-c-"]')
    .exclude('astro-dev-toolbar')
    .analyze();
  for (const v of violations) {
    console.log(`${label}: [${v.impact}] ${v.id}: ${v.help}`);
    for (const n of v.nodes.slice(0, 4)) console.log(`    ${n.target.join(' ')}: ${n.failureSummary?.split('\n')[1] ?? ''}`);
  }
  const blocking = violations.filter((v) => v.impact === 'serious' || v.impact === 'critical');
  expect(blocking.map((v) => v.id), label).toEqual([]);
}

const live = (page: Page) => page.waitForSelector('html[data-drive="live"]', { state: 'attached', timeout: 45_000 });

test('drive view', async ({ page }) => {
  await page.goto('/?view=drive&seed=1997&tier=medium&intro=0');
  await live(page);
  await audit(page, 'drive');
});

test('drive view with About this drive open', async ({ page }) => {
  await page.goto('/?view=drive&seed=1997&tier=medium&intro=0');
  await live(page);
  await page.locator('[data-visor-link="about"]').click({ force: true });
  await expect(page.getByRole('dialog', { name: 'About this drive' })).toBeVisible();
  await audit(page, 'drive + about');
});

test('Simple view', async ({ page }) => {
  await page.goto('/?view=simple');
  await audit(page, 'simple');
});

test('Simple view with About this drive open', async ({ page }) => {
  await page.goto('/?view=simple#about');
  await expect(page.getByRole('dialog', { name: 'About this drive' })).toBeVisible();
  await audit(page, 'simple + about');
});

test('intro title card', async ({ page }) => {
  await page.goto('/?view=drive&seed=1997&tier=medium&intro=1');
  await page.waitForSelector('html[data-intro]', { state: 'attached' });
  await page.waitForTimeout(1500);
  await audit(page, 'intro');
});

test('404 page', async ({ page }) => {
  const res = await page.goto('/work');
  expect(res?.status()).toBe(404);
  await audit(page, '404');
});

test('reduced motion starts in Simple view', async ({ browser }) => {
  const context = await browser.newContext({ reducedMotion: 'reduce' });
  const page = await context.newPage();
  await page.goto('/');
  await expect(page.locator('html')).toHaveAttribute('data-view', 'simple');
  await context.close();
});

test('SEO tags, robots and sitemap', async ({ page, request }) => {
  await page.goto('/?view=simple');
  const meta = (sel: string) => page.locator(sel).getAttribute('content');
  const canonical = await page.locator('link[rel="canonical"]').getAttribute('href');
  expect(canonical).toBe('https://hk-night-drive.c45p4r.dev/');
  expect(await meta('meta[property="og:image"]')).toMatch(/social-card\.jpg$/);
  expect(await meta('meta[name="twitter:card"]')).toBe('summary_large_image');
  const ld = JSON.parse((await page.locator('script[type="application/ld+json"]').textContent()) ?? '{}');
  expect(ld['@type']).toBe('WebSite');
  expect(ld.url).toBe(canonical);

  const card = await request.get(new URL(await meta('meta[property="og:image"]') ?? '').pathname);
  expect(card.status()).toBe(200);
  expect((await request.get('/robots.txt')).status()).toBe(200);
  const sitemap = await (await request.get('/sitemap.xml')).text();
  expect(sitemap).toContain(`<loc>${canonical}</loc>`);
});
