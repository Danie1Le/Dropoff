import type { APIRequestContext, APIResponse } from '@playwright/test';
import type { components as MerchantComponents } from '../src/api/generated/merchant';
import type { components as OrderComponents } from '../src/api/generated/order';
import { expect, test } from './fixtures';

type Merchant = MerchantComponents['schemas']['MerchantResponse'];
type MenuItem = MerchantComponents['schemas']['MenuItemResponse'];
type Order = OrderComponents['schemas']['OrderResponse'];
type Courier = { id: number };
type Offer = { offerId: number; orderId: number };

/**
 * Where this test's merchant is, inside the demo area. Its courier waits on the same spot, so dispatch, which offers a
 * ready order to the nearest available courier, picks it over any simulator courier.
 */
const KITCHEN = { lat: 30.2611, lng: -97.7522 };

/**
 * Waits until order-service has its own copy of `item` (ADR-0007), learnt over Kafka after merchant-service created
 * it: until then an order for it is refused as MENU_ITEM_UNKNOWN. The probe orders the item from another open merchant,
 * so once the copy exists it is refused as MENU_ITEM_WRONG_MERCHANT instead, and never places an order.
 */
async function untilOrderServiceKnows(request: APIRequestContext, item: MenuItem) {
  const probe = await bodyOf<{ id: number }>(
    request.post('/api/order/v1/customers', {
      data: { name: 'Timeline Test Probe', address: '600 Congress Ave, Austin', ...KITCHEN },
    }),
  );
  const merchants = await bodyOf<{ content?: Merchant[] }>(request.get('/api/merchant/v1/merchants?size=50'));
  const elsewhere = merchants.content?.find((other) => other.open === true && other.id !== item.merchantId);
  expect(elsewhere, 'another open merchant to probe with').toBeDefined();
  await expect
    .poll(
      async () => {
        const refused = await request.post('/api/order/v1/orders', {
          headers: { 'Idempotency-Key': crypto.randomUUID() },
          data: { customerId: probe.id, merchantId: elsewhere?.id, lines: [{ menuItemId: item.id, quantity: 1 }] },
        });
        return ((await refused.json()) as { code?: string }).code;
      },
      { timeout: 30_000 },
    )
    .toBe('MENU_ITEM_WRONG_MERCHANT');
}

/** The body of a 2xx response; anything else fails the test with the response's own words. */
async function bodyOf<T>(pending: Promise<APIResponse>): Promise<T> {
  const response = await pending;
  expect(response.ok(), `${response.url()} answered ${String(response.status())}: ${await response.text()}`).toBe(true);
  return (await response.json()) as T;
}

test('an order placed in the app is tracked live to Delivered as the merchant and courier act', async ({
  page,
  request,
}) => {
  // Kafka hand-offs and dispatch sit between the steps. The budget covers every wait below (170 s of polls plus 5 s per
  // assertion), so a stalled step fails with its own message rather than the test's timeout.
  test.setTimeout(270_000);
  // A merchant of its own, so no simulator merchant bot (they work only the merchants they seeded) accepts the order.
  const merchant = await bodyOf<Merchant>(
    request.post('/api/merchant/v1/merchants', {
      data: { name: 'Timeline Test Kitchen', address: '600 Congress Ave, Austin', ...KITCHEN },
    }),
  );
  const merchantId = String(merchant.id);
  const taco = await bodyOf<MenuItem>(
    request.post(`/api/merchant/v1/merchants/${merchantId}/menu-items`, {
      data: { name: 'Test taco', priceCents: 499 },
    }),
  );
  // Order-service learns of a new merchant over Kafka: its list of the merchant's orders is a 404 until then.
  await expect
    .poll(async () => (await request.get(`/api/order/v1/merchants/${merchantId}/orders`)).status(), { timeout: 30_000 })
    .toBe(200);
  await untilOrderServiceKnows(request, taco);

  // The customer orders in the browser, creating themselves on the way.
  await page.goto(`/merchants/${merchantId}`);
  await page.getByRole('button', { name: 'Add one Test taco' }).click();
  await page.getByRole('button', { name: 'Place order' }).click();
  await expect(page.getByRole('heading', { level: 1, name: 'Create customer' })).toBeVisible();
  await page.getByRole('textbox', { name: 'Name' }).fill('Timeline Test Customer');
  await page.getByRole('textbox', { name: 'Address' }).fill('500 Congress Ave, Austin');
  await page.getByRole('region', { name: 'Delivery address map' }).click();
  await page.getByRole('button', { name: 'Create customer' }).click();
  await page.getByRole('button', { name: 'Place order' }).click();
  await expect(page).toHaveURL(/\/orders\/\d+$/);
  const orderId = new URL(page.url()).pathname.split('/').at(-1) ?? '';

  const timeline = page.getByRole('list', { name: 'Order status' });
  const current = timeline.locator('[aria-current="step"]');
  await expect(current.getByText('Placed', { exact: true })).toBeVisible();
  await expect(page.getByRole('status')).toHaveText('Live');

  // The merchant works the order over REST; each step reaches the page live.
  const merchantStep = (step: string) =>
    bodyOf<Order>(request.post(`/api/order/v1/merchants/${merchantId}/orders/${orderId}/${step}`));
  await merchantStep('accept');
  await expect(current.getByText('Accepted', { exact: true })).toBeVisible();
  await expect(current).toContainText('Merchant');
  await merchantStep('start-preparing');
  await expect(current.getByText('Preparing', { exact: true })).toBeVisible();

  // A courier registers next to the merchant and goes available just before the order is ready.
  const courier = await bodyOf<Courier>(
    request.post('/api/dispatch/v1/couriers', { data: { name: 'Timeline Test Courier' } }),
  );
  const courierPath = `/api/dispatch/v1/couriers/${String(courier.id)}`;
  // However the test ends, the courier goes offline, so it takes no offers for other orders in the shared stack.
  try {
    await bodyOf(request.put(`${courierPath}/location`, { data: KITCHEN }));
    await bodyOf(request.patch(`${courierPath}/status`, { data: { status: 'AVAILABLE' } }));
    await merchantStep('ready');
    await expect(current.getByText('Ready', { exact: true })).toBeVisible();
    await expect(current).toContainText('Finding a courier');

    // The courier takes the offer for this order. With simulator bots running, an offer for one of their orders can
    // come first: the courier declines it and waits for this one.
    let offer: Offer | undefined;
    await expect
      .poll(
        async () => {
          const response = await request.get(`${courierPath}/offers/current`);
          if (response.status() !== 200) return undefined;
          const open = (await response.json()) as Offer;
          if (String(open.orderId) === orderId) offer = open;
          else await request.post(`${courierPath}/offers/${String(open.offerId)}/decline`);
          return offer?.offerId;
        },
        { timeout: 60_000 },
      )
      .toBeDefined();
    await bodyOf(request.post(`${courierPath}/offers/${String(offer?.offerId)}/accept`));
    // Order-service learns of the assignment over Kafka before the courier may pick the order up.
    await expect
      .poll(async () => (await bodyOf<Order>(request.get(`/api/order/v1/orders/${orderId}`))).courierId, {
        timeout: 30_000,
      })
      .toBe(courier.id);
    // The courier reports its location every couple of seconds, as couriers do: dispatch passes on at most one every 5 s
    // and drops the rest, which includes the one that put the courier here. The marker, which only a location that
    // reached the page draws, ends the loop: the status wording alone does not, since a reloaded order that names its
    // courier says the same without any location.
    const courierMarker = page.getByRole('region', { name: 'Order map' }).getByRole('img', { name: 'Courier' });
    await expect(async () => {
      await bodyOf(request.put(`${courierPath}/location`, { data: { lat: KITCHEN.lat + 0.001, lng: KITCHEN.lng } }));
      await expect(courierMarker).toBeVisible({ timeout: 2_000 });
    }).toPass({ timeout: 20_000 });
    await expect(current).toContainText('Courier on the way to the merchant');
    // The courier moves north on the map when its next location is 2 km north.
    const shownAt = (await courierMarker.boundingBox())?.y ?? 0;
    await expect(async () => {
      await bodyOf(request.put(`${courierPath}/location`, { data: { lat: KITCHEN.lat + 0.02, lng: KITCHEN.lng } }));
      await expect
        .poll(async () => (await courierMarker.boundingBox())?.y, { timeout: 2_000 })
        .toBeLessThan(shownAt - 10);
    }).toPass({ timeout: 20_000 });

    const courierStep = (step: string) =>
      bodyOf<Order>(request.post(`/api/order/v1/couriers/${String(courier.id)}/orders/${orderId}/${step}`));
    await courierStep('pick-up');
    await expect(current.getByText('Picked up', { exact: true })).toBeVisible();
    await courierStep('deliver');
    await expect(current.getByText('Delivered', { exact: true })).toBeVisible();
    await expect(current).toContainText('Courier');
    // Live tracking ends with the order.
    await expect(page.getByRole('status')).toHaveCount(0);
  } finally {
    await request.patch(`${courierPath}/status`, { data: { status: 'OFFLINE' } });
  }
});
