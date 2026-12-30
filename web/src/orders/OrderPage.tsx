import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useEffect, useReducer, useRef, useState } from 'react';
import { Link, useParams } from 'react-router';
import type { Order } from '../api/clients';
import { problemOf } from '../api/request';
import { useCustomers } from '../customers/customerStore';
import { DEMO } from '../demo/mode';
import { useMenu, type Menu } from '../merchants/useMenu';
import { NotFoundPage } from '../NotFoundPage';
import { routeId } from '../routeId';
import { LoadFailed } from '../ui/LoadFailed';
import { textLink } from '../ui/link';
import { LoadingRows } from '../ui/LoadingRows';
import { formatCents } from '../ui/money';
import { pill } from '../ui/pill';
import { CancelOrder } from './CancelOrder';
import { describeStatus, isFinal, NOTHING_YET, routeStrip, track, type Tracking } from './liveTracking';
import { OrderAgain } from './OrderAgain';
import { OrderMap } from './OrderMap';
import { orderQuery } from './orderQuery';
import { OrderTimeline } from './OrderTimeline';
import { useOrderTopic, type Connection } from './orderTopic';
import { RouteStrip } from './RouteStrip';

/** How long live tracking keeps following a cancelled order for its STATUS message after the cancel's answer (ms). */
const CANCEL_MESSAGE_GRACE_MS = 15_000;

/**
 * An order's page, at an address that can be reloaded or shared: the order tracked live (M9-5), with its status
 * timeline, lines, the server's total and the delivery address.
 */
export function OrderPage() {
  const orderId = routeId(useParams().id);
  if (orderId === null) return <OrderNotFound />;
  // Keyed by the id, so moving to another order starts its tracking afresh instead of folding in the last one's.
  return <OrderTracking key={orderId} orderId={orderId} />;
}

/** No order at this address. In the demo that is often a link shared from another browser, so it says why. */
function OrderNotFound() {
  return (
    <NotFoundPage
      heading="Order not found"
      reason={DEMO ? 'Demo orders live only in the browser that placed them.' : undefined}
    />
  );
}

/**
 * Live tracking of one order (spec #163): it subscribes to the order's topic first and loads the order over REST once
 * subscribed (or once the first connection attempt failed, so the page still works without live updates), so no
 * status change can fall between the two. The live tracking fold combines the order with every message, and the
 * order is loaded again whenever it subscribes after the connection closed, since messages sent meanwhile are lost.
 */
function OrderTracking({ orderId }: { orderId: number }) {
  const queryClient = useQueryClient();
  const [tracking, receive] = useReducer(track, NOTHING_YET);
  const [connection, setConnection] = useState<Connection>('connecting');
  const order = useQuery({ ...orderQuery(orderId), enabled: connection !== 'connecting' });
  // Each load is folded in once, in the order it arrived among the messages (React's "adjust state while rendering").
  const [folded, setFolded] = useState<Order>();
  if (order.data && order.data !== folded) {
    setFolded(order.data);
    receive({ type: 'ORDER', order: order.data });
  }
  // Branch on the data, not the status: a failed background refetch sets the status to error but keeps the order
  // loaded, and the page keeps showing it.
  const notFound = !order.data && order.isError && problemOf(order.error)?.code === 'ORDER_NOT_FOUND';
  // The customer's own cancel is answered before, or after, the STATUS message that names who cancelled and when, so
  // live tracking waits a while for that message after the answer (#191). Only a STATUS message gives the Cancelled
  // step its time, so a step with no time means the message has not arrived.
  const [cancelAnswered, setCancelAnswered] = useState(false);
  useEffect(() => {
    if (!cancelAnswered) return;
    const grace = setTimeout(() => {
      setCancelAnswered(false);
    }, CANCEL_MESSAGE_GRACE_MS);
    return () => {
      clearTimeout(grace);
    };
  }, [cancelAnswered]);
  const awaitingCancelMessage = cancelAnswered && tracking.steps.at(-1)?.at === undefined;
  const following = !notFound && (!isFinal(tracking) || awaitingCancelMessage);
  useOrderTopic(orderId, following, {
    // A courier location carries when it arrived: the map fades a courier that has gone quiet.
    onMessage: (message) => {
      receive(message.type === 'LOCATION' ? { ...message, receivedAt: Date.now() } : message);
    },
    onConnection: setConnection,
    onSubscribedAfterGap: () =>
      queryClient.invalidateQueries({ queryKey: orderQuery(orderId).queryKey }, { throwOnError: true }),
  });
  // The lines carry menu item ids only: their names, and the merchant's, come from the merchant's menu.
  const menu = useMenu(order.data?.merchantId ?? null);

  if (notFound) return <OrderNotFound />;
  const heading = `Order ${String(orderId)}`;
  // At regular width the status and details take the left 5/12 and the map the right 7/12, sticky; below 880 px of
  // the page's own width (so also at 200% text) they stack, the map after the status (docs/web/DESIGN.md, Order
  // tracking). The second row takes the leftover height, so the map's height never opens a gap in the left column.
  return (
    <>
      <title>{`${heading} · Dropoff`}</title>
      <div className="@container">
        <div className="grid gap-x-8 @two-columns:grid-cols-12 @two-columns:grid-rows-[auto_1fr] @two-columns:items-start">
          <div className="min-w-0 @two-columns:col-span-5">
            <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2">
              <h1 className="text-title-2 tabular-nums">{heading}</h1>
              {following && <ConnectionIndicator connection={connection} />}
            </div>
            {isLoaded(tracking) ? (
              <OrderStatusLine tracking={tracking} menu={menu.data} />
            ) : order.isError ? (
              <LoadFailed
                message="The order could not be loaded; check that the services are running, then reload it."
                query={order}
                noun="order"
              />
            ) : (
              <LoadingRows label="Loading order" announce={false} />
            )}
          </div>
          {isLoaded(tracking) && (
            <>
              <div className="mt-6 @two-columns:sticky @two-columns:top-22 @two-columns:col-span-7 @two-columns:row-span-2 @two-columns:mt-0">
                <OrderMap tracking={tracking} merchant={menu.data?.merchant} />
              </div>
              <div className="min-w-0 @two-columns:col-span-5">
                <OrderDetails
                  tracking={tracking}
                  menu={menu.data}
                  onCancelled={() => {
                    setCancelAnswered(true);
                  }}
                />
              </div>
            </>
          )}
        </div>
      </div>
    </>
  );
}

/** Tracking once the order has loaded over REST: what the order's details are drawn from. */
type LoadedTracking = Tracking & { order: Order };

function isLoaded(tracking: Tracking): tracking is LoadedTracking {
  return tracking.order !== undefined;
}

const CONNECTION_TEXT: Record<Connection, string> = {
  connecting: 'Connecting',
  live: 'Live',
  reconnecting: 'Reconnecting',
};

/** Whether live tracking is connected right now (docs/web/DESIGN.md, Connection indicator). */
function ConnectionIndicator({ connection }: { connection: Connection }) {
  return (
    <p role="status" className={`${pill} items-center gap-2`}>
      <span
        aria-hidden="true"
        className={`size-2 rounded-full ${connection === 'live' ? 'bg-signal' : 'bg-ink-2'}`}
      />
      {CONNECTION_TEXT[connection]}
    </p>
  );
}

/**
 * Where the order is, first on the page: the status sentence in Display, the merchant it comes from and the route
 * strip. The sentence is announced politely as it changes but is not a status region: the Connection indicator is the
 * page's only one. A new sentence fades in over 150 ms; the one the page opened with does not (docs/web/DESIGN.md,
 * Motion).
 */
function OrderStatusLine({ tracking, menu }: { tracking: LoadedTracking; menu: Menu | undefined }) {
  const label = describeStatus(tracking)?.label;
  const strip = routeStrip(tracking);
  const [firstLabel] = useState(label);
  return (
    <>
      <p aria-live="polite" className="mt-2 font-display text-display">
        <span key={label} className={label === firstLabel ? undefined : 'block animate-fade-in'}>
          {label}
        </span>
      </p>
      {menu && (
        <p className="mt-1 text-subhead text-ink-2">
          From{' '}
          <Link to={`/merchants/${String(tracking.order.merchantId)}`} className={textLink}>
            {menu.merchant.name}
          </Link>
        </p>
      )}
      {strip && <RouteStrip strip={strip} />}
    </>
  );
}

/**
 * The order as tracked: its timeline from the live tracking fold, and its lines as loaded. Each line shows the price
 * it was ordered at, and the total is order-service's, never one added up here. Until the menu arrives (or if it
 * cannot be loaded) a line is named by its menu item id.
 */
function OrderDetails({
  tracking,
  menu,
  onCancelled,
}: {
  tracking: LoadedTracking;
  menu: Menu | undefined;
  onCancelled: () => void;
}) {
  const { order } = tracking;
  const { current: customer } = useCustomers();
  const yours = customer !== null && customer.id === order.customerId;
  // Where focus goes when Cancel order disappears with its outcome.
  const statusHeading = useRef<HTMLHeadingElement>(null);
  const nameOf = (menuItemId: number | undefined) =>
    menu?.items.find((item) => item.id === menuItemId)?.name ?? `Menu item ${String(menuItemId)}`;
  return (
    <>
      <CancelOrder
        order={order}
        yours={yours}
        status={tracking.steps.at(-1)?.status}
        onCancelled={onCancelled}
        onOutcome={() => statusHeading.current?.focus()}
      />
      <OrderTimeline tracking={tracking} yours={yours} headingRef={statusHeading} />
      <section aria-labelledby="order-lines" className="mt-8">
        <h2 id="order-lines" className="text-title-2">
          Order lines
        </h2>
        <ul className="mt-4 divide-y divide-hairline border-y border-hairline">
          {order.lines?.map((line) => {
            const labelId = `line-${String(line.menuItemId)}`;
            return (
              <li key={line.menuItemId} aria-labelledby={labelId} className="flex justify-between gap-4 py-3">
                <span id={labelId} className="min-w-0">
                  {line.quantity} × {nameOf(line.menuItemId)}
                </span>
                <span className="tabular-nums">{formatCents((line.priceCents ?? 0) * (line.quantity ?? 0))}</span>
              </li>
            );
          })}
        </ul>
        <p className="mt-4 text-end text-headline tabular-nums">Total {formatCents(order.totalCents ?? 0)}</p>
        {/* Down here, not where Cancel order was: a double press on that must not land on this. */}
        {yours && isFinal(tracking) && <OrderAgain order={order} />}
      </section>
      <section aria-labelledby="delivery-address" className="mt-8">
        <h2 id="delivery-address" className="text-title-2">
          Delivery address
        </h2>
        <p className="mt-2">{order.deliveryAddress?.address}</p>
      </section>
    </>
  );
}
