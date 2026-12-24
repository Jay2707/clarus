import { defineConfig } from '@playwright/test';

export default defineConfig({
  testDir: 'tests/e2e',
  timeout: 90_000,
  reporter: 'list', // with times, so that a slow machine shows in the log
  // The processor does everything here: the language model, and in one test the 3D opening.
  expect: { timeout: 20_000 },
  fullyParallel: true,
  workers: 2,
  // Without a graphics card, Chromium draws WebGL in software only when told to.
  use: { baseURL: 'http://localhost:4173', viewport: { width: 1360, height: 820 }, launchOptions: { args: ['--enable-unsafe-swiftshader'] } },
  webServer: { command: 'npm run preview -- --port 4173 --strictPort', url: 'http://localhost:4173', reuseExistingServer: !process.env.CI },
});
