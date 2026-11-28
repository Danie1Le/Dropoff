import type { components } from '../api/generated/merchant';
import type { components as OrderComponents } from '../api/generated/order';
import type { Actor, LocationMessage, StatusMessage } from '../orders/liveTracking';
import type { OrderStatus } from '../orders/orderStatus';

type Merchant = components['schemas']['MerchantResponse'];
type MerchantPage = components['schemas']['PagedModelMerchantResponse'];
type MenuItem = components['schemas']['MenuItemResponse'];
type Customer = OrderComponents['schemas']['CustomerResponse'];
type Order = OrderComponents['schemas']['OrderResponse'];

/** A merchant as merchant-service returns it; pass only the fields a test cares about. */
export function merchant(overrides: Partial<Merchant> = {}): Merchant {
  return {
    id: 1,
    name: 'Pizza Palace',
    address: '100 Congress Ave, Austin',
    lat: 30.2672,
    lng: -97.7431,
    open: true,
    ...overrides,
  };
}

/** One page of a paged list, with the page metadata Spring's PagedModel adds. */
export function merchantPage(
  content: Merchant[],
  { number = 0, size = 12, totalElements = content.length }: { number?: number; size?: number; totalElements?: number } = {},
): MerchantPage {
  return { content, page: { number, size, totalElements, totalPages: Math.ceil(totalElements / size) } };
}

/** A customer as order-service returns it; pass only the fields a test cares about. */
export function customer(overrides: Partial<Customer> = {}): Customer {
  return { id: 5, name: 'Alex Jansen', address: '500 Congress Ave, Austin', lat: 30.2672, lng: -97.7431, ...overrides };
}

/** A menu item as merchant-service returns it; pass only the fields a test cares about. */
export function menuItem(overrides: Partial<MenuItem> = {}): MenuItem {
  return { id: 11, merchantId: 1, name: 'Margherita', priceCents: 1099, available: true, ...overrides };
}

/** An order as order-service returns it, just placed; pass only the fields a test cares about. */
export function order(overrides: Partial<Order> = {}): Order {
  return {
    id: 1042,
    customerId: 5,
    merchantId: 1,
    status: 'PLACED',
    totalCents: 2198,
    deliveryAddress: { address: '500 Congress Ave, Austin', lat: 30.2672, lng: -97.7431 },
    lines: [{ menuItemId: 11, quantity: 2, priceCents: 1099 }],
    createdAt: '2026-11-28T12:00:00Z',
    updatedAt: '2026-11-28T12:00:00Z',
    ...overrides,
  };
}

/** A STATUS message on the order's topic, as order-service pushes one: order 1042 moved to `status`. */
export function statusMessage(status: OrderStatus, actor: Actor, at: string): StatusMessage {
  return { type: 'STATUS', orderId: 1042, status, actor, at };
}

/** A LOCATION message on the order's topic: order 1042's courier is here; pass only the fields a test cares about. */
export function locationMessage(overrides: Partial<LocationMessage> = {}): LocationMessage {
  return {
    type: 'LOCATION',
    orderId: 1042,
    courierId: 7,
    lat: 30.2672,
    lng: -97.7431,
    at: '2026-11-28T12:10:00Z',
    ...overrides,
  };
}
