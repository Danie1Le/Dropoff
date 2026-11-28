import { defineConfig, devices } from '@playwright/test';

/**
 * End-to-end tests (M9-2): a real browser against the running Compose stack, through nginx (ADR-0009). Start the stack
 * with `docker compose --profile demo up -d --build`, then `npm run e2e`. `E2E_BASE_URL` points it elsewhere. There is
 * no `webServer`: the stack is the system under test, and CI starts it before this runs.
 */
export default defineConfig({
  testDir: 'e2e',
  testMatch: '**/*.e2e.ts',
  forbidOnly: !!process.env['CI'],
  // One stack, one writer: later specs create customers and orders on it, so files must not run in parallel.
  workers: 1,
  retries: process.env['CI'] ? 1 : 0,
  reporter: process.env['CI'] ? [['list'], ['html', { open: 'never' }]] : 'list',
  use: {
    baseURL: process.env['E2E_BASE_URL'] ?? 'http://localhost:8080',
    trace: 'on-first-retry',
  },
  projects: [{ name: 'chromium', use: { ...devices['Desktop Chrome'] } }],
});
