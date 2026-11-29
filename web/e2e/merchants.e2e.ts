import type { MenuItem, MerchantPage } from '../src/api/clients';
import { formatCents } from '../src/ui/money';
import { expect, test } from './fixtures';

test('the merchant list loads through nginx and shows the seeded merchants', async ({ page, request }) => {
  // The first page as the services serve it through the same proxy; the page must show exactly these, in this order, each with its address and state.
  const response = await request.get('/api/merchant/v1/merchants?page=0&size=12');
  expect(response.ok()).toBe(true);
  const merchants = ((await response.json()) as MerchantPage).content;
  expect(merchants.length, 'no merchants: start the demo profile so the simulator seeds them').toBeGreaterThan(0);

  await page.goto('/');

  await expect(page.getByRole('heading', { level: 1, name: 'Merchants' })).toBeVisible();
  const rows = page.getByRole('main').getByRole('listitem');
  await expect(rows).toHaveCount(merchants.length);
  for (const [i, merchant] of merchants.entries()) {
    const row = rows.nth(i);
    await expect(row.getByRole('heading', { level: 2 })).toHaveText(merchant.name ?? '');
    await expect(row.getByText(merchant.address ?? '', { exact: true })).toBeVisible();
    await expect(row.getByText(merchant.open ? 'Open' : 'Closed', { exact: true })).toBeVisible();
  }
});

test("a merchant's row opens its menu, each menu item with its price", async ({ page, request }) => {
  const merchants = ((await (await request.get('/api/merchant/v1/merchants?page=0&size=12')).json()) as MerchantPage).content;
  const first = merchants[0];
  expect(first, 'no merchants: start the demo profile so the simulator seeds them').toBeDefined();
  const menuResponse = await request.get(`/api/merchant/v1/merchants/${String(first?.id)}/menu`);
  const menu = (await menuResponse.json()) as MenuItem[];

  await page.goto('/');
  await page.getByRole('main').getByRole('listitem').first().getByRole('link').click();

  await expect(page.getByRole('heading', { level: 1, name: first?.name ?? '' })).toBeVisible();
  const rows = page.getByRole('main').getByRole('listitem');
  await expect(rows).toHaveCount(menu.length);
  for (const [i, item] of menu.entries()) {
    await expect(rows.nth(i)).toContainText(item.name ?? '');
    await expect(rows.nth(i)).toContainText(formatCents(item.priceCents ?? 0));
  }
});

test('on a phone, Place order is on the first screen once a menu item is chosen', async ({ page, request }) => {
  const merchants = ((await (await request.get('/api/merchant/v1/merchants?page=0&size=12')).json()) as MerchantPage).content;
  const open = merchants.find((merchant) => merchant.open);
  expect(open, 'no open merchant: start the demo profile so the simulator seeds them').toBeDefined();
  const menu = (await (await request.get(`/api/merchant/v1/merchants/${String(open?.id)}/menu`)).json()) as MenuItem[];
  const item = menu.find((menuItem) => menuItem.available);
  expect(item, 'the open merchant has no available menu item').toBeDefined();
  await page.setViewportSize({ width: 390, height: 844 });

  await page.goto(`/merchants/${String(open?.id)}`);
  await page.getByRole('button', { name: `Add one ${item?.name ?? ''}` }).click();

  await expect(page.getByRole('button', { name: 'Place order' })).toBeInViewport({ ratio: 1 });
  await expect(page.getByText(`Total ${formatCents(item?.priceCents ?? 0)}`, { exact: true })).toBeInViewport();
});

test("keyboard focus on a merchant's link rings the whole row, not only the name", async ({ page }) => {
  await page.goto('/');
  const row = page.getByRole('main').getByRole('listitem').first();
  const link = row.getByRole('link');
  await expect(link).toBeVisible();
  for (let presses = 0; presses < 20 && !(await link.evaluate((el) => el === document.activeElement)); presses++) {
    await page.keyboard.press('Tab');
  }
  await expect(link).toBeFocused();

  // The ring is the row's 2px outline; the link's own outline (the width of its text) is off.
  await expect(row).toHaveCSS('outline-style', 'solid');
  await expect(row).toHaveCSS('outline-width', '2px');
  await expect(link).toHaveCSS('outline-style', 'none');
});

test('on a phone, tabbing down the menu never leaves a focused control behind the order bar', async ({ page, request }) => {
  const merchants = ((await (await request.get('/api/merchant/v1/merchants?page=0&size=12')).json()) as MerchantPage).content;
  const open = merchants.find((merchant) => merchant.open);
  expect(open, 'no open merchant: start the demo profile so the simulator seeds them').toBeDefined();
  // Short enough that the menu runs past the fold, so the next stepper is scrolled to where the bar sits.
  await page.setViewportSize({ width: 390, height: 480 });

  await page.goto(`/merchants/${String(open?.id)}`);
  await expect(page.getByRole('region', { name: 'Your order' })).toBeVisible();
  const hidden: string[] = [];
  let scrolled = false;
  for (let presses = 0; presses < 60; presses++) {
    await page.keyboard.press('Tab');
    const focus = await page.evaluate(() => {
      const element = document.activeElement;
      const bar = document.querySelector('section[aria-labelledby="order-bar"]');
      const box = element?.getBoundingClientRect();
      return {
        label: element?.getAttribute('aria-label') ?? element?.textContent ?? '',
        bottom: box?.bottom ?? 0,
        barTop: bar?.getBoundingClientRect().top ?? 0,
        scrollY: window.scrollY,
      };
    });
    if (focus.label === 'Place order') break;
    if (!/^(Add|Remove) one /u.test(focus.label)) continue;
    scrolled ||= focus.scrollY > 0;
    if (focus.bottom > focus.barTop) hidden.push(focus.label);
  }

  expect(scrolled, 'the menu fits the screen: shorten the viewport so tabbing scrolls').toBe(true);
  expect(hidden, 'focused steppers behind the order bar').toEqual([]);
});
