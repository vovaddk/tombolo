import { defineConfig, devices } from '@playwright/test';

const PAGE = 'http://127.0.0.1:5441/tombolo/';
const software = Boolean(process.env.CI);

export default defineConfig({
  testDir: 'e2e',
  outputDir: 'test-results',
  timeout: software ? 90_000 : 60_000,
  expect: { timeout: software ? 30_000 : 15_000 },
  forbidOnly: software,
  retries: software ? 1 : 0,
  workers: 2,
  fullyParallel: true,
  reporter: software ? [['list'], ['html', { open: 'never' }]] : 'list',
  use: {
    baseURL: PAGE,
    trace: 'retain-on-failure',
    // A server has no graphics card: WebGL runs on the processor there.
    launchOptions: { args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader'] },
  },
  projects: [
    { name: 'desktop', testIgnore: /phone/, use: { ...devices['Desktop Chrome'], viewport: { width: 1440, height: 900 } } },
    { name: 'phone', testMatch: /phone|form|access/, use: { ...devices['Pixel 7'], viewport: { width: 390, height: 844 }, deviceScaleFactor: 1 } },
  ],
  // The built site, under the same path as on GitHub Pages.
  webServer: { command: 'npx vite preview --host 127.0.0.1 --port 5441 --strictPort', url: PAGE, reuseExistingServer: false },
});
