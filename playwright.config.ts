/**
 * Golden frames (tests/golden): seed 1997 at 1440×900, High and Medium tiers, in a
 * real GPU browser on this machine (headed Chrome, so WebGPU runs on the GPU).
 *
 *   npm run test:golden                    compare with the baselines
 *   npm run test:golden -- --update-snapshots   accept new baselines
 *   GOLDEN_PORT=4322 npm run test:golden    against a dev server on another port
 */
import { defineConfig } from '@playwright/test';

/** Dev server port (GOLDEN_PORT overrides it when 4321 is taken by another checkout). */
const PORT = Number(process.env.GOLDEN_PORT ?? 4321);

export default defineConfig({
  testDir: 'tests/golden',
  snapshotPathTemplate: '{testDir}/baseline/{arg}{ext}',
  outputDir: 'test-results',
  timeout: 90_000,
  workers: 1,
  reporter: [['list']],
  expect: {
    toHaveScreenshot: { maxDiffPixelRatio: 0.001, threshold: 0.1, animations: 'disabled', caret: 'hide' },
  },
  use: {
    baseURL: `http://127.0.0.1:${PORT}`,
    channel: 'chrome',
    headless: false,
    viewport: { width: 1440, height: 900 },
    deviceScaleFactor: 1,
  },
  webServer: {
    command: `npx astro dev --port ${PORT}`,
    url: `http://127.0.0.1:${PORT}`,
    reuseExistingServer: true,
    timeout: 120_000,
  },
});
