import { defineConfig } from '@playwright/test';

export default defineConfig({
  testDir: 'tests/e2e',
  timeout: 90_000,
  // The 3D opening is drawn by the processor here, which leaves little of it for the page.
  expect: { timeout: 20_000 },
  fullyParallel: true,
  workers: 2,
  // Without a graphics card, Chromium draws WebGL in software only when told to.
  use: { baseURL: 'http://localhost:4173', viewport: { width: 1360, height: 820 }, launchOptions: { args: ['--enable-unsafe-swiftshader'] } },
  webServer: { command: 'npm run preview -- --port 4173 --strictPort', url: 'http://localhost:4173', reuseExistingServer: !process.env.CI },
});
