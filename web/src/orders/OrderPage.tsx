import { skipToken, useQuery } from '@tanstack/react-query';
import { Link, useParams } from 'react-router';
import { orderApi } from '../api/clients';
import type { components } from '../api/generated/order';
import { dataOf, problemOf } from '../api/request';
import { useMenu, type Menu } from '../merchants/useMenu';
import { NotFoundPage } from '../NotFoundPage';
import { routeId } from '../routeId';
import { LoadFailed } from '../ui/LoadFailed';
import { textLink } from '../ui/link';
import { LoadingRows } from '../ui/LoadingRows';
import { formatCents } from '../ui/money';
import { statusText } from './orderStatus';
import { StatusPill } from './StatusPill';

type Order = components['schemas']['OrderResponse'];

/**
 * An order's page (M9-4), at an address that can be reloaded or shared: its status, lines, the server's total and the
 * delivery address, as order-service returns the order.
 */
export function OrderPage() {
  const orderId = routeId(useParams().id);
  const order = useQuery({
    queryKey: ['order', orderId],
    queryFn: orderId === null ? skipToken : () => dataOf(orderApi.GET('/orders/{id}', { params: { path: { id: orderId } } })),
  });
  // The lines carry menu item ids only: their names, and the merchant's, come from the merchant's menu.
  const menu = useMenu(order.data?.merchantId ?? null);

  // Branch on the data, not the status: a failed background refetch sets the status to error but keeps the order
  // loaded, and the page keeps showing it.
  if (orderId === null || (!order.data && order.isError && problemOf(order.error)?.code === 'ORDER_NOT_FOUND')) {
    return <NotFoundPage heading="Order not found" />;
  }
  const heading = `Order ${String(orderId)}`;
  return (
    <>
      <title>{`${heading} · Dropoff`}</title>
      <h1 className="text-h1 font-medium">{heading}</h1>
      <div className="mt-6 max-w-2xl">
        {order.data ? (
          <OrderDetails order={order.data} menu={menu.data} />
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
    </>
  );
}

/**
 * The order as loaded. Each line shows the price it was ordered at, and the total is order-service's, never one added
 * up here. Until the menu arrives (or if it cannot be loaded) a line is named by its menu item id.
 */
function OrderDetails({ order, menu }: { order: Order; menu: Menu | undefined }) {
  const nameOf = (menuItemId: number | undefined) =>
    menu?.items.find((item) => item.id === menuItemId)?.name ?? `Menu item ${String(menuItemId)}`;
  return (
    <>
      <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
        {order.status && <StatusPill label={statusText(order.status, order.courierId != null)} />}
        {menu && (
          <p>
            From{' '}
            <Link to={`/merchants/${String(order.merchantId)}`} className={textLink}>
              {menu.merchant.name}
            </Link>
          </p>
        )}
      </div>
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
