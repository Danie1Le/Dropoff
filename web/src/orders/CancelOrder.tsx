import { useMutation, useQueryClient } from '@tanstack/react-query';
import { useRef } from 'react';
import { orderApi } from '../api/clients';
import type { components } from '../api/generated/order';
import { dataOf, problemOf } from '../api/request';
import { useCustomers } from '../customers/customerStore';
import { errorBanner } from '../ui/banner';
import { secondaryButton } from '../ui/buttons';
import type { StatusMessage } from './liveTracking';
import { orderQuery } from './orderQuery';
import type { OrderStatus } from './orderStatus';

type Order = components['schemas']['OrderResponse'];

/** Order-service answers 409 with this code when the order has moved past Accepted (OrderStatusRules). */
const TOO_LATE = 'INVALID_STATUS_TRANSITION';

/**
 * Cancel order (M9-7): offered to the order's own customer while the order is Placed or Accepted, the only statuses a
 * customer may cancel from. A cancel that went through is handed to `onCancelled` as the STATUS message it stands for,
 * so the timeline shows it at once, by the customer, even if live tracking stops before that message arrives. A cancel
 * that lost the race with the merchant says so, and the order is loaded again to show where it really is.
 */
export function CancelOrder({
  order,
  status,
  onCancelled,
}: {
  order: Order;
  status: OrderStatus | undefined;
  onCancelled: (message: StatusMessage) => void;
}) {
  const queryClient = useQueryClient();
  const { current: customer } = useCustomers();
  // Set from the press until the answer, so a double press sends one request: isPending only updates on the next render.
  const sending = useRef(false);
  const orderId = order.id ?? 0;
  const { queryKey } = orderQuery(orderId);

  const cancel = useMutation({
    mutationFn: (customerId: number) =>
      dataOf(
        orderApi.POST('/customers/{customerId}/orders/{orderId}/cancel', { params: { path: { customerId, orderId } } }),
      ),
    onSuccess: (cancelled) => {
      // A cancelled order changes no more, so its updatedAt is when it was cancelled: the STATUS message's `at`.
      onCancelled({ type: 'STATUS', orderId, status: 'CANCELLED', actor: 'CUSTOMER', at: cancelled.updatedAt ?? '' });
      queryClient.setQueryData(queryKey, cancelled);
    },
    onError: (failure) => {
      if (problemOf(failure)?.code === TOO_LATE) void queryClient.invalidateQueries({ queryKey });
    },
  });

  const offered = customer?.id === order.customerId && (status === 'PLACED' || status === 'ACCEPTED');
  const failure = cancel.error
    ? problemOf(cancel.error)?.code === TOO_LATE
      ? 'The merchant has started preparing this order, so it can no longer be cancelled.'
      : 'The order could not be cancelled; check that the services are running, then cancel it again.'
    : null;

  return (
    <>
      {failure && (
        <p role="alert" className={`mt-6 ${errorBanner}`}>
          {failure}
        </p>
      )}
      {offered && customer && (
        <div className="mt-6 flex flex-col gap-3 sm:flex-row sm:items-center">
          <button
            type="button"
            aria-disabled={cancel.isPending}
            className={secondaryButton}
            onClick={() => {
              if (sending.current) return;
              sending.current = true;
              cancel.mutate(customer.id, {
                onSettled: () => {
                  sending.current = false;
                },
              });
            }}
          >
            Cancel order
          </button>
          {cancel.isPending && <p role="status">Cancelling order</p>}
        </div>
      )}
    </>
  );
}
