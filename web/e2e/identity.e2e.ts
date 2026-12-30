import { expect, test } from './fixtures';

test('the app has a cached icon and a description, and no link preview pointing at the demo', async ({ page }) => {
  await page.goto('/');

  const icon = await page.request.get((await page.locator('link[rel="icon"]').getAttribute('href')) ?? '');
  expect(icon.headers()['content-type']).toContain('image/svg+xml');
  expect(icon.headers()['cache-control']).toContain('immutable');
  await expect(page.locator('meta[name="description"]')).toHaveAttribute('content', /courier/);
  expect(await page.content()).not.toContain('github.io');
});
