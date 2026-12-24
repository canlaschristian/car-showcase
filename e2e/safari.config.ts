import { defineConfig, devices } from '@playwright/test';
import chromium from './playwright.config';

/** The same tests in Safari's engine, which every browser on an iPhone uses. */
export default defineConfig({
  ...chromium,
  use: {
    ...devices['Desktop Safari'],
    // As in Chromium: four times as many pixels take four times as long without a graphics card.
    deviceScaleFactor: 1,
    baseURL: chromium.use?.baseURL,
    trace: 'retain-on-failure',
  },
});
