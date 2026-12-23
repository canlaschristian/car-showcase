import { defineConfig, devices } from '@playwright/test';
import chromium from './playwright.config';

/** The page that runs already, or nothing: then the tests start the whole site, as playwright.config.ts does. */
const site = process.env['SITE'];

/** The browser tests in Playwright's build of Safari's engine. */
export default defineConfig({
  ...chromium,
  workers: 2,
  timeout: 120_000,
  expect: { timeout: 45_000 },
  reporter: [['list'], ['html', { open: 'never' }]],
  webServer: site ? undefined : chromium.webServer,
  use: { ...devices['Desktop Safari'], baseURL: site ?? chromium.use?.baseURL, trace: 'retain-on-failure' },
});
