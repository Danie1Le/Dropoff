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
  reporter: process.env['CI'] ? [['list'], ['html', { open: 'never' }]] : 'list',
  use: {
    baseURL: process.env['E2E_BASE_URL'] ?? 'http://localhost:8080',
    trace: 'retain-on-failure',
  },
  projects: [{ name: 'chromium', use: { ...devices['Desktop Chrome'] } }],
});
