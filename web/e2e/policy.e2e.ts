import { test } from './fixtures';

/** Expected to fail: an image from a host the Content-Security-Policy does not allow must trip the check. */
test('an image the Content-Security-Policy refuses fails the test', async ({ page }) => {
  test.fail();
  await page.goto('/');
  const refused = page.waitForEvent('console');
  await page.evaluate(() => {
    const image = new Image();
    image.src = 'https://images.example/logo.png';
    document.body.append(image);
  });
  await refused;
});
