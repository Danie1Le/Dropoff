import { useMutation, useQueryClient } from '@tanstack/react-query';
import { useRef, useState } from 'react';
import { Link, useLocation, useNavigate, useParams } from 'react-router';
import { orderApi } from '../api/clients';
import type { components as MerchantComponents } from '../api/generated/merchant';
import type { components } from '../api/generated/order';
import { dataOf, problemOf } from '../api/request';
import { CREATE_CUSTOMER_PATH, createCustomerState, useCustomers } from '../customers/customerStore';
import { NotFoundPage } from '../NotFoundPage';
import { routeId } from '../routeId';
import { errorBanner } from '../ui/banner';
import { primaryButton } from '../ui/buttons';
import { LoadFailed } from '../ui/LoadFailed';
import { textLink } from '../ui/link';
import { LoadingRows } from '../ui/LoadingRows';
import { formatCents } from '../ui/money';
import { QuantityStepper } from '../ui/QuantityStepper';
import {
  forgetDraft,
  MAX_QUANTITY,
  saveAttempt,
  savedAttempt,
  saveQuantities,
  savedQuantities,
  type Attempt,
} from './orderDraft';
import { menuKey, useMenu, type MenuItem } from './useMenu';

type Merchant = MerchantComponents['schemas']['MerchantResponse'];
type PlaceOrder = components['schemas']['PlaceOrder'];

const PLACE_FAILED = 'The order could not be placed; check that the services are running, then place it again.';
const MENU_CHANGED = 'The menu changed while you were ordering. Check your order, then place it again.';

/**
 * What the customer reads when order-service turns the order down, by Problem Details `code`; any other failure reads
 * as PLACE_FAILED. `reload` marks the codes that mean the merchant or menu shown is out of date, so the page loads it
 * again and shows the closed merchant or the unavailable menu item.
 */
const PLACE_ERRORS = new Map([
  ['MERCHANT_CLOSED', { reload: true, sentence: 'This merchant closed while you were ordering. Pick another merchant.' }],
  ['MERCHANT_UNKNOWN', { reload: false, sentence: 'This merchant no longer exists. Pick another merchant.' }],
  [
    'MENU_ITEM_UNAVAILABLE',
    { reload: true, sentence: 'A menu item in your order is no longer available. Check your order, then place it again.' },
  ],
  ['MENU_ITEM_UNKNOWN', { reload: true, sentence: MENU_CHANGED }],
  ['MENU_ITEM_WRONG_MERCHANT', { reload: true, sentence: MENU_CHANGED }],
  [
    'CUSTOMER_UNKNOWN',
    {
      reload: false,
      sentence: 'Dropoff does not know the current customer. Create a customer, then place the order again.',
    },
  ],
]);

/** A merchant's page (M9-4): its menu, and for an open merchant the quantities, running total and Place order. */
export function MerchantPage() {
  const merchantId = routeId(useParams().id);
  const menu = useMenu(merchantId);

  if (merchantId === null || (menu.isError && problemOf(menu.error)?.code === 'MERCHANT_NOT_FOUND')) {
    return <NotFoundPage heading="Merchant not found" />;
  }
  // A reload that fails keeps the menu shown, and with it the quantities chosen so far.
  if (menu.data) {
    return <MerchantMenu merchantId={merchantId} merchant={menu.data.merchant} items={menu.data.items} />;
  }
  return (
    <>
      <title>Merchant · Dropoff</title>
      <h1 className="text-h1 font-medium">Merchant</h1>
      <div className="mt-8 max-w-2xl">
        {menu.isError ? (
          <LoadFailed
            message="The menu could not be loaded; check that the services are running, then reload it."
            query={menu}
            noun="menu"
          />
        ) : (
          <LoadingRows label="Loading menu" />
        )}
      </div>
    </>
  );
}

/**
 * The menu with a quantity stepper per orderable item, the running total and Place order. Each attempt to place the
 * order carries an Idempotency-Key: the same key while the order stays the same (a retry after a failure, a double
 * press, or the same order placed again after a reload), a new one once the customer or a quantity changes, so a
 * retry never makes a second order (spec #163). The last attempt is kept with the draft (orderDraft) so a reload
 * reuses its key; the ref keeps it when storage is blocked.
 */
function MerchantMenu({ merchantId, merchant, items }: { merchantId: number; merchant: Merchant; items: MenuItem[] }) {
  const navigate = useNavigate();
  const location = useLocation();
  const queryClient = useQueryClient();
  const { current: customer } = useCustomers();
  const [quantities, setQuantities] = useState(() => savedQuantities(merchantId));
  const attempt = useRef<Attempt | null>(savedAttempt(merchantId));
  // Set from the press until the answer, so a double click sends one request: isPending only updates on the next render.
  const sending = useRef(false);

  const orderable = (item: MenuItem) => merchant.open === true && item.available === true;
  const quantityOf = (item: MenuItem) => quantities[item.id ?? 0] ?? 0;
  // A menu item that became unavailable keeps its quantity but drops out of the order.
  const chosen = items.filter((item) => orderable(item) && quantityOf(item) > 0);
  const lines = chosen.map((item) => ({ menuItemId: item.id ?? 0, quantity: quantityOf(item) }));
  const totalCents = chosen.reduce((sum, item) => sum + (item.priceCents ?? 0) * quantityOf(item), 0);

  const place = useMutation({
    mutationFn: ({ body, key }: { body: PlaceOrder; key: string }) =>
      dataOf(orderApi.POST('/orders', { params: { header: { 'Idempotency-Key': key } }, body })),
    onSuccess: (order) => {
      forgetDraft(merchantId);
      void navigate(`/orders/${String(order.id)}`);
    },
    onError: (failure) => {
      if (PLACE_ERRORS.get(problemOf(failure)?.code ?? '')?.reload) {
        void queryClient.invalidateQueries({ queryKey: menuKey(merchantId) });
      }
    },
  });

  /** The key for this order: the last attempt's when the order is unchanged since, a new one otherwise. */
  function keyFor(body: PlaceOrder) {
    const text = JSON.stringify(body);
    if (attempt.current?.body !== text) {
      attempt.current = { body: text, key: crypto.randomUUID() };
      saveAttempt(merchantId, attempt.current);
    }
    return attempt.current.key;
  }

  function placeOrder() {
    if (sending.current || lines.length === 0) return;
    if (!customer) {
      // Back to this menu once the customer is created, where the quantities chosen are kept (orderDraft).
      void navigate(CREATE_CUSTOMER_PATH, { state: createCustomerState(location.pathname) });
      return;
    }
    const body = { customerId: customer.id, merchantId, lines };
    sending.current = true;
    place.mutate(
      { body, key: keyFor(body) },
      {
        onSettled: () => {
          sending.current = false;
        },
      },
    );
  }

  const failure = place.error
    ? (PLACE_ERRORS.get(problemOf(place.error)?.code ?? '')?.sentence ?? PLACE_FAILED)
    : null;

  return (
    <>
      <title>{`${merchant.name ?? 'Merchant'} · Dropoff`}</title>
      <h1 className="text-h1 font-medium">{merchant.name}</h1>
      <p className="mt-2">{merchant.address}</p>
      <section aria-labelledby="menu" className="mt-8 max-w-2xl">
        <h2 id="menu" className="text-2xl font-medium">
          Menu
        </h2>
        {!merchant.open && (
          <p className="mt-4">
            This merchant is closed. Pick another merchant to order from.{' '}
            <Link to="/" className={textLink}>
              Browse merchants
            </Link>
          </p>
        )}
        {items.length === 0 ? (
          <p className="mt-4">
            This merchant has no menu items yet.{' '}
            <Link to="/" className={textLink}>
              Browse merchants
            </Link>
          </p>
        ) : (
          <ul className="mt-4 divide-y divide-line border-y border-line">
            {items.map((item) => (
              <MenuRow
                key={item.id}
                item={item}
                quantity={orderable(item) ? quantityOf(item) : null}
                // What is being placed is what the page shows: no changes until the answer arrives.
                locked={place.isPending}
                onQuantity={(quantity) => {
                  const next = { ...quantities, [item.id ?? 0]: quantity };
                  setQuantities(next);
                  saveQuantities(merchantId, next);
                }}
              />
            ))}
          </ul>
        )}
        {/* Outside the order form, so it stays in view when the failure turns out to be the merchant closing. */}
        {failure && (
          <p role="alert" className={`mt-6 ${errorBanner}`}>
            {failure}
          </p>
        )}
        {merchant.open && (
          <div className="mt-6 flex flex-col gap-4">
            <p className="text-lg font-medium tabular-nums">Total {formatCents(totalCents)}</p>
            {lines.length === 0 && <p>Choose at least one menu item.</p>}
            <div className="flex flex-col gap-3 sm:flex-row sm:items-center">
              <button
                type="button"
                aria-disabled={place.isPending || lines.length === 0}
                onClick={placeOrder}
                className={primaryButton}
              >
                Place order
              </button>
              {place.isPending && <p role="status">Placing order</p>}
            </div>
          </div>
        )}
      </section>
    </>
  );
}

/**
 * One menu item: name, price and, when it can be ordered (`quantity` not null), a stepper for how many, which does
 * nothing while `locked`. An item that is unavailable says so.
 */
function MenuRow({
  item,
  quantity,
  locked,
  onQuantity,
}: {
  item: MenuItem;
  quantity: number | null;
  locked: boolean;
  onQuantity: (quantity: number) => void;
}) {
  const nameId = `menu-item-${String(item.id)}`;
  return (
    <li aria-labelledby={nameId} className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2 py-3">
      <div className="flex min-h-11 flex-col justify-center">
        <span id={nameId} className="font-medium">
          {item.name}
        </span>
        {!item.available && <span className="text-label text-muted">Unavailable</span>}
      </div>
      <div className="flex items-center gap-4">
        <span className="tabular-nums">{formatCents(item.priceCents ?? 0)}</span>
        {quantity !== null && (
          <QuantityStepper
            name={item.name ?? ''}
            quantity={quantity}
            max={MAX_QUANTITY}
            disabled={locked}
            onChange={onQuantity}
          />
        )}
      </div>
    </li>
  );
}
