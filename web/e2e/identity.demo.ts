import { expect, test } from './fixtures';

/** What a tab, a bookmark and a pasted link show of the demo. Link previews need the picture at an absolute address. */
test('the demo has an icon, a description and a link preview with its picture', async ({ page }) => {
  await page.goto('./');
  const content = (selector: string) => page.locator(selector).getAttribute('content');

  const icon = await page.request.get((await page.locator('link[rel="icon"]').getAttribute('href')) ?? '');
  expect(icon.headers()['content-type']).toContain('image/svg+xml');
  expect(await content('meta[name="description"]')).toBeTruthy();
  expect(await content('meta[property="og:title"]')).toContain('Dropoff');
  expect(await content('meta[property="og:description"]')).toBeTruthy();

  const picture = new URL((await content('meta[property="og:image"]')) ?? '');
  expect(picture.href).toMatch(/^https:\/\/danie1le\.github\.io\/Dropoff\//);
  const served = await page.request.get(picture.pathname);
  expect(served.headers()['content-type']).toBe('image/png');
  // A PNG holds its width and height at bytes 16 and 20.
  const png = await served.body();
  expect([png.readUInt32BE(16), png.readUInt32BE(20)]).toEqual([1200, 630]);
  expect(png.length).toBeLessThan(300_000);
});
