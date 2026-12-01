import { expect, test } from './fixtures';

/**
 * The GitHub Pages demo (VITE_DEMO=1): a visitor orders as the demo customer and watches the order go through every
 * status to Delivered, with the courier on the map, all simulated in the page and nothing requested from elsewhere.
 */
test('a visitor orders and watches it delivered within about 30 seconds', async ({ page }) => {
  test.setTimeout(60_000);
  await page.goto('./');
  await expect(page.getByRole('complementary', { name: 'Demo mode' })).toContainText('simulated data');

  await page.getByRole('link', { name: /Congress Tacos/ }).click();
  await page.getByRole('button', { name: 'Add one Breakfast taco' }).click();
  await page.getByRole('button', { name: 'Place order' }).click();
  await expect(page).toHaveURL(/\/Dropoff\/orders\/\d+$/);

  const current = page.getByRole('list', { name: 'Order status' }).locator('[aria-current="step"]');
  await expect(current.getByText('Placed', { exact: true })).toBeVisible();
  await expect(page.getByRole('status')).toHaveText('Live');
  await expect(current.getByText('Preparing', { exact: true })).toBeVisible({ timeout: 10_000 });
  const courier = page.getByRole('region', { name: 'Order map' }).getByRole('img', { name: 'Courier' });
  await expect(courier).toBeVisible({ timeout: 15_000 });
  await expect(current.getByText('Picked up', { exact: true })).toBeVisible({ timeout: 15_000 });
  await expect(current.getByText('Delivered', { exact: true })).toBeVisible({ timeout: 15_000 });

  // A deep link works after a reload, as GitHub Pages serves every unknown path the app's 404.html.
  await page.reload();
  await expect(current.getByText('Delivered', { exact: true })).toBeVisible();
});
