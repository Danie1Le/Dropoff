import type { components } from '../api/generated/order';

/** An order status as order-service names it. */
export type OrderStatus = NonNullable<components['schemas']['OrderResponse']['status']>;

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
 * How the app words an order status for the customer (DESIGN.md, Copy voice), where only the status is known, as in a
 * list of orders. Live tracking words some statuses more precisely (see `describeStatus`).
 */
export function statusText(status: OrderStatus): string {
  return STATUS_TEXT[status];
}
