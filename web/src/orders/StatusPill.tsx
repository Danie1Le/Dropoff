import type { components } from '../api/generated/order';
import { pill } from '../ui/pill';

/** An order status as order-service names it. */
export type OrderStatus = NonNullable<components['schemas']['OrderResponse']['status']>;

/** How the app words each order status for the customer (DESIGN.md, Copy voice). */
const STATUS_TEXT: Record<OrderStatus, string> = {
  PLACED: 'Waiting for the merchant',
  ACCEPTED: 'Merchant accepted',
  PREPARING: 'Being prepared',
  READY: 'Ready, finding a courier',
  PICKED_UP: 'On its way to you',
  DELIVERED: 'Delivered',
  CANCELLED: 'Cancelled',
};

/** An order's status in words, as a pill (DESIGN.md, Status pill): the same on the order page and in order lists. */
export function StatusPill({ status }: { status: OrderStatus }) {
  return (
    <span className={`${pill} text-accent`}>
      {STATUS_TEXT[status]}
    </span>
  );
}
