import type { components } from '../api/generated/order';

/** An order status as order-service names it. */
export type OrderStatus = NonNullable<components['schemas']['OrderResponse']['status']>;

/** Who can change an order's status, as order-service names them. */
export const ACTORS = ['CUSTOMER', 'MERCHANT', 'COURIER', 'SYSTEM'] as const;

/** Who changed an order's status. */
export type Actor = (typeof ACTORS)[number];

/** How the app words each order status for the customer (docs/web/DESIGN.md, Copy voice). */
const STATUS_TEXT: Record<OrderStatus, string> = {
  PLACED: 'Waiting for the merchant',
  ACCEPTED: 'Merchant accepted',
  PREPARING: 'Being prepared',
  READY: 'Ready, finding a courier',
  PICKED_UP: 'On its way to you',
  DELIVERED: 'Delivered',
  CANCELLED: 'Cancelled',
};

/**
 * An order status in words: one place for the wording, whatever shows it (order lists, the order page). A Ready order
 * is still "finding a courier" until a courier has accepted the delivery (`courierId` set), then the courier is on the
 * way to the merchant; the order stays Ready until pick-up.
 */
export function statusText(status: OrderStatus, courierAssigned = false): string {
  return status === 'READY' && courierAssigned ? 'Courier on the way to the merchant' : STATUS_TEXT[status];
}

/** Each status as a step of the order page's timeline. */
export const STEP_NAME: Record<OrderStatus, string> = {
  PLACED: 'Placed',
  ACCEPTED: 'Accepted',
  PREPARING: 'Preparing',
  READY: 'Ready',
  PICKED_UP: 'Picked up',
  DELIVERED: 'Delivered',
  CANCELLED: 'Cancelled',
};

/** Who changed a status, as the timeline names them. */
export const ACTOR_NAME: Record<Actor, string> = {
  CUSTOMER: 'Customer',
  MERCHANT: 'Merchant',
  COURIER: 'Courier',
  SYSTEM: 'System',
};

/** The order page's note under a Ready step while no courier has accepted the delivery yet. */
export const FINDING_A_COURIER = 'Finding a courier';

/**
 * A cancellation by the system in words: the system cancels only an order the merchant did not accept in time. A
 * `label` for the status pill and a `note` under the timeline step.
 */
export const SYSTEM_CANCELLATION = {
  label: 'Cancelled: the merchant did not accept in time',
  note: 'The merchant did not accept in time.',
} as const;
