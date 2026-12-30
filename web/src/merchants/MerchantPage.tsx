import { useMutation, useQueryClient } from '@tanstack/react-query';
import { useRef, useState, type ReactNode } from 'react';
import { Link, useLocation, useNavigate, useParams } from 'react-router';
import { orderApi, type Merchant, type MenuItem } from '../api/clients';
import type { components } from '../api/generated/order';
import { dataOf, problemOf } from '../api/request';
import { AskForCustomer } from '../customers/AskForCustomer';
import {
  CREATE_CUSTOMER_PATH,
  createCustomerState,
  useCustomers,
} from '../customers/customerStore';
import { NotFoundPage } from '../NotFoundPage';
import { routeId } from '../routeId';
import { errorBanner } from '../ui/banner';
import { primaryButton, unavailableOnRaisedFromLg } from '../ui/buttons';
import { LoadFailed } from '../ui/LoadFailed';
import { textLink } from '../ui/link';
import { LoadingRows } from '../ui/LoadingRows';
import { formatCents } from '../ui/money';
import { QuantityStepper } from '../ui/QuantityStepper';
import { useBarClearance } from '../ui/useBarClearance';
import { useOnePress } from '../ui/useOnePress';
import {
  forgetDraft,
  MAX_QUANTITY,
  saveAttempt,
  savedAttempt,
  saveQuantities,
  savedQuantities,
  type Attempt,
} from './orderDraft';
import { merchantQuery, useMenu } from './useMenu';

type PlaceOrder = components['schemas']['PlaceOrder'];

const PLACE_FAILED =
  'The order could not be placed; check that the services are running, then place it again.';
const MENU_CHANGED =
  'The menu changed while you were ordering. Check your order, then place it again.';

/**
 * What the customer reads when order-service turns the order down, by Problem Details `code`; any other failure reads
 * as PLACE_FAILED. `reload` marks the codes that mean the merchant or menu shown is out of date, so the page loads it
 * again and shows the closed merchant or the unavailable menu item.
 */
const PLACE_ERRORS = new Map([
  [
    'MERCHANT_CLOSED',
    {
      reload: true,
      sentence:
        'This merchant closed while you were ordering. Pick another merchant.',
    },
  ],
  [
    'MERCHANT_UNKNOWN',
    {
      reload: false,
      sentence: 'This merchant no longer exists. Pick another merchant.',
    },
  ],
  [
    'MENU_ITEM_UNAVAILABLE',
    {
      reload: true,
      sentence:
        'A menu item in your order is no longer available. Check your order, then place it again.',
    },
  ],
  ['MENU_ITEM_UNKNOWN', { reload: true, sentence: MENU_CHANGED }],
  ['MENU_ITEM_WRONG_MERCHANT', { reload: true, sentence: MENU_CHANGED }],
  [
    'ORDER_TOTAL_TOO_LARGE',
    {
      reload: false,
      sentence:
        "This order's total is too large. Take something off, then place it again.",
    },
  ],
  [
    'CUSTOMER_UNKNOWN',
    {
      reload: false,
      sentence:
        'Dropoff does not know the current customer. Create a customer, then place the order again.',
    },
  ],
]);

/** A merchant's page (M9-4): its menu, and for an open merchant the quantities, running total and Place order. */
export function MerchantPage() {
  const merchantId = routeId(useParams().id);
  const menu = useMenu(merchantId);

  if (
    merchantId === null ||
    (!menu.data &&
      menu.isError &&
      problemOf(menu.error)?.code === "MERCHANT_NOT_FOUND")
  ) {
    return <NotFoundPage heading="Merchant not found" />;
  }
  // A reload that fails keeps the menu shown, and with it the quantities chosen so far.
  if (menu.data) {
    return (
      <MerchantMenu
        merchantId={merchantId}
        merchant={menu.data.merchant}
        items={menu.data.items}
      />
    );
  }
  return (
    <>
      <title>Merchant · Dropoff</title>
      <h1 className="text-title-1">Merchant</h1>
      <div className="mt-8 max-w-column">
        {menu.isError ? (
          <LoadFailed
            message="The menu could not be loaded; check that the services are running, then reload it."
            query={menu}
            noun="menu"
          />
        ) : (
          <LoadingRows label="Loading menu" rowClassName="box-content min-h-17" />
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
function MerchantMenu({
  merchantId,
  merchant,
  items,
}: {
  merchantId: number;
  merchant: Merchant;
  items: MenuItem[];
}) {
  const navigate = useNavigate();
  const location = useLocation();
  const queryClient = useQueryClient();
  const { current: customer } = useCustomers();
  const [quantities, setQuantities] = useState(() =>
    savedQuantities(merchantId),
  );
  const attempt = useRef<Attempt | null>(savedAttempt(merchantId));

  const orderable = (item: MenuItem) =>
    merchant.open === true && item.available === true;
  const quantityOf = (item: MenuItem) => quantities[item.id ?? 0] ?? 0;
  // A menu item that became unavailable keeps its quantity but drops out of the order.
  const chosen = items
    .filter((item) => orderable(item) && quantityOf(item) > 0)
    .map((item) => ({ item, quantity: quantityOf(item) }));
  const lines = chosen.map(({ item, quantity }) => ({
    menuItemId: item.id ?? 0,
    quantity,
  }));

  const place = useMutation({
    mutationFn: ({ body, key }: { body: PlaceOrder; key: string }) =>
      dataOf(
        orderApi.POST('/orders', {
          params: { header: { 'Idempotency-Key': key } },
          body,
        }),
      ),
    onSuccess: (order) => {
      forgetDraft(merchantId);
      void navigate(`/orders/${String(order.id)}`);
    },
    onError: (failure) => {
      if (PLACE_ERRORS.get(problemOf(failure)?.code ?? '')?.reload) {
        void queryClient.invalidateQueries({
          queryKey: merchantQuery(merchantId).queryKey,
        });
      }
    },
  });
  const send = useOnePress(place);

  /** The key for this order: the last attempt's when the order is unchanged since, a new one otherwise. */
  function keyFor(body: PlaceOrder) {
    const text = JSON.stringify(body);
    if (attempt.current?.body !== text) {
      // 128 random bits. Not crypto.randomUUID, which browsers offer only over https and on localhost.
      const key = crypto.getRandomValues(new Uint32Array(4)).join('-');
      attempt.current = { body: text, key };
      saveAttempt(merchantId, attempt.current);
    }
    return attempt.current.key;
  }

  function placeOrder() {
    if (lines.length === 0) return;
    if (!customer) {
      // Back to this menu once the customer is created, where the quantities chosen are kept (orderDraft).
      void navigate(CREATE_CUSTOMER_PATH, {
        state: createCustomerState(location.pathname),
      });
      return;
    }
    const body = { customerId: customer.id, merchantId, lines };
    send({ body, key: keyFor(body) });
  }

  const failureCode = place.error && problemOf(place.error)?.code;
  const failure =
    place.error &&
    (PLACE_ERRORS.get(failureCode ?? '')?.sentence ?? PLACE_FAILED);

  return (
    <>
      <title>{`${merchant.name ?? 'Merchant'} · Dropoff`}</title>
      <h1 className="text-title-1">{merchant.name}</h1>
      <p className="mt-2 text-subhead text-ink-2">
        <span>{merchant.address}</span>
        <span aria-hidden="true"> · </span>
        <span>{merchant.open ? 'Open' : 'Closed'}</span>
      </p>
      <div className="mt-8 lg:grid lg:grid-cols-[minmax(0,40rem)_22rem] lg:items-start lg:justify-between">
        <section aria-labelledby="menu" className="max-w-column">
          <h2 id="menu" className="text-title-2">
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
            <ul className="mt-4 divide-y divide-hairline border-y border-hairline">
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
        </section>
        {(failure || merchant.open) && (
          <StickyBar>
            {/* Not part of the bar, so it stays in view when the failure turns out to be the merchant closing. */}
            {failure &&
              (failureCode === "CUSTOMER_UNKNOWN" ? (
                <AskForCustomer
                  sentence={failure}
                  role="alert"
                  className={failureBanner}
                />
              ) : (
                <p role="alert" className={failureBanner}>
                  {failure}
                </p>
              ))}
            {merchant.open && (
              <OrderBar
                chosen={chosen}
                address={customer?.address}
                pending={place.isPending}
                onPlace={placeOrder}
              />
            )}
          </StickyBar>
        )}
      </div>
    </>
  );
}

/**
 * The bar's place on the page: along the bottom of the viewport below 1024px, where `useBarClearance` keeps the
 * focused control from hiding behind it (`bar-stuck`, index.css); after the menu in a window too short for both; from
 * 1024px the sticky summary column. The stuck bar's own controls take a negative scroll margin of the same height: they
 * are always in view, so focusing or pressing Place order must not scroll the page to the end.
 */
function StickyBar({ children }: { children: ReactNode }) {
  const ref = useBarClearance<HTMLDivElement>();
  return (
    <div
      ref={ref}
      className="bar-stuck:sticky bar-stuck:bottom-0 bar-stuck:**:scroll-mb-[calc(-1*var(--bar-clearance,0px))] -ms-(--gutter-start) -me-(--gutter-end) mt-6 bg-canvas lg:sticky lg:top-22 lg:ms-0 lg:me-0 lg:mt-0"
    >
      {children}
    </div>
  );
}

/** A menu item chosen for the order, with how many. */
interface ChosenLine {
  item: MenuItem;
  quantity: number;
}

/** What one chosen line costs, in cents. */
function lineCents({ item, quantity }: ChosenLine) {
  return (item.priceCents ?? 0) * quantity;
}

/** A failure banner directly above the order bar, inside the bar's gutters below 1024px. */
const failureBanner = `ms-(--gutter-start) me-(--gutter-end) mb-3 lg:ms-0 lg:me-0 lg:mb-4 ${errorBanner}`;

/** An extra line in the order bar (where the order goes, nothing chosen, placing): its own line above the total, so the bar grows. */
const barLine = "mb-3 lg:mt-4 lg:mb-0";

/**
 * The order bar (docs/web/DESIGN.md, Merchant page): one element, restyled by width. Below 1024px it runs along the
 * bottom of the viewport, above the safe area, with the total and Place order side by side; from 1024px it is a
 * summary column that also lists the chosen lines. The lines are paragraphs, not list items, so the main region's list
 * items stay the menu. Extra lines (where the order goes, nothing chosen, placing) sit above the total, so the bar grows rather than
 * squeezing. Place order is aria-disabled while nothing is chosen or the order is being placed, and `onPlace` must send
 * nothing then.
 */
function OrderBar({
  chosen,
  address,
  pending,
  onPlace,
}: {
  chosen: ChosenLine[];
  /** The current customer's address, when there is a customer and it is known. */
  address: string | undefined;
  pending: boolean;
  onPlace: () => void;
}) {
  const totalCents = chosen.reduce((sum, line) => sum + lineCents(line), 0);
  return (
    <section
      aria-labelledby="order-bar"
      className="border-t border-hairline ps-(--gutter-start) pe-(--gutter-end) pt-3 pb-[calc(--spacing(3)+env(safe-area-inset-bottom))] lg:rounded-panel lg:border-t-0 lg:bg-raised lg:p-6 lg:ps-6 lg:pe-6"
    >
      <h2 id="order-bar" className="sr-only lg:not-sr-only lg:text-title-2">
        Your order
      </h2>
      {chosen.length > 0 && (
        <div className="mt-4 hidden space-y-2 border-b border-hairline pb-4 lg:block">
          {chosen.map((line) => (
            <p key={line.item.id} className="flex justify-between gap-4">
              <span className="min-w-0">{`${String(line.quantity)} × ${line.item.name ?? ''}`}</span>
              <span className="tabular-nums">
                {formatCents(lineCents(line))}
              </span>
            </p>
          ))}
        </div>
      )}
      {address && <DeliveringTo address={address} />}
      {chosen.length === 0 && (
        <p className={barLine}>Choose at least one menu item.</p>
      )}
      {pending && (
        <p role="status" className={`${barLine} text-subhead text-ink-2`}>
          Placing order
        </p>
      )}
      <div className="flex min-h-12 flex-wrap items-center justify-between gap-x-2 gap-y-3 lg:mt-4 lg:flex-col lg:items-stretch">
        <p className="text-headline tabular-nums lg:text-end">{`Total ${formatCents(totalCents)}`}</p>
        <button
          type="button"
          aria-disabled={pending || chosen.length === 0}
          // Content width beside the total on a phone, the column's width from 1024px, where the column is the raised ground.
          className={`${primaryButton} min-w-40 max-sm:w-auto ${unavailableOnRaisedFromLg}`}
          onClick={onPlace}
        >
          Place order
        </button>
      </div>
    </section>
  );
}

/**
 * Where the order will go, with a way to send it elsewhere: a customer has one address, so that is another customer.
 * Below 1024px a long address stops after three lines, so the bar leaves room for the menu.
 */
function DeliveringTo({ address }: { address: string }) {
  const { pathname } = useLocation();
  return (
    <div className={`${barLine} flex flex-wrap items-center gap-x-4 text-subhead text-ink-2`}>
      <p className="line-clamp-3 min-w-0 flex-1 basis-40 lg:line-clamp-none">Delivering to {address}</p>
      <Link
        to={CREATE_CUSTOMER_PATH}
        state={createCustomerState(pathname)}
        className={`${textLink} inline-flex min-h-11 items-center`}
      >
        Create another customer
      </Link>
    </div>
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
    <li
      aria-labelledby={nameId}
      className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2 py-3"
    >
      {/* The price sits under the name, and the name block takes the free space and wraps its text, so a long name
          wraps beside the stepper at standard text sizes and the stepper wraps below it at large ones. max-w-full, not
          min-w-0: the block still never gets narrower than its longest word, unless that word is wider than the row. */}
      <div className="flex min-h-11 max-w-full flex-1 flex-col justify-center">
        <span id={nameId} className="text-headline">
          {item.name}
        </span>
        <span className="text-subhead text-ink-2">
          <span className="tabular-nums">
            {formatCents(item.priceCents ?? 0)}
          </span>
          {!item.available && (
            <>
              <span aria-hidden="true"> · </span>
              <span>Unavailable</span>
            </>
          )}
        </span>
      </div>
      {quantity !== null && (
        <QuantityStepper
          name={item.name ?? ''}
          quantity={quantity}
          max={MAX_QUANTITY}
          disabled={locked}
          onChange={onQuantity}
        />
      )}
    </li>
  );
}
