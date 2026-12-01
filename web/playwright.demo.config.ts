import { defineConfig, devices } from '@playwright/test';

/**
 * The demo build's smoke test: a real browser against `npm run build:demo` served by `vite preview`, the way GitHub
 * Pages serves it (under /Dropoff/). No backend: the services are simulated in the page. Build first, then
 * `npm run e2e:demo`.
 */
export default defineConfig({
  testDir: 'e2e',
  testMatch: '**/*.demo.ts',
  forbidOnly: !!process.env['CI'],
  retries: process.env['CI'] ? 1 : 0,
  reporter: process.env['CI'] ? [['list'], ['html', { open: 'never' }]] : 'list',
  use: { baseURL: 'http://localhost:4174/Dropoff/', trace: 'on-first-retry' },
  webServer: {
    command: 'npx vite preview --mode demo --port 4174 --strictPort',
    url: 'http://localhost:4174/Dropoff/',
    reuseExistingServer: false,
  },
  projects: [{ name: 'chromium', use: { ...devices['Desktop Chrome'] } }],
});
