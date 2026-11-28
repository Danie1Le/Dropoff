import { useMutation, useQueryClient } from '@tanstack/react-query';
import { orderApi } from '../api/clients';
import type { components } from '../api/generated/order';
import { dataOf, problemOf } from '../api/request';
import { useCustomers } from '../customers/customerStore';
import { errorBanner } from '../ui/banner';
import { secondaryButton } from '../ui/buttons';
import { useOnePress } from '../ui/useOnePress';
import type { StatusMessage } from './liveTracking';
import { orderQuery } from './orderQuery';
import type { OrderStatus } from './orderStatus';

type Order = components['schemas']['OrderResponse'];

/** Whether the cancel lost the race: order-service answers 409 with this code once the order is past Accepted. */
function noLongerCancellable(failure: Error): boolean {
  return problemOf(failure)?.code === 'INVALID_STATUS_TRANSITION';
}

/** What the customer reads when a cancel fails. */
function failureSentence(failure: Error): string {
  return noLongerCancellable(failure)
    ? 'The merchant has started preparing this order, so it can no longer be cancelled.'
    : 'The order could not be cancelled; check that the services are running, then cancel it again.';
}

/**
 * Cancel order (M9-7): offered to the order's own customer while the order is Placed or Accepted, the only statuses a
 * customer may cancel from. A cancel that went through is handed to `onCancelled` as the STATUS message it stands for,
 * so the timeline shows it at once, by the customer, even if live tracking stops before that message arrives. A cancel
 * that lost the race with the merchant says so, and the order is loaded again to show where it really is. `status` is
 * the tracked status, which live messages keep newer than the loaded `order`'s.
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
      if (noLongerCancellable(failure)) void queryClient.invalidateQueries({ queryKey });
    },
  });
  const send = useOnePress(cancel);

  // The customer the cancel is sent for, when Cancel order is offered at all.
  const canceller =
    customer?.id === order.customerId && (status === 'PLACED' || status === 'ACCEPTED') ? customer : null;
  const failure = cancel.error && failureSentence(cancel.error);

  return (
    <>
      {failure && (
        <p role="alert" className={`mt-6 ${errorBanner}`}>
          {failure}
        </p>
      )}
      {canceller && (
        <div className="mt-6 flex flex-col gap-3 sm:flex-row sm:items-center">
          <button
            type="button"
            aria-disabled={cancel.isPending}
            className={secondaryButton}
            onClick={() => {
              send(canceller.id);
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
