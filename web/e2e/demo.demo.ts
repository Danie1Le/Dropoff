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

test('the longest names and address, with no spaces, fit a 320 px screen', async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 640 });
  const sideways = () => page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
  // The demo's merchants are made in its script, so the long merchant and menu item names go in there.
  await page.route('**/assets/index-*.js', async (route) => {
    const response = await route.fetch();
    const script = await response.text();
    const body = script.replaceAll('Congress Tacos', 'M'.repeat(200)).replaceAll('Breakfast taco', 'I'.repeat(200));
    await route.fulfill({ response, body });
  });
  await page.goto('./customers/new');
  await page.getByLabel('Name').fill('N'.repeat(200));
  await page.getByLabel('Address', { exact: true }).fill('A'.repeat(500));
  await page.getByRole('button', { name: 'Place pin at map centre' }).click();
  await page.getByRole('button', { name: 'Create customer', exact: true }).click();

  await page.getByRole('link', { name: 'M'.repeat(200) }).click();
  // The menu closes when focus moves to a page that has just opened, so the page comes first.
  await expect(page.getByRole('heading', { level: 1, name: 'M'.repeat(200) })).toBeVisible();
  await page.getByRole('button', { name: /^Customer N/ }).click();
  await expect(page.getByRole('button', { name: /^N{200}$/ })).toBeVisible();
  expect(await sideways()).toBe(0);
  await page.keyboard.press('Escape');

  await page.getByRole('button', { name: `Add one ${'I'.repeat(200)}` }).click();
  expect(await sideways()).toBe(0);
  await page.getByRole('button', { name: 'Place order' }).click();
  await expect(page.getByText('A'.repeat(500))).toBeVisible();
  await expect(page.getByRole('link', { name: 'M'.repeat(200) })).toBeVisible();
  await expect(page.getByText(`1 × ${'I'.repeat(200)}`)).toBeVisible();
  expect(await sideways()).toBe(0);
});
