import type { components } from '../src/api/generated/merchant';
import { expect, test } from './fixtures';

type MerchantPage = components['schemas']['PagedModelMerchantResponse'];

test('the merchant list loads through nginx and shows the seeded merchants', async ({ page, request }) => {
  // The first page as the services serve it through the same proxy; the page must show exactly these, in this order, each with its address and state.
  const response = await request.get('/api/merchant/v1/merchants?page=0&size=12');
  expect(response.ok()).toBe(true);
  const merchants = ((await response.json()) as MerchantPage).content;
  expect(merchants.length, 'no merchants: start the demo profile so the simulator seeds them').toBeGreaterThan(0);

  await page.goto('/');

  await expect(page.getByRole('heading', { level: 1, name: 'Merchants' })).toBeVisible();
  const cards = page.getByRole('main').getByRole('listitem');
  await expect(cards).toHaveCount(merchants.length);
  for (const [i, merchant] of merchants.entries()) {
    const card = cards.nth(i);
    await expect(card.getByRole('heading', { level: 2 })).toHaveText(merchant.name ?? '');
    await expect(card.getByText(merchant.address ?? '', { exact: true })).toBeVisible();
    await expect(card.getByText(merchant.open ? 'Open' : 'Closed', { exact: true })).toBeVisible();
  }
});
