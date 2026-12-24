import { defineConfig } from '@playwright/test';
import chromium from './playwright.config';
import safari from './safari.config';

/**
 * Tests the site online (live.ts), and starts nothing on this computer. GitHub does it once a week (weekly.yml):
 *
 *   npx playwright test --config live.config.ts --project chromium
 *
 * SITE names another address, such as http://localhost:4200.
 */
const online = { baseURL: process.env['SITE'] ?? 'https://longhall.dev' };

export default defineConfig({
  ...chromium,
  webServer: undefined,
  testMatch: 'live.ts',
  // A line that is down for a moment is no news.
  retries: 2,
  use: {},
  projects: [
    { name: 'chromium', use: { ...chromium.use, ...online } },
    { name: 'safari', use: { ...safari.use, ...online } },
  ],
});
