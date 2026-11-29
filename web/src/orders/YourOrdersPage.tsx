import { skipToken, useQueries, useQuery, type UseQueryResult } from '@tanstack/react-query';
import { Link, useSearchParams } from 'react-router';
import { orderApi, type Order, type OrderPage } from '../api/clients';
import { dataOf, problemOf } from '../api/request';
import { AskForCustomer } from '../customers/AskForCustomer';
import { useCustomers } from '../customers/customerStore';
import { merchantQuery } from '../merchants/useMenu';
import { textLink } from '../ui/link';
import { LoadFailed } from '../ui/LoadFailed';
import { LoadingRows } from '../ui/LoadingRows';
import { formatCents } from '../ui/money';
import { highlightOnHover } from '../ui/motion';
import { PageLinks, PastLastPage } from '../ui/PageLinks';
import { pageFrom, useFocusOnPageChange } from '../ui/paging';
import { statusText } from './orderStatus';
import { StatusPill } from './StatusPill';

/** Orders per page: order-service's own default. */
const PAGE_SIZE = 20;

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

/** Whatever the list request has produced so far: placeholders, an error, an empty state or a page of orders. */
function OrderResults({ orders }: { orders: UseQueryResult<OrderPage> }) {
  // Branch on the data, not the status: a failed background reload keeps the orders loaded, and the list stays.
  if (!orders.data) {
    if (!orders.isError) return <LoadingRows label="Loading orders" />;
    // Stored customers outlive the database (`docker compose down -v`), so the current one may be unknown by now.
    return problemOf(orders.error)?.code === 'CUSTOMER_NOT_FOUND' ? (
      <AskForCustomer sentence="Dropoff does not know the current customer. Create a customer to see their orders." />
    ) : (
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
    <>
      <OrderRows orders={content} busy={orders.isPlaceholderData} />
      <PageLinks shown={meta} label="Order pages" />
    </>
  );
}

/** One row per order: a link to the order, its merchant, status and order-service's total. */
function OrderRows({ orders, busy }: { orders: Order[]; busy: boolean }) {
  const merchantNames = useMerchantNames(orders);
  return (
    <ul aria-busy={busy} className="divide-y divide-hairline border-y border-hairline">
      {orders.map((order) => {
        const labelId = `order-${String(order.id)}`;
        return (
          <li
            key={order.id}
            aria-labelledby={labelId}
            // Two lines, the same at every width: order and total, then merchant and status.
            className={`relative grid grid-cols-[1fr_auto] items-center gap-x-4 gap-y-1 py-4 ${highlightOnHover}`}
          >
            {/* The link covers the whole row, so the row opens from anywhere on it. */}
            <Link
              id={labelId}
              to={`/orders/${String(order.id)}`}
              className={`${textLink} justify-self-start font-semibold after:absolute after:inset-0`}
            >
              Order {order.id}
            </Link>
            <span className="justify-self-end tabular-nums">{formatCents(order.totalCents ?? 0)}</span>
            <span className="min-w-0">{merchantNames.get(order.merchantId) ?? `Merchant ${String(order.merchantId)}`}</span>
            <span className="justify-self-end">{order.status && <StatusPill label={statusText(order.status, order.courierId != null)} />}</span>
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
