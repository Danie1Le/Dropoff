import type { IMessage } from '@stomp/stompjs';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { Order } from '../api/clients';
import { DEMO_CUSTOMER, DemoBackend, type DemoStorage } from './backend';
import { AFTER } from './journey';
import { demoFetch, demoStomp } from './transport';

const T0 = Date.parse('2026-11-30T12:00:00Z');
const FIRST_ORDER_ID = 1001;

/** A backend on a clock the test moves, with storage kept in a variable. */
function setup(stored: string | null = null) {
  let now = T0;
  const saved = { text: stored };
  const storage: DemoStorage = {
    load: () => saved.text,
    save: (text) => {
      saved.text = text;
    },
  };
  const backend = new DemoBackend(() => now, storage, FIRST_ORDER_ID);
  const call = async (method: string, path: string, body?: unknown, headers: Record<string, string> = {}) => {
    const response = backend.handle(method, new URL(`https://demo.test${path}`), new Headers(headers), body);
    return { status: response.status, body: (await response.json()) as Record<string, unknown> };
  };
  const place = (lines = [{ menuItemId: 101, quantity: 2 }], key = 'key-1') =>
    call('POST', '/api/order/v1/orders', { customerId: DEMO_CUSTOMER.id, merchantId: 1, lines }, { 'Idempotency-Key': key });
  return {
    backend,
    saved,
    call,
    place,
    at: (ms: number) => {
      now = T0 + ms;
    },
  };
}

describe('the demo backend', () => {
  it('lists merchants a page at a time, as merchant-service does', async () => {
    const { call } = setup();
    const { status, body } = await call('GET', '/api/merchant/v1/merchants?page=0&size=4');
    expect(status).toBe(200);
    expect(body['content']).toHaveLength(4);
    expect(body['page']).toEqual({ number: 0, size: 4, totalElements: 10, totalPages: 3 });
  });

  it.each([
    ['page=-1', 'page', 'must be greater than or equal to 0'],
    ['page=abc', 'page', 'must be a valid Integer'],
    ['page=1.5', 'page', 'must be a valid Integer'],
    ['page=2147483648', 'page', 'must be a valid Integer'],
    ['size=0', 'size', 'must be greater than or equal to 1'],
    ['size=101', 'size', 'must be less than or equal to 100'],
  ])('rejects %s with VALIDATION_FAILED naming the field, on both paged lists', async (query, field, message) => {
    const { call } = setup();
    // An unknown customer too: the services check the paging before they look for the customer.
    for (const list of ['merchant/v1/merchants', 'order/v1/customers/1/orders', 'order/v1/customers/9/orders']) {
      const { status, body } = await call('GET', `/api/${list}?${query}`);
      expect([status, body['code'], body['errors']]).toEqual([400, 'VALIDATION_FAILED', [{ field, message }]]);
    }
  });

  it('takes the first 20 rows without paging, and the largest page size', async () => {
    const { call } = setup();
    expect((await call('GET', '/api/merchant/v1/merchants')).body['page']).toMatchObject({ number: 0, size: 20 });
    expect((await call('GET', '/api/merchant/v1/merchants?page=&size=100')).body['page']).toMatchObject({ number: 0, size: 100 });
  });

  it('answers an unknown merchant, order or customer with the services’ 404 codes', async () => {
    const { call } = setup();
    expect((await call('GET', '/api/merchant/v1/merchants/99')).body['code']).toBe('MERCHANT_NOT_FOUND');
    expect((await call('GET', '/api/order/v1/orders/5')).body['code']).toBe('ORDER_NOT_FOUND');
    const orders = await call('GET', '/api/order/v1/customers/9/orders');
    expect([orders.status, orders.body['code']]).toEqual([404, 'CUSTOMER_NOT_FOUND']);
  });

  it('rejects a customer without a name with VALIDATION_FAILED naming the field', async () => {
    const { call } = setup();
    const { status, body } = await call('POST', '/api/order/v1/customers', { name: ' ', address: 'x', lat: 30, lng: -97 });
    expect(status).toBe(400);
    expect(body['code']).toBe('VALIDATION_FAILED');
    expect(body['errors']).toEqual([expect.objectContaining({ field: 'name' })]);
  });

  it('creates a customer with the next id', async () => {
    const { call } = setup();
    const created = await call('POST', '/api/order/v1/customers', { name: 'Ana', address: '1 Main', lat: 30.2, lng: -97.7 });
    expect(created).toEqual({ status: 201, body: { id: 2, name: 'Ana', address: '1 Main', lat: 30.2, lng: -97.7 } });
  });

  it('places an order priced from the menu, which then moves on with time', async () => {
    const { place, call, at, backend } = setup();
    const placed = await place();
    expect(placed.status).toBe(201);
    const order = placed.body as Order;
    const price = backend.world.menus.get(1)?.[0]?.priceCents ?? 0;
    expect(order).toMatchObject({ id: 1001, status: 'PLACED', totalCents: 2 * price, createdAt: new Date(T0).toISOString() });
    expect(order.courierId).toBeUndefined();

    at(AFTER.COURIER_ASSIGNED);
    const ready = (await call('GET', '/api/order/v1/orders/1001')).body as Order;
    expect(ready.status).toBe('READY');
    expect(ready.courierId).toEqual(expect.any(Number));

    at(AFTER.DELIVERED);
    expect((await call('GET', '/api/order/v1/orders/1001')).body['status']).toBe('DELIVERED');
    const yours = await call('GET', '/api/order/v1/customers/1/orders?page=0&size=20');
    expect(yours.body['content']).toEqual([expect.objectContaining({ id: 1001, status: 'DELIVERED' })]);
  });

  it('needs an Idempotency-Key, and places nothing twice for the same one', async () => {
    const { call, place } = setup();
    const noKey = await call('POST', '/api/order/v1/orders', { customerId: 1, merchantId: 1, lines: [] });
    expect(noKey.body['code']).toBe('IDEMPOTENCY_KEY_REQUIRED');
    expect((await place()).body['id']).toBe(1001);
    expect((await place()).body['id']).toBe(1001);
    expect((await place(undefined, 'key-2')).body['id']).toBe(1002);
  });

  it('replays the same request with Idempotent-Replayed, and answers IDEMPOTENCY_KEY_REUSED when the lines differ', async () => {
    const { backend, place } = setup();
    await place([{ menuItemId: 102, quantity: 1 }, { menuItemId: 101, quantity: 2 }]);
    const request = (lines: { menuItemId: number; quantity: number }[]) =>
      backend.handle(
        'POST',
        new URL('https://demo.test/api/order/v1/orders'),
        new Headers({ 'Idempotency-Key': 'key-1' }),
        { customerId: DEMO_CUSTOMER.id, merchantId: 1, lines },
      );
    const replay = request([{ menuItemId: 101, quantity: 1 }, { menuItemId: 102, quantity: 1 }, { menuItemId: 101, quantity: 1 }]);
    expect([replay.status, replay.headers.get('Idempotent-Replayed')]).toEqual([201, 'true']);
    const reused = request([{ menuItemId: 101, quantity: 3 }, { menuItemId: 102, quantity: 1 }]);
    expect([reused.status, ((await reused.json()) as Record<string, unknown>)['code']]).toEqual([422, 'IDEMPOTENCY_KEY_REUSED']);
  });

  it('rejects items from another menu and unknown customers with 422 codes', async () => {
    const { call, place } = setup();
    expect((await place([{ menuItemId: 201, quantity: 1 }])).body['code']).toBe('MENU_ITEM_WRONG_MERCHANT');
    expect((await place([{ menuItemId: 999, quantity: 1 }], 'k3')).body['code']).toBe('MENU_ITEM_UNKNOWN');
    const unknown = await call(
      'POST',
      '/api/order/v1/orders',
      { customerId: 9, merchantId: 1, lines: [{ menuItemId: 101, quantity: 1 }] },
      { 'Idempotency-Key': 'k4' },
    );
    expect(unknown.body['code']).toBe('CUSTOMER_UNKNOWN');
  });

  it('cancels while Placed or Accepted, and answers INVALID_STATUS_TRANSITION after', async () => {
    const { call, place, at } = setup();
    await place();
    await place(undefined, 'key-2');
    at(AFTER.ACCEPTED);
    const cancelled = await call('POST', '/api/order/v1/customers/1/orders/1001/cancel');
    expect(cancelled.body['status']).toBe('CANCELLED');
    at(AFTER.PREPARING);
    const late = await call('POST', '/api/order/v1/customers/1/orders/1002/cancel');
    expect([late.status, late.body['code']]).toEqual([409, 'INVALID_STATUS_TRANSITION']);
    const notYours = await call('POST', '/api/order/v1/customers/2/orders/1002/cancel');
    expect(notYours.body['code']).toBe('ORDER_NOT_FOUND');
  });

  it('answers a repeated cancel with the order as it is, as order-service does', async () => {
    const { call, place, at } = setup();
    await place();
    const cancel = () => call('POST', '/api/order/v1/customers/1/orders/1001/cancel');
    const first = await cancel();
    at(AFTER.PREPARING);

    expect(await cancel()).toEqual(first);
    expect([first.status, first.body['status']]).toEqual([200, 'CANCELLED']);
  });

  it('numbers a new browser’s orders from a random start, and goes on from the orders already there', async () => {
    const { saved } = setup();
    const storage: DemoStorage = { load: () => saved.text, save: (text) => (saved.text = text) };
    const place = async (key: string) => {
      const order = { customerId: DEMO_CUSTOMER.id, merchantId: 1, lines: [{ menuItemId: 101, quantity: 1 }] };
      const url = new URL('https://demo.test/api/order/v1/orders');
      // A backend of its own each time, as on each visit.
      const answer = new DemoBackend(() => T0, storage).handle('POST', url, new Headers({ 'Idempotency-Key': key }), order);
      return ((await answer.json()) as Order).id;
    };

    vi.spyOn(Math, 'random').mockReturnValue(0.5);
    expect(await place('key-1')).toBe(550_000);
    vi.spyOn(Math, 'random').mockReturnValue(0.9);
    expect(await place('key-2')).toBe(550_001);
    saved.text = null;
    expect(await place('key-1')).toBe(910_000);
  });

  it('pushes each status change once, and the courier’s location while it drives', async () => {
    const { place, backend } = setup();
    await place();
    const statuses = backend.messagesBetween(1001, T0, T0 + AFTER.READY).map((m) => m.type === 'STATUS' && m.status);
    expect(statuses).toEqual(['ACCEPTED', 'PREPARING', 'READY']);
    const driving = backend.messagesBetween(1001, T0 + 12_000, T0 + 13_000);
    expect(driving).toEqual([expect.objectContaining({ type: 'LOCATION', orderId: 1001, at: new Date(T0 + 13_000).toISOString() })]);
    expect(backend.messagesBetween(1001, T0 + 40_000, T0 + 41_000)).toEqual([]);
  });

  it('keeps customers and orders across visits, and starts fresh from unreadable storage', async () => {
    const first = setup();
    await first.place();
    const again = setup(first.saved.text);
    expect((await again.call('GET', '/api/order/v1/orders/1001')).status).toBe(200);
    const broken = setup('{not json');
    expect((await broken.call('GET', '/api/order/v1/orders/1001')).status).toBe(404);
  });

  it('lets two tabs on one storage each add orders and customers without losing the other’s', async () => {
    const tabA = setup();
    const storage: DemoStorage = {
      load: () => tabA.saved.text,
      save: (text) => {
        tabA.saved.text = text;
      },
    };
    const tabB = new DemoBackend(() => T0, storage, FIRST_ORDER_ID);
    const callB = async (method: string, path: string, body?: unknown, headers: Record<string, string> = {}) => {
      const response = tabB.handle(method, new URL(`https://demo.test${path}`), new Headers(headers), body);
      return { status: response.status, body: (await response.json()) as Record<string, unknown> };
    };
    const ana = { name: 'Ana', address: '1 Main', lat: 30.2, lng: -97.7 };
    const order = { customerId: DEMO_CUSTOMER.id, merchantId: 1, lines: [{ menuItemId: 101, quantity: 1 }] };

    expect((await callB('POST', '/api/order/v1/orders', order, { 'Idempotency-Key': 'b-1' })).body['id']).toBe(1001);
    expect((await tabA.place(undefined, 'a-1')).body['id']).toBe(1002);
    expect((await callB('POST', '/api/order/v1/customers', ana)).body['id']).toBe(2);
    expect((await tabA.call('POST', '/api/order/v1/customers', ana)).body['id']).toBe(3);

    expect((await callB('GET', '/api/order/v1/orders/1002')).status).toBe(200);
    expect((await tabA.call('GET', '/api/order/v1/orders/1001')).status).toBe(200);
    expect((await callB('GET', '/api/order/v1/customers/3/orders')).status).toBe(200);
    expect(tabB.messagesBetween(1002, T0, T0 + AFTER.ACCEPTED)).not.toEqual([]);
  });
});

describe('the demo transport', () => {
  afterEach(() => {
    vi.useRealTimers();
  });

  it('answers fetch from the backend with the request’s URL, and a non-JSON body with MALFORMED_REQUEST', async () => {
    const fetch = demoFetch(new DemoBackend(() => T0), 0);
    const url = 'https://demo.test/api/merchant/v1/merchants/1';
    const response = await fetch(url);
    expect([response.status, response.url]).toEqual([200, url]);
    const malformed = await fetch('https://demo.test/api/order/v1/customers', { method: 'POST', body: '{' });
    expect(((await malformed.json()) as { code: string }).code).toBe('MALFORMED_REQUEST');
  });

  it('connects, then pushes the subscribed order’s messages every tick until deactivated', async () => {
    vi.useFakeTimers({ now: T0 });
    const backend = new DemoBackend(Date.now, undefined, FIRST_ORDER_ID);
    backend.handle(
      'POST',
      new URL('https://demo.test/api/order/v1/orders'),
      new Headers({ 'Idempotency-Key': 'k' }),
      { customerId: 1, merchantId: 1, lines: [{ menuItemId: 101, quantity: 1 }] },
    );
    const received: unknown[] = [];
    const onConnect = vi.fn();
    const client = demoStomp(backend)({ onConnect });
    client.activate();
    await vi.advanceTimersByTimeAsync(50);
    expect(onConnect).toHaveBeenCalledOnce();
    client.subscribe('/topic/orders/1001', (message: IMessage) => received.push(JSON.parse(message.body)));
    await vi.advanceTimersByTimeAsync(AFTER.ACCEPTED);
    // The subscription catches up on the last 2 s, so Placed comes too.
    expect(received).toEqual([
      expect.objectContaining({ type: 'STATUS', orderId: 1001, status: 'PLACED' }),
      expect.objectContaining({ type: 'STATUS', orderId: 1001, status: 'ACCEPTED' }),
    ]);
    await client.deactivate();
    await vi.advanceTimersByTimeAsync(AFTER.DELIVERED);
    expect(received).toHaveLength(2);
  });
});
