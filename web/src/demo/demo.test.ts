import type { IMessage } from '@stomp/stompjs';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { Order } from '../api/clients';
import { DEMO_CUSTOMER, DemoBackend, type DemoStorage } from './backend';
import { AFTER, courierAt, nearestFreeCourier, statusAt, type Journey } from './journey';
import { demoFetch, demoStomp } from './transport';
import { DOWNTOWN, distanceMeters, makeWorld } from './world';

const T0 = Date.parse('2026-11-30T12:00:00Z');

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
  const backend = new DemoBackend(() => now, storage);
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

describe('the demo world', () => {
  it('is the same for the same seed and different for another', () => {
    expect(makeWorld(42)).toEqual(makeWorld(42));
    expect(makeWorld(42).couriers).not.toEqual(makeWorld(7).couriers);
  });

  it('has the simulator’s 10 merchants within 4 km, 8 items each at $4.99 to $19.99, and 30 couriers within 8 km', () => {
    const world = makeWorld(42);
    expect(world.merchants.map((m) => m.name)).toContain('Congress Tacos');
    expect(world.merchants).toHaveLength(10);
    for (const merchant of world.merchants) {
      expect(distanceMeters(DOWNTOWN, { lat: merchant.lat ?? 0, lng: merchant.lng ?? 0 })).toBeLessThanOrEqual(4_000);
      const menu = world.menus.get(merchant.id ?? 0) ?? [];
      expect(menu).toHaveLength(8);
      for (const item of menu) {
        expect(item.priceCents).toBeGreaterThanOrEqual(499);
        expect(item.priceCents).toBeLessThanOrEqual(1999);
        expect((item.priceCents ?? 0) % 100).toBe(99);
      }
    }
    expect(world.couriers).toHaveLength(30);
    for (const courier of world.couriers) expect(distanceMeters(DOWNTOWN, courier.home)).toBeLessThanOrEqual(8_000);
  });
});

describe('a journey', () => {
  const journey: Journey = {
    placedAt: T0,
    courierId: 7,
    courierStart: { lat: 30.3, lng: -97.7 },
    merchant: { lat: 30.27, lng: -97.74 },
    drop: { lat: 30.25, lng: -97.72 },
  };

  it('goes through the real status flow and is delivered within 30 s', () => {
    expect(statusAt(journey, T0)).toBe('PLACED');
    expect(statusAt(journey, T0 + AFTER.ACCEPTED)).toBe('ACCEPTED');
    expect(statusAt(journey, T0 + AFTER.PREPARING)).toBe('PREPARING');
    expect(statusAt(journey, T0 + AFTER.READY)).toBe('READY');
    expect(statusAt(journey, T0 + AFTER.PICKED_UP)).toBe('PICKED_UP');
    expect(statusAt(journey, T0 + AFTER.DELIVERED)).toBe('DELIVERED');
    expect(AFTER.DELIVERED).toBeLessThanOrEqual(30_000);
  });

  it('shows the courier from assignment, at the merchant for pickup and gone once delivered', () => {
    expect(courierAt(journey, T0 + AFTER.READY)).toBeUndefined();
    expect(courierAt(journey, T0 + AFTER.COURIER_ASSIGNED)).toEqual(journey.courierStart);
    expect(courierAt(journey, T0 + AFTER.PICKED_UP)).toEqual(journey.merchant);
    const halfway = courierAt(journey, T0 + (AFTER.PICKED_UP + AFTER.DELIVERED) / 2);
    expect(halfway?.lat).toBeCloseTo((journey.merchant.lat + journey.drop.lat) / 2);
    expect(courierAt(journey, T0 + AFTER.DELIVERED)).toBeUndefined();
  });

  it('stops at Cancelled and never gets a courier once cancelled', () => {
    const cancelled = { ...journey, cancelledAt: T0 + 4_000 };
    expect(statusAt(cancelled, T0 + 3_500)).toBe('ACCEPTED');
    expect(statusAt(cancelled, T0 + 60_000)).toBe('CANCELLED');
    expect(courierAt(cancelled, T0 + AFTER.PICKED_UP)).toBeUndefined();
  });

  it('is offered to the nearest courier not busy with another order', () => {
    const couriers = [
      { id: 1, home: { lat: 30.27, lng: -97.74 } },
      { id: 2, home: { lat: 30.28, lng: -97.74 } },
    ];
    const merchant = { lat: 30.27, lng: -97.74 };
    expect(nearestFreeCourier(couriers, merchant, T0, []).id).toBe(1);
    const busy = { ...journey, courierId: 1 };
    expect(nearestFreeCourier(couriers, merchant, T0 + 1_000, [busy]).id).toBe(2);
    expect(nearestFreeCourier(couriers, merchant, T0 + AFTER.DELIVERED, [busy]).id).toBe(1);
  });
});

describe('the demo backend', () => {
  it('lists merchants a page at a time, as merchant-service does', async () => {
    const { call } = setup();
    const { status, body } = await call('GET', '/api/merchant/v1/merchants?page=0&size=4');
    expect(status).toBe(200);
    expect(body['content']).toHaveLength(4);
    expect(body['page']).toEqual({ number: 0, size: 4, totalElements: 10, totalPages: 3 });
  });

  it('answers an unknown merchant or order with the services’ 404 codes', async () => {
    const { call } = setup();
    expect((await call('GET', '/api/merchant/v1/merchants/99')).body['code']).toBe('MERCHANT_NOT_FOUND');
    expect((await call('GET', '/api/order/v1/orders/5')).body['code']).toBe('ORDER_NOT_FOUND');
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
    const backend = new DemoBackend(Date.now);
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
