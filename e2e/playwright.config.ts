import { execSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { defineConfig, devices } from '@playwright/test';

const apiProject = '../api/src/Showroom.Api';

/** Not the port for development, so that a running "dotnet run" is never in the way. */
export const apiAddress = 'http://localhost:5081';
export const siteAddress = 'http://localhost:8787';

/** Page and API are both built from this commit. */
export const commit = execSync('git rev-parse HEAD', { encoding: 'utf8' }).trim();

/** CI sets the variable to its container. On your machine it is the database you develop with. */
const database: string =
  process.env['ConnectionStrings__Showroom'] ??
  JSON.parse(readFileSync(`${apiProject}/appsettings.Development.json`, 'utf8')).ConnectionStrings
    .Showroom;

const secret = 'only-for-these-tests';

/**
 * Runs the site as it runs online: the real Worker in front of the real API, which refuses every call without
 * the Worker's secret. So these tests also prove that both sides agree on that secret.
 */
export default defineConfig({
  testMatch: ['*.spec.ts', 'live.ts'],
  forbidOnly: !!process.env['CI'],
  // The tests of one file run at the same time too: each is a visitor of its own. GitHub shares them out over several
  // machines (ci.yml).
  fullyParallel: true,
  // GitHub's machines draw on their processor, so most of a test is waiting for pictures. One of them may take twice as
  // long as the others for every test that draws, and on such a one the longest took 132 s on 26 December 2026. Two more
  // say themselves that they are slow (`test.slow`) and get three times this limit: switching the level twice took 186 s
  // there, and the tour of all five cars 156 s.
  timeout: 180_000,
  // The browsers draw on the processor and leave the API beside them little of it. With all 12 cores busy, answers
  // that take milliseconds took 8 to 21 s on 23 December 2026, and readying the models blocks a page for seconds. So
  // with Playwright's standard of 5 s a check fails by chance, and with 30 s the hall itself did not always arrive.
  // With 60 s a slow machine of GitHub's did not always get two detailed cars ready.
  expect: { timeout: 90_000 },
  reporter: process.env['CI'] ? [['list'], ['html', { open: 'never' }]] : 'list',
  use: {
    ...devices['Desktop Chrome'],
    baseURL: siteAddress,
    trace: 'retain-on-failure',
    // CI machines have no graphics card. With these, Chromium draws WebGL on the processor (docs/testing.md).
    launchOptions: {
      args: ['--use-gl=angle', '--use-angle=swiftshader-webgl', '--enable-unsafe-swiftshader'],
    },
  },
  webServer: [
    {
      command: [
        `dotnet run --project ${apiProject} -- --migrate`,
        `dotnet run --project ${apiProject} --no-build --no-launch-profile -- --urls ${apiAddress}`,
      ].join(' && '),
      env: { ConnectionStrings__Showroom: database, Worker__Secret: secret },
      url: `${apiAddress}/health/live`,
      timeout: 120_000,
    },
    {
      // Playwright starts this only when the API above answers.
      command: [
        `npm run catalogue -- ${apiAddress}`,
        `npm run build -- --define "BUILD_COMMIT='${commit}'"`,
        'node ../e2e/add-probe.mjs',
        `npx wrangler dev --port 8787 --var API_ORIGIN:${apiAddress} --var WORKER_SECRET:${secret}`,
      ].join(' && '),
      cwd: '../web',
      env: { WORKER_SECRET: secret, WRANGLER_SEND_METRICS: 'false' },
      url: siteAddress,
      timeout: 120_000,
    },
  ],
});
