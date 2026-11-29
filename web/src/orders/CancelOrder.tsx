import { useMutation, useQueryClient } from '@tanstack/react-query';
import { orderApi, type Order } from '../api/clients';
import { dataOf, problemOf } from '../api/request';
import { errorBanner } from '../ui/banner';
import { PendingButton } from '../ui/PendingButton';
import { useOnePress } from '../ui/useOnePress';
import { orderQuery } from './orderQuery';
import type { OrderStatus } from './orderStatus';

/** Whether the cancel lost the race: order-service answers 409 with this code once the order is past Accepted. */
function noLongerCancellable(failure: Error): boolean {
  return problemOf(failure)?.code === 'INVALID_STATUS_TRANSITION';
}

const NO_LONGER_CANCELLABLE = 'The merchant has started preparing this order, so it can no longer be cancelled.';

/**
 * Cancel order (M9-7): offered to the order's own customer (`yours`: the current customer's order) while the
 * order is Placed or Accepted, the only statuses a customer may cancel from. The cancelled order the service answers
 * replaces the loaded one; who cancelled it is not assumed, since order-service answers 200 with the unchanged order
 * when someone else cancelled it first, so the timeline learns it from the STATUS message only; `onCancelled` tells
 * the page to keep following the order for that message, which may arrive after the answer. A cancel that lost the
 * race with the merchant says so, and the order is loaded again to show where it really is. `status` is the tracked
 * status, which live messages keep newer than the loaded `order`'s.
 *
 * The button disappears with either outcome, so `onOutcome` is called then, for the page to move focus somewhere
 * that stays. A cancel that went through is announced by the page's status line alone, so it is announced once; a
 * lost race is told in a polite live region that stays mounted.
 */
export function CancelOrder({
  order,
  yours,
  status,
  onCancelled,
  onOutcome,
}: {
  order: Order;
  yours: boolean;
  status: OrderStatus | undefined;
  onCancelled: () => void;
  onOutcome: () => void;
}) {
  const queryClient = useQueryClient();
  const orderId = order.id ?? 0;
  const { queryKey } = orderQuery(orderId);

  const cancel = useMutation({
    mutationFn: (customerId: number) =>
      dataOf(
        orderApi.POST('/customers/{customerId}/orders/{orderId}/cancel', { params: { path: { customerId, orderId } } }),
      ),
    onSuccess: (cancelled) => {
      queryClient.setQueryData(queryKey, cancelled);
      onCancelled();
      onOutcome();
    },
    onError: (failure) => {
      if (!noLongerCancellable(failure)) return;
      void queryClient.invalidateQueries({ queryKey });
      onOutcome();
    },
  });
  const send = useOnePress(cancel);

  // The customer the cancel is sent for, when Cancel order is offered at all.
  const cancellerId = yours && (status === 'PLACED' || status === 'ACCEPTED') ? order.customerId : undefined;
  const lostRace = cancel.error !== null && noLongerCancellable(cancel.error);
  // "Cancel it again" only while the button is there to press.
  const tryAgain = cancel.error !== null && !lostRace && cancellerId !== undefined;

  return (
    <>
      {/* Always mounted, so the text put in it is announced. The 409's stays: it explains why the button went. */}
      <p aria-live="polite" className={lostRace ? `mt-6 ${errorBanner}` : 'sr-only'}>
        {lostRace && NO_LONGER_CANCELLABLE}
      </p>
      {tryAgain && (
        <p role="alert" className={`mt-6 ${errorBanner}`}>
          The order could not be cancelled; check that the services are running, then cancel it again.
        </p>
      )}
      {cancellerId !== undefined && (
        <PendingButton
          variant="alert"
          pending={cancel.isPending}
          pendingText="Cancelling order"
          announce={false}
          className="mt-6"
          onClick={() => {
            send(cancellerId);
          }}
        >
          Cancel order
        </PendingButton>
      )}
    </>
  );
}
