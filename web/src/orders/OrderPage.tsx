import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useEffect, useReducer, useRef, useState } from 'react';
import { Link, useParams } from 'react-router';
import type { Order } from '../api/clients';
import { problemOf } from '../api/request';
import { useMenu, type Menu } from '../merchants/useMenu';
import { NotFoundPage } from '../NotFoundPage';
import { routeId } from '../routeId';
import { LoadFailed } from '../ui/LoadFailed';
import { textLink } from '../ui/link';
import { LoadingRows } from '../ui/LoadingRows';
import { formatCents } from '../ui/money';
import { pill } from '../ui/pill';
import { CancelOrder } from './CancelOrder';
import { describeStatus, isFinal, NOTHING_YET, track, type Tracking } from './liveTracking';
import { OrderMap } from './OrderMap';
import { orderQuery } from './orderQuery';
import { OrderTimeline } from './OrderTimeline';
import { useOrderTopic, type Connection } from './orderTopic';
import { StatusPill } from './StatusPill';

/** How long live tracking keeps following a cancelled order for its STATUS message after the cancel's answer (ms). */
const CANCEL_MESSAGE_GRACE_MS = 15_000;

/**
 * An order's page, at an address that can be reloaded or shared: the order tracked live (M9-5), with its status
 * timeline, lines, the server's total and the delivery address.
 */
export function OrderPage() {
  const orderId = routeId(useParams().id);
  if (orderId === null) return <NotFoundPage heading="Order not found" />;
  // Keyed by the id, so moving to another order starts its tracking afresh instead of folding in the last one's.
  return <OrderTracking key={orderId} orderId={orderId} />;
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
    onSubscribedAfterGap: () => void queryClient.invalidateQueries({ queryKey: orderQuery(orderId).queryKey }),
  });
  // The lines carry menu item ids only: their names, and the merchant's, come from the merchant's menu.
  const menu = useMenu(order.data?.merchantId ?? null);

  if (notFound) return <NotFoundPage heading="Order not found" />;
  const heading = `Order ${String(orderId)}`;
  return (
    <>
      <title>{`${heading} · Dropoff`}</title>
      <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2">
        <h1 className="text-h1 font-medium">{heading}</h1>
        {following && <ConnectionIndicator connection={connection} />}
      </div>
      {/* Map and details side by side from 1024 px, the map first below that (docs/web/DESIGN.md, Tracking page). */}
      <div className="mt-6 grid gap-8 lg:grid-cols-2 lg:items-start">
        {isLoaded(tracking) && (
          <div className="lg:sticky lg:top-8 lg:col-start-2">
            <OrderMap tracking={tracking} merchant={menu.data?.merchant} />
          </div>
        )}
        <div className="min-w-0 lg:col-start-1 lg:row-start-1">
          {isLoaded(tracking) ? (
            <OrderDetails
              tracking={tracking}
              menu={menu.data}
              onCancelled={() => {
                setCancelAnswered(true);
              }}
            />
          ) : order.isError ? (
            <LoadFailed
              message="The order could not be loaded; check that the services are running, then reload it."
              query={order}
              noun="order"
            />
          ) : (
            <LoadingRows label="Loading order" />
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
        className={`size-2 rounded-full ${connection === 'live' ? 'bg-accent motion-safe:animate-pulse' : 'bg-muted'}`}
      />
      {CONNECTION_TEXT[connection]}
    </p>
  );
}

/**
 * The order as tracked: its status and timeline from the live tracking fold, and its lines as loaded. Each line shows
 * the price it was ordered at, and the total is order-service's, never one added up here. Until the menu arrives (or
 * if it cannot be loaded) a line is named by its menu item id.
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
  // Where focus goes when Cancel order disappears with its outcome.
  const statusHeading = useRef<HTMLHeadingElement>(null);
  const nameOf = (menuItemId: number | undefined) =>
    menu?.items.find((item) => item.id === menuItemId)?.name ?? `Menu item ${String(menuItemId)}`;
  const label = describeStatus(tracking)?.label;
  return (
    <>
      <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
        {label && <StatusPill label={label} />}
        {menu && (
          <p>
            From{' '}
            <Link to={`/merchants/${String(order.merchantId)}`} className={textLink}>
              {menu.merchant.name}
            </Link>
          </p>
        )}
      </div>
      <CancelOrder
        order={order}
        status={tracking.steps.at(-1)?.status}
        onCancelled={onCancelled}
        onOutcome={() => statusHeading.current?.focus()}
      />
      <OrderTimeline tracking={tracking} headingRef={statusHeading} />
      <section aria-labelledby="order-lines" className="mt-8">
        <h2 id="order-lines" className="text-2xl font-medium">
          Order lines
        </h2>
        <ul className="mt-4 divide-y divide-line border-y border-line">
          {order.lines?.map((line) => {
            const labelId = `line-${String(line.menuItemId)}`;
            return (
              <li key={line.menuItemId} aria-labelledby={labelId} className="flex justify-between gap-4 py-3">
                <span id={labelId}>
                  {line.quantity} × {nameOf(line.menuItemId)}
                </span>
                <span className="tabular-nums">{formatCents((line.priceCents ?? 0) * (line.quantity ?? 0))}</span>
              </li>
            );
          })}
        </ul>
        <p className="mt-4 text-lg font-medium tabular-nums">Total {formatCents(order.totalCents ?? 0)}</p>
      </section>
      <section aria-labelledby="delivery-address" className="mt-8">
        <h2 id="delivery-address" className="text-2xl font-medium">
          Delivery address
        </h2>
        <p className="mt-2">{order.deliveryAddress?.address}</p>
      </section>
    </>
  );
}
