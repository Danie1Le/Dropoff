import type { components as OrderComponents } from '../api/generated/order';
import type { Customer, MenuItem, Merchant, Order } from '../api/clients';
import type { LiveMessage } from '../orders/liveTracking';
import {
  cancellable,
  courierAt,
  courierIdAt,
  nearestFreeCourier,
  statusAt,
  statusEvents,
  updatedAt,
  type Journey,
} from './journey';
import { makeWorld, type World } from './world';

type PlaceOrder = OrderComponents['schemas']['PlaceOrder'];
type CreateCustomer = OrderComponents['schemas']['CreateCustomer'];

/** An order the demo keeps: what was ordered, and the journey its status and courier follow. */
interface StoredOrder {
  id: number;
  customerId: number;
  merchantId: number;
  lines: { menuItemId: number; quantity: number; priceCents: number }[];
  deliveryAddress: { address: string; lat: number; lng: number };
  journey: Journey;
}

/** What the demo remembers between visits. */
interface Saved {
  version: 1;
  customers: Required<Customer>[];
  orders: StoredOrder[];
  /** Idempotency-Key to the order it placed, so a retried Place order places nothing twice (as order-service). */
  keys: Record<string, number>;
}

/** Where the demo backend keeps its state: local storage in the browser, nothing in tests. */
export interface DemoStorage {
  load(): string | null;
  save(text: string): void;
}

/** The demo's own customer, there from the first visit so a visitor can order at once. */
export const DEMO_CUSTOMER: Required<Customer> = {
  id: 1,
  name: 'Demo customer',
  address: '1100 E 6th St, Austin, TX',
  lat: 30.2646,
  lng: -97.7297,
};

const MAX_LINES = 100;
const MAX_QUANTITY = 999;
/** The seed the demo world is made from, the simulator's default (its random numbers differ, so its places do too). */
const SEED = 42;

/** A JSON answer as the services send one. */
function json(body: unknown, status = 200, headers: Record<string, string> = {}): Response {
  return new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json', ...headers } });
}

/**
 * A place-order request in canonical form, as order-service hashes it for its idempotency check: customer, merchant,
 * then the quantity per menu item, repeated items merged and sorted by menu item id.
 */
function canonical(request: {
  customerId: number | undefined;
  merchantId: number | undefined;
  lines: readonly { menuItemId: number; quantity: number }[];
}): string {
  const quantities = new Map<number, number>();
  for (const line of request.lines) {
    quantities.set(line.menuItemId, (quantities.get(line.menuItemId) ?? 0) + line.quantity);
  }
  const sorted = [...quantities].sort(([a], [b]) => a - b);
  return JSON.stringify([request.customerId, request.merchantId, sorted]);
}

/** Problem Details as the services send them (RFC 9457 with a stable `code`). */
export function problem(status: number, code: string, detail: string, errors?: { field: string; message: string }[]): Response {
  const body = { type: 'about:blank', title: TITLES[status] ?? 'Error', status, detail, code, ...(errors && { errors }) };
  return new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/problem+json' } });
}

const TITLES: Record<number, string> = {
  400: 'Bad Request',
  404: 'Not Found',
  409: 'Conflict',
  422: 'Unprocessable Content',
};

/** The saved state in `text`, or undefined when there is none or it is unreadable or from another version. */
function parse(text: string | null): Saved | undefined {
  try {
    const saved = text ? (JSON.parse(text) as Partial<Saved>) : undefined;
    if (saved?.version !== 1 || !Array.isArray(saved.customers) || !Array.isArray(saved.orders)) return undefined;
    return { version: 1, customers: saved.customers, orders: saved.orders, keys: saved.keys ?? {} };
  } catch {
    return undefined;
  }
}

/** The largest Java int, which the services read `page` and `size` into. */
const MAX_INT = 2 ** 31 - 1;

/** The page of `all` the URL asks for, or the services' 400 when its `page` or `size` is out of range (PageParams). */
function paged(all: unknown[], url: URL): Response {
  const errors: { field: string; message: string }[] = [];
  const read = (field: 'page' | 'size', fallback: number, min: number, max: number) => {
    const text = url.searchParams.get(field);
    if (!text) return fallback;
    const value = Number(text);
    if (!/^-?\d+$/.test(text) || Math.abs(value) > MAX_INT) errors.push({ field, message: 'must be a valid Integer' });
    else if (value < min) errors.push({ field, message: `must be greater than or equal to ${String(min)}` });
    else if (value > max) errors.push({ field, message: `must be less than or equal to ${String(max)}` });
    return value;
  };
  const number = read('page', 0, 0, MAX_INT);
  const size = read('size', 20, 1, 100);
  if (errors.length > 0) return problem(400, 'VALIDATION_FAILED', 'The request has invalid fields.', errors);
  const page: OrderComponents['schemas']['PageMetadata'] = {
    number,
    size,
    totalElements: all.length,
    totalPages: Math.ceil(all.length / size),
  };
  return json({ content: all.slice(number * size, number * size + size), page });
}

/**
 * Where a browser's order numbers start: a random six-digit number, so a link to an order placed in another browser
 * finds nothing here instead of this visitor's own order with the same number.
 */
function randomOrderId(): number {
  return 100_000 + Math.floor(Math.random() * 900_000);
}

/**
 * The three services' REST API as the web app uses it, answered in the browser: merchant-service's merchants and
 * menus, order-service's customers and orders, and dispatch's courier assignment (inside each order's journey). The
 * answers have the same shapes and Problem Details codes as the real services. `now` is the clock, so tests can move
 * time; `storage` keeps customers and orders across visits; `firstOrderId` numbers the first order when it holds none.
 */
export class DemoBackend {
  readonly world: World;
  private saved: Saved;
  /** The stored text `saved` was last read from or written to, to tell when another tab has saved since. */
  private seen: string | null = null;

  constructor(
    private readonly now: () => number = Date.now,
    private readonly storage?: DemoStorage,
    private readonly firstOrderId = randomOrderId(),
  ) {
    this.world = makeWorld(SEED);
    this.saved = this.restore();
  }

  /** Answers one request to `/api/<service>/v1/...`, or 404 for any other path. */
  handle(method: string, url: URL, headers: Headers, body: unknown): Response {
    this.refresh();
    const path = /\/api\/(merchant|order)\/v1(\/.*)$/.exec(url.pathname);
    const [service, rest] = [path?.[1], path?.[2] ?? ''];
    const parts = rest.split('/').filter(Boolean);
    const id = (index: number) => Number(parts[index]);
    const route = `${method} ${service ?? ''} ${parts.map((part) => (/^\d+$/.test(part) ? '{id}' : part)).join('/')}`;
    switch (route) {
      case 'GET merchant merchants':
        return paged(this.world.merchants, url);
      case 'GET merchant merchants/{id}':
        return this.merchant(id(1)) ?? problem(404, 'MERCHANT_NOT_FOUND', `Merchant ${String(id(1))} does not exist.`);
      case 'GET merchant merchants/{id}/menu':
        return this.merchant(id(1))
          ? json(this.world.menus.get(id(1)) ?? [])
          : problem(404, 'MERCHANT_NOT_FOUND', `Merchant ${String(id(1))} does not exist.`);
      case 'POST order customers':
        return this.createCustomer(body);
      case 'GET order customers/{id}/orders': {
        const page = paged(
          this.saved.orders
            .filter((order) => order.customerId === id(1))
            .sort((a, b) => b.journey.placedAt - a.journey.placedAt || b.id - a.id)
            .map((order) => this.view(order)),
          url,
        );
        // Bad paging is answered first: the services check it before they look for the customer.
        return page.ok && !this.saved.customers.some((customer) => customer.id === id(1))
          ? problem(404, 'CUSTOMER_NOT_FOUND', `Customer ${String(id(1))} does not exist.`)
          : page;
      }
      case 'POST order orders':
        return this.placeOrder(headers.get('Idempotency-Key'), body);
      case 'GET order orders/{id}': {
        const order = this.order(id(1));
        return order ? json(this.view(order)) : problem(404, 'ORDER_NOT_FOUND', `Order ${String(id(1))} does not exist.`);
      }
      case 'POST order customers/{id}/orders/{id}/cancel':
        return this.cancel(id(1), id(3));
      default:
        return problem(404, 'NOT_FOUND', `No endpoint ${method} ${url.pathname}.`);
    }
  }

  /**
   * The messages order-service would have pushed on `/topic/orders/{orderId}` after `from` and up to `to` (ms since the
   * epoch): each STATUS change in that window, then the courier's LOCATION at `to` while one is driving.
   */
  messagesBetween(orderId: number, from: number, to: number): LiveMessage[] {
    this.refresh();
    const order = this.order(orderId);
    if (!order) return [];
    const { journey } = order;
    const messages: LiveMessage[] = statusEvents(journey)
      .filter((event) => event.at > from && event.at <= to)
      .map((event) => ({
        type: 'STATUS',
        orderId,
        status: event.status,
        actor: event.actor,
        at: new Date(event.at).toISOString(),
      }));
    const courier = courierAt(journey, to);
    if (courier) {
      messages.push({
        type: 'LOCATION',
        orderId,
        courierId: journey.courierId,
        lat: courier.lat,
        lng: courier.lng,
        at: new Date(to).toISOString(),
      });
    }
    return messages;
  }

  private merchant(id: number): Response | undefined {
    const found = this.world.merchants.find((merchant: Merchant) => merchant.id === id);
    return found ? json(found) : undefined;
  }

  private order(id: number): StoredOrder | undefined {
    return this.saved.orders.find((order) => order.id === id);
  }

  /** The order as order-service returns it at this moment. */
  private view(order: StoredOrder): Order {
    const now = this.now();
    const { journey } = order;
    const courierId = courierIdAt(journey, now);
    return {
      id: order.id,
      customerId: order.customerId,
      merchantId: order.merchantId,
      ...(courierId !== undefined && { courierId }),
      status: statusAt(journey, now),
      totalCents: order.lines.reduce((sum, line) => sum + line.priceCents * line.quantity, 0),
      deliveryAddress: order.deliveryAddress,
      lines: order.lines,
      createdAt: new Date(journey.placedAt).toISOString(),
      updatedAt: new Date(updatedAt(journey, now)).toISOString(),
    };
  }

  private createCustomer(body: unknown): Response {
    const request = (body ?? {}) as Partial<Record<keyof CreateCustomer, unknown>>;
    const errors: { field: string; message: string }[] = [];
    const text = (field: 'name' | 'address', max: number) => {
      const value = request[field];
      if (typeof value !== 'string' || value.trim() === '' || value.length > max) {
        errors.push({ field, message: `must be 1 to ${String(max)} characters` });
      }
    };
    text('name', 200);
    text('address', 500);
    const coordinate = (field: 'lat' | 'lng', limit: number) => {
      const value = request[field];
      if (typeof value !== 'number' || !Number.isFinite(value) || Math.abs(value) > limit) {
        errors.push({ field, message: `must be between -${String(limit)} and ${String(limit)}` });
      }
    };
    coordinate('lat', 90);
    coordinate('lng', 180);
    if (errors.length > 0) return problem(400, 'VALIDATION_FAILED', 'The request has invalid fields.', errors);
    const customer: Required<Customer> = {
      id: Math.max(0, ...this.saved.customers.map((c) => c.id)) + 1,
      name: request.name as string,
      address: request.address as string,
      lat: request.lat as number,
      lng: request.lng as number,
    };
    this.saved.customers.push(customer);
    this.persist();
    return json(customer, 201);
  }

  private placeOrder(key: string | null, body: unknown): Response {
    if (!key) return problem(400, 'IDEMPOTENCY_KEY_REQUIRED', 'Send an Idempotency-Key header.');
    const request = (body ?? {}) as Partial<PlaceOrder>;
    const lines = Array.isArray(request.lines) ? request.lines : [];
    const replayed = this.saved.keys[key];
    if (replayed !== undefined) {
      const order = this.order(replayed);
      if (order && canonical(order) === canonical({ customerId: request.customerId, merchantId: request.merchantId, lines })) {
        return json(this.view(order), 201, { 'Idempotent-Replayed': 'true' });
      }
      return problem(422, 'IDEMPOTENCY_KEY_REUSED', 'That Idempotency-Key was used for another order.');
    }
    const invalid = lines.some(
      (line) => !Number.isInteger(line.quantity) || line.quantity < 1 || line.quantity > MAX_QUANTITY,
    );
    if (lines.length === 0 || lines.length > MAX_LINES || invalid) {
      return problem(400, 'VALIDATION_FAILED', 'The request has invalid fields.', [
        { field: 'lines', message: 'must hold 1 to 100 lines of 1 to 999 each' },
      ]);
    }
    const customer = this.saved.customers.find((c) => c.id === request.customerId);
    if (!customer) return problem(422, 'CUSTOMER_UNKNOWN', `Customer ${String(request.customerId)} does not exist.`);
    const merchant = this.world.merchants.find((m) => m.id === request.merchantId);
    if (!merchant) return problem(422, 'MERCHANT_UNKNOWN', `Merchant ${String(request.merchantId)} does not exist.`);
    const allItems = [...this.world.menus.values()].flat();
    const priced: StoredOrder['lines'] = [];
    for (const line of lines) {
      const item: MenuItem | undefined = allItems.find((candidate) => candidate.id === line.menuItemId);
      if (!item) return problem(422, 'MENU_ITEM_UNKNOWN', `Menu item ${String(line.menuItemId)} does not exist.`);
      if (item.merchantId !== merchant.id) {
        return problem(422, 'MENU_ITEM_WRONG_MERCHANT', `Menu item ${String(line.menuItemId)} is not on this menu.`);
      }
      priced.push({ menuItemId: line.menuItemId, quantity: line.quantity, priceCents: item.priceCents ?? 0 });
    }

    const placedAt = this.now();
    const at = { lat: merchant.lat ?? 0, lng: merchant.lng ?? 0 };
    const courier = nearestFreeCourier(
      this.world.couriers,
      at,
      placedAt,
      this.saved.orders.map((order) => order.journey),
    );
    const order: StoredOrder = {
      id: this.saved.orders.length > 0 ? Math.max(...this.saved.orders.map((o) => o.id)) + 1 : this.firstOrderId,
      customerId: customer.id,
      merchantId: merchant.id ?? 0,
      lines: priced,
      deliveryAddress: { address: customer.address, lat: customer.lat, lng: customer.lng },
      journey: { placedAt, courierId: courier.id, courierStart: courier.home, merchant: at, drop: { lat: customer.lat, lng: customer.lng } },
    };
    this.saved.orders.push(order);
    this.saved.keys[key] = order.id;
    this.persist();
    return json(this.view(order), 201);
  }

  private cancel(customerId: number, orderId: number): Response {
    const order = this.order(orderId);
    if (!order || order.customerId !== customerId) {
      return problem(404, 'ORDER_NOT_FOUND', `Order ${String(orderId)} does not exist.`);
    }
    const now = this.now();
    if (statusAt(order.journey, now) === 'CANCELLED') return json(this.view(order));
    if (!cancellable(order.journey, now)) {
      return problem(409, 'INVALID_STATUS_TRANSITION', `Order ${String(orderId)} can no longer be cancelled.`);
    }
    order.journey = { ...order.journey, cancelledAt: now };
    this.persist();
    return json(this.view(order));
  }

  private restore(): Saved {
    const fresh: Saved = { version: 1, customers: [DEMO_CUSTOMER], orders: [], keys: {} };
    try {
      const text = this.storage?.load() ?? null;
      this.seen = text;
      return parse(text) ?? fresh;
    } catch {
      return fresh;
    }
  }

  /**
   * Picks up what another tab saved since this one last read or wrote, so every request and every new id works from
   * the latest state. Storage this tab cannot read, or could not write to, leaves its own copy in place.
   */
  private refresh() {
    try {
      const text = this.storage?.load() ?? null;
      if (text === null || text === this.seen) return;
      const saved = parse(text);
      if (!saved) return;
      this.saved = saved;
      this.seen = text;
    } catch {
      // Storage blocked: keep this tab's copy.
    }
  }

  private persist() {
    try {
      const text = JSON.stringify(this.saved);
      this.storage?.save(text);
      this.seen = text;
    } catch {
      // Storage blocked or full: the demo keeps working for this visit.
    }
  }
}
