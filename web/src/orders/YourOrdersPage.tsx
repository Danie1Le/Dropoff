import { skipToken, useQueries, useQuery, type UseQueryResult } from '@tanstack/react-query';
import { Link, useSearchParams } from 'react-router';
import { orderApi, type Order, type OrderPage } from '../api/clients';
import { dataOf, problemOf } from '../api/request';
import { AskForCustomer } from '../customers/AskForCustomer';
import { useCustomers } from '../customers/customerStore';
import { merchantQuery } from '../merchants/useMenu';
import { Chevron } from '../ui/Chevron';
import { formatClock } from '../ui/clock';
import { groupedList, groupedRow, rowLink } from '../ui/groupedRows';
import { textLink } from '../ui/link';
import { LoadFailed } from '../ui/LoadFailed';
import { GroupedLoadingRows } from '../ui/LoadingRows';
import { formatCents } from '../ui/money';
import { PageLinks, PastLastPage } from '../ui/PageLinks';
import { pageFrom, useFocusOnPageChange } from '../ui/paging';
import { isFinalStatus } from './liveTracking';
import { statusText } from './orderStatus';
import { StatusPill } from './StatusPill';

/** Orders per page: order-service's own default. */
const PAGE_SIZE = 20;

/** How often the page shown is loaded again while an order on it is still on its way (ms). */
const FOLLOW_EVERY_MS = 3_000;

/** Placeholder rows while the first page loads: about a phone screen's worth. */
const PLACEHOLDER_ROWS = 4;

/** The list and its page links stop at 760px (docs/web/DESIGN.md, Your orders): longer rows are hard to scan across. */
const listWidth = 'max-w-list';

/** Your orders (M9-8): the current customer's orders, newest first as order-service lists them, a page at a time. */
export function YourOrdersPage() {
  const { current: customer } = useCustomers();
  const page = pageFrom(useSearchParams()[0]);
  const orders = useQuery({
    queryKey: ['customerOrders', customer?.id, page],
    queryFn: customer
      ? () =>
          dataOf(
            orderApi.GET('/customers/{id}/orders', {
              params: { path: { id: customer.id }, query: { page: page - 1, size: PAGE_SIZE } },
            }),
          )
      : skipToken,
    refetchInterval: ({ state }) =>
      !customerUnknown(state.error) && state.data?.content.some((order) => !isFinalStatus(order.status))
        ? FOLLOW_EVERY_MS
        : false,
    // Pages of one customer carry over while the next loads; another customer's orders never do.
    placeholderData: (previous, previousQuery) => (previousQuery?.queryKey[1] === customer?.id ? previous : undefined),
  });
  const heading = useFocusOnPageChange(orders.data?.page.number);

  return (
    <>
      <title>Your orders · Dropoff</title>
      <h1 ref={heading} tabIndex={-1} className="text-title-1">
        Your orders
      </h1>
      <div className="mt-8">
        {customer ? <OrderResults orders={orders} /> : <AskForCustomer sentence="Create a customer to see their orders." />}
      </div>
    </>
  );
}

/** Stored customers outlive the database (`docker compose down -v`), so the current one may be unknown by now. */
function customerUnknown(failure: Error | null): boolean {
  return failure !== null && problemOf(failure)?.code === 'CUSTOMER_NOT_FOUND';
}

/** Whatever the list request has produced so far: placeholders, an error, an empty state or a page of orders. */
function OrderResults({ orders }: { orders: UseQueryResult<OrderPage> }) {
  // Even with orders loaded: they went with the customer.
  if (customerUnknown(orders.error)) {
    return <AskForCustomer sentence="Dropoff does not know the current customer. Create a customer to see their orders." />;
  }
  // Branch on the data, not the status: any other failed background reload keeps the orders loaded, and the list stays.
  if (!orders.data) {
    if (!orders.isError) return <GroupedLoadingRows label="Loading orders" rows={PLACEHOLDER_ROWS} className={listWidth} />;
    return (
      <LoadFailed
        message="Your orders could not be loaded; check that the services are running, then reload them."
        query={orders}
        noun="orders"
      />
    );
  }
  const { content, page: meta } = orders.data;
  if (meta.totalElements === 0) {
    return (
      <p>
        You have no orders yet.{' '}
        <Link to="/" className={textLink}>
          Browse merchants
        </Link>
      </p>
    );
  }
  if (content.length === 0) return <PastLastPage noun="order" />;
  return (
    <div className={listWidth}>
      <OrderRows orders={content} busy={orders.isPlaceholderData} />
      <PageLinks shown={meta} label="Order pages" />
    </div>
  );
}

/**
 * One row per order (docs/web/DESIGN.md, Your orders): "Order N", the row's one link, then its merchant and the time it
 * was placed. Status, order-service's total and the chevron trail. From 640px they sit in one line to the right; below,
 * the total tops the row and the status takes a line of its own, so a long status never squeezes the names.
 */
function OrderRows({ orders, busy }: { orders: Order[]; busy: boolean }) {
  const merchantNames = useMerchantNames(orders);
  return (
    <ul aria-busy={busy} className={groupedList}>
      {orders.map((order) => {
        const labelId = `order-${String(order.id)}`;
        return (
          <li
            key={order.id}
            aria-labelledby={labelId}
            className={`${groupedRow} grid grid-cols-[minmax(0,1fr)_auto_auto] items-center gap-x-3 sm:grid-cols-[minmax(0,1fr)_fit-content(45%)_auto_auto] sm:gap-x-4`}
          >
            <Link
              id={labelId}
              to={`/orders/${String(order.id)}`}
              className={`${rowLink} col-start-1 row-start-1 justify-self-start break-words text-headline tabular-nums`}
            >
              Order {order.id}
            </Link>
            <p className="col-start-1 row-start-2 break-words text-subhead text-ink-2">
              <span>{merchantNames.get(order.merchantId) ?? `Merchant ${String(order.merchantId)}`}</span>
              {order.createdAt && (
                <>
                  <span aria-hidden="true">{' · '}</span>
                  <time dateTime={order.createdAt} className="tabular-nums">
                    {formatClock(order.createdAt)}
                  </time>
                </>
              )}
            </p>
            <div className="col-start-1 row-start-3 sm:col-start-2 sm:row-span-2 sm:row-start-1 sm:text-right">
              {order.status && <StatusPill label={statusText(order.status, order.courierId != null)} />}
            </div>
            <span className="col-start-2 row-start-1 justify-self-end tabular-nums sm:col-start-3 sm:row-span-2">
              {formatCents(order.totalCents ?? 0)}
            </span>
            <span className="col-start-3 row-span-3 row-start-1 flex sm:col-start-4 sm:row-span-2">
              <Chevron />
            </span>
          </li>
        );
      })}
    </ul>
  );
}

/**
 * The names of the merchants the orders came from. Orders carry a merchant id only and merchant-service has no lookup
 * of several ids at once, so each merchant on the page is loaded once (not once per order) and kept across pages.
 */
function useMerchantNames(orders: Order[]): Map<number | undefined, string | undefined> {
  const ids = [...new Set(orders.flatMap((order) => order.merchantId ?? []))];
  return useQueries({
    queries: ids.map((id) => merchantQuery(id)),
    combine: (results) => new Map(ids.map((id, i) => [id, results[i]?.data?.name])),
  });
}
