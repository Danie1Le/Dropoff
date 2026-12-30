import { act, screen, waitFor, within } from '@testing-library/react';
import { http, HttpResponse } from 'msw/http';
import { describe, expect, it, vi } from 'vitest';
import { customer, merchant, menuItem, merchantPage, order } from '../test/builders';
import { problem, serveCreatedCustomer, serveMerchant, serveMerchants, serveOrder } from '../test/handlers';
import { renderApp } from '../test/renderApp';
import { server } from '../test/server';
import { rememberCustomers, rememberQuantities } from '../test/storage';

const MENU = [
  menuItem({ id: 11, name: 'Margherita', priceCents: 1099 }),
  menuItem({ id: 12, name: 'Pepperoni', priceCents: 1299 }),
  menuItem({ id: 13, name: 'Calzone', priceCents: 1499, available: false }),
];

const placed = () => HttpResponse.json(order({ id: 1042 }), { status: 201 });

type User = ReturnType<typeof renderApp>['user'];

interface Placement {
  key: string | null;
  body: unknown;
}

/**
 * Answers each place-order request with the next of `answers` (the last one repeats), recording the key and body of
 * every request. By default the order placed is order 1042, which the order page then loads.
 */
function servePlace(...answers: (() => Response | Promise<Response>)[]) {
  const placements: Placement[] = [];
  server.use(
    http.post('/api/order/v1/orders', async ({ request }) => {
      placements.push({ key: request.headers.get('Idempotency-Key'), body: await request.json() });
      const answer = answers[placements.length - 1] ?? answers.at(-1) ?? placed;
      return answer();
    }),
  );
  return placements;
}

function row(name: string) {
  return screen.getByRole('listitem', { name });
}

/** The order bar: the total, Place order and, from 1024px, the chosen lines. */
function orderBar() {
  return screen.getByRole('region', { name: 'Your order' });
}

async function add(user: User, name: string, times = 1) {
  for (let i = 0; i < times; i += 1) await user.click(screen.getByRole('button', { name: `Add one ${name}` }));
}

/** Fills in and sends Create customer, as the visitor would. */
async function createCustomer(user: User, name = 'Alex Jansen') {
  await user.type(screen.getByLabelText('Name'), name);
  await user.type(screen.getByLabelText('Address'), '500 Congress Ave');
  await user.click(screen.getByRole('button', { name: 'Place pin at map centre' }));
  await user.click(screen.getByRole('button', { name: 'Create customer' }));
}

/** The browser's Back button. */
async function back() {
  await act(async () => {
    const moved = new Promise((resolve) => {
      window.addEventListener('popstate', resolve, { once: true });
    });
    window.history.back();
    await moved;
  });
}

/** Opens Pizza Palace's menu as customer 5, Alex Jansen. */
async function openMenu(served = merchant({ id: 1, name: 'Pizza Palace' }), menu = MENU) {
  rememberCustomers([{ id: 5, name: 'Alex Jansen' }], 5);
  serveMerchant(served, menu);
  const rendered = renderApp('/merchants/1');
  await screen.findByRole('listitem', { name: 'Margherita' });
  return rendered;
}

describe('merchant page', () => {
  it('shows the menu with prices, and unavailable menu items without a way to order them', async () => {
    await openMenu();

    expect(screen.getByRole('heading', { level: 1, name: 'Pizza Palace' })).toBeVisible();
    expect(document.title).toBe('Pizza Palace · Dropoff');
    expect(screen.getByText('100 Congress Ave, Austin')).toBeVisible();
    expect(within(row('Margherita')).getByText('$10.99')).toBeVisible();
    expect(within(row('Pepperoni')).getByText('$12.99')).toBeVisible();
    const calzone = row('Calzone');
    expect(within(calzone).getByText('$14.99')).toBeVisible();
    expect(within(calzone).getByText('Unavailable')).toBeVisible();
    expect(within(calzone).queryByRole('button')).not.toBeInTheDocument();
  });

  it('says so when the merchant has no menu items yet', async () => {
    rememberCustomers([{ id: 5, name: 'Alex Jansen' }], 5);
    serveMerchant(merchant({ id: 1, name: 'Pizza Palace' }), []);

    renderApp('/merchants/1');

    expect(await screen.findByText('This merchant has no menu items yet.')).toBeVisible();
    const bar = orderBar();
    expect(within(bar).getByText('Total $0.00')).toBeVisible();
    expect(within(bar).getByText('Choose at least one menu item.')).toBeVisible();
    expect(within(bar).getByRole('button', { name: 'Place order' })).toHaveAttribute('aria-disabled', 'true');
  });

  it('says whether the merchant is open under its address', async () => {
    await openMenu();

    expect(screen.getByText('Open', { exact: true })).toBeVisible();
  });

  it('keeps one order bar with the chosen lines, the total and Place order', async () => {
    const { user } = await openMenu();
    await add(user, 'Margherita', 2);
    await add(user, 'Pepperoni');

    const bar = orderBar();
    expect(within(bar).getByText('2 × Margherita')).toBeVisible();
    expect(within(bar).getByText('$21.98')).toBeVisible();
    expect(within(bar).getByText('1 × Pepperoni')).toBeVisible();
    expect(within(bar).getByText('Total $34.97')).toBeVisible();
    expect(within(bar).getByRole('button', { name: 'Place order' })).toHaveAttribute('aria-disabled', 'false');
    expect(within(bar).queryByText('Choose at least one menu item.')).not.toBeInTheDocument();
    expect(screen.getAllByRole('region', { name: 'Your order' })).toHaveLength(1);
    expect(screen.getAllByRole('button', { name: 'Place order' })).toHaveLength(1);
    // The bar's lines are not list items, so the main region's list items stay the menu.
    expect(within(screen.getByRole('main')).getAllByRole('listitem')).toHaveLength(MENU.length);
  });

  it("says where the order will go: the current customer's address, following the customer", async () => {
    rememberCustomers(
      [
        { id: 5, name: 'Alex Jansen', address: '500 Congress Ave' },
        { id: 6, name: 'Sam Lee', address: '12 Rainey St' },
        { id: 7, name: 'No Address' },
      ],
      5,
    );
    serveMerchant(merchant({ id: 1, name: 'Pizza Palace' }), MENU);
    const { user } = renderApp('/merchants/1');
    await screen.findByRole('listitem', { name: 'Margherita' });
    const switchTo = async (from: string, to: string) => {
      await user.click(screen.getByRole('button', { name: `Customer ${from}` }));
      await user.click(screen.getByRole('button', { name: to }));
    };

    expect(within(orderBar()).getByText('Delivering to 500 Congress Ave')).toBeVisible();

    await switchTo('Alex Jansen', 'Sam Lee');
    expect(within(orderBar()).getByText('Delivering to 12 Rainey St')).toBeVisible();

    // Remembered before addresses were kept.
    await switchTo('Sam Lee', 'No Address');
    expect(screen.queryByText(/^Delivering to/)).not.toBeInTheDocument();
    expect(screen.queryByRole('link', { name: 'Create another customer' })).not.toBeInTheDocument();
  });

  it('delivers to another customer created from the order bar, keeping the quantities chosen', async () => {
    serveCreatedCustomer(customer({ id: 7, name: 'Sam Lee', address: '12 Rainey St' }));
    serveMerchant(merchant({ id: 1, name: 'Pizza Palace' }), MENU);
    rememberCustomers([{ id: 5, name: 'Alex Jansen', address: '500 Congress Ave' }], 5);
    const { user } = renderApp('/merchants/1');
    await screen.findByRole('listitem', { name: 'Margherita' });
    await add(user, 'Margherita');

    await user.click(within(orderBar()).getByRole('link', { name: 'Create another customer' }));
    await createCustomer(user, 'Sam Lee');

    expect(await screen.findByText('Delivering to 12 Rainey St')).toBeVisible();
    expect(screen.getByText('Total $10.99')).toBeVisible();
  });

  it('says nothing about where the order goes without a customer', async () => {
    serveMerchant(merchant({ id: 1, name: 'Pizza Palace' }), MENU);
    renderApp('/merchants/1');

    await screen.findByRole('listitem', { name: 'Margherita' });
    expect(orderBar()).toBeVisible();
    expect(screen.queryByText(/^Delivering to/)).not.toBeInTheDocument();
  });

  it('leaves an item out of the bar once its quantity is back to 0', async () => {
    const { user } = await openMenu();
    await add(user, 'Margherita');
    await user.click(screen.getByRole('button', { name: 'Remove one Margherita' }));

    expect(within(orderBar()).queryByText('1 × Margherita')).not.toBeInTheDocument();
    expect(within(orderBar()).getByText('Choose at least one menu item.')).toBeVisible();
  });

  it('shows the placing status line inside the bar while the order is being placed', async () => {
    let release = () => {};
    const held = new Promise<void>((resolve) => {
      release = resolve;
    });
    servePlace(async () => {
      await held;
      return placed();
    });
    serveOrder(order({ id: 1042 }), MENU);
    const { user } = await openMenu();
    await add(user, 'Margherita');

    await user.click(screen.getByRole('button', { name: 'Place order' }));

    expect(within(orderBar()).getByRole('status')).toHaveTextContent('Placing order');
    expect(within(orderBar()).getByRole('button', { name: 'Place order' })).toHaveAttribute('aria-disabled', 'true');
    release();
    expect(await screen.findByRole('heading', { level: 1, name: 'Order 1042' })).toBeVisible();
  });

  it('shows a failure outside the bar, next to it', async () => {
    servePlace(() => HttpResponse.error());
    const { user } = await openMenu();
    await add(user, 'Margherita');

    await user.click(screen.getByRole('button', { name: 'Place order' }));

    const alert = await screen.findByRole('alert');
    expect(orderBar()).not.toContainElement(alert);
    expect(alert.nextElementSibling).toBe(orderBar());
  });

  it('opens from its card in the merchant list', async () => {
    serveMerchant(merchant({ id: 1, name: 'Pizza Palace' }), MENU);
    serveMerchants(merchantPage([merchant({ id: 1, name: 'Pizza Palace' })]));
    const { user } = renderApp('/');

    await user.click(await screen.findByRole('link', { name: 'Pizza Palace' }));

    expect(await screen.findByRole('heading', { level: 1, name: 'Pizza Palace' })).toBeVisible();
    expect(window.location.pathname).toBe('/merchants/1');
  });

  it('shows the menu of a closed merchant but offers no way to order from it', async () => {
    await openMenu(merchant({ id: 1, name: 'Pizza Palace', open: false }));

    expect(within(row('Margherita')).getByText('$10.99')).toBeVisible();
    expect(screen.getByText('This merchant is closed. Pick another merchant to order from.')).toBeVisible();
    expect(screen.queryByRole('button', { name: /Add one/ })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Place order' })).not.toBeInTheDocument();
    expect(screen.queryByRole('region', { name: 'Your order' })).not.toBeInTheDocument();
    expect(screen.queryByText(/^Total/)).not.toBeInTheDocument();
    expect(screen.getByText('Closed', { exact: true })).toBeVisible();
  });

  it('keeps a running total of the chosen quantities', async () => {
    const { user } = await openMenu();

    expect(screen.getByText('Total $0.00')).toBeVisible();
    expect(screen.getByRole('button', { name: 'Remove one Margherita' })).toHaveAttribute('aria-disabled', 'true');

    await add(user, 'Margherita', 2);
    await add(user, 'Pepperoni');

    expect(within(row('Margherita')).getByText('2')).toBeVisible();
    expect(within(row('Pepperoni')).getByText('1')).toBeVisible();
    expect(screen.getByText('Total $34.97')).toBeVisible();

    await user.click(screen.getByRole('button', { name: 'Remove one Margherita' }));

    expect(within(row('Margherita')).getByText('1')).toBeVisible();
    expect(screen.getByText('Total $23.98')).toBeVisible();
  });

  it('asks for a menu item before placing, without sending anything', async () => {
    const placements = servePlace();
    const { user } = await openMenu();

    const place = screen.getByRole('button', { name: 'Place order' });
    expect(place).toHaveAttribute('aria-disabled', 'true');
    expect(screen.getByText('Choose at least one menu item.')).toBeVisible();
    await user.click(place);

    expect(placements).toEqual([]);
    expect(window.location.pathname).toBe('/merchants/1');
  });

  it('places the order with an idempotency key and opens the order', async () => {
    const placements = servePlace(placed);
    serveOrder(order({ id: 1042, merchantId: 1, totalCents: 3497 }), MENU);
    const { user } = await openMenu();
    await add(user, 'Pepperoni');
    await add(user, 'Margherita', 2);

    await user.click(screen.getByRole('button', { name: 'Place order' }));

    expect(await screen.findByRole('heading', { level: 1, name: 'Order 1042' })).toBeVisible();
    expect(window.location.pathname).toBe('/orders/1042');
    expect(placements).toHaveLength(1);
    expect(placements[0]?.key).toMatch(/^[\d-]{8,255}$/);
    expect(placements[0]?.body).toEqual({
      customerId: 5,
      merchantId: 1,
      lines: [
        { menuItemId: 11, quantity: 2 },
        { menuItemId: 12, quantity: 1 },
      ],
    });
  });

  it('places the order with a key of its own on a plain-http address, where the browser has no crypto.randomUUID', async () => {
    vi.stubGlobal('crypto', { getRandomValues: crypto.getRandomValues.bind(crypto) });
    try {
      const placements = servePlace(() => HttpResponse.error());
      const { user } = await openMenu();
      await add(user, 'Margherita');
      await user.click(screen.getByRole('button', { name: 'Place order' }));
      await screen.findByRole('alert');
      await add(user, 'Margherita');
      await user.click(screen.getByRole('button', { name: 'Place order' }));

      await waitFor(() => {
        expect(placements).toHaveLength(2);
      });
      expect(placements[0]?.key).toBeTruthy();
      expect(placements[1]?.key).not.toBe(placements[0]?.key);
    } finally {
      vi.unstubAllGlobals();
    }
  });

  it('places the order again with the same key after a network failure, giving one order', async () => {
    const placements = servePlace(() => HttpResponse.error(), placed);
    serveOrder(order({ id: 1042 }), MENU);
    const { user } = await openMenu();
    await add(user, 'Margherita');

    await user.click(screen.getByRole('button', { name: 'Place order' }));
    expect(await screen.findByRole('alert')).toHaveTextContent(
      'The order could not be placed; check that the services are running, then place it again.',
    );
    await user.click(screen.getByRole('button', { name: 'Place order' }));

    expect(await screen.findByRole('heading', { level: 1, name: 'Order 1042' })).toBeVisible();
    expect(placements).toHaveLength(2);
    expect(placements[1]?.key).toBe(placements[0]?.key);
  });

  it('places the same order again with the same key after a reload, giving one order', async () => {
    const placements = servePlace(() => HttpResponse.error(), placed);
    serveOrder(order({ id: 1042 }), MENU);
    const { user, unmount } = await openMenu();
    await add(user, 'Margherita');
    await user.click(screen.getByRole('button', { name: 'Place order' }));
    await screen.findByRole('alert');

    // The answer was lost; the visitor reloads the tab and places the order shown again.
    unmount();
    const reloaded = renderApp('/merchants/1');
    expect(await within(await screen.findByRole('listitem', { name: 'Margherita' })).findByText('1')).toBeVisible();
    await reloaded.user.click(screen.getByRole('button', { name: 'Place order' }));

    expect(await screen.findByRole('heading', { level: 1, name: 'Order 1042' })).toBeVisible();
    expect(placements).toHaveLength(2);
    expect(placements[1]?.key).toBe(placements[0]?.key);
  });

  it('uses a new key after a reload once the order is changed', async () => {
    const placements = servePlace(() => HttpResponse.error());
    const { user, unmount } = await openMenu();
    await add(user, 'Margherita');
    await user.click(screen.getByRole('button', { name: 'Place order' }));
    await screen.findByRole('alert');

    unmount();
    const reloaded = renderApp('/merchants/1');
    await screen.findByRole('listitem', { name: 'Margherita' });
    await add(reloaded.user, 'Pepperoni');
    await reloaded.user.click(screen.getByRole('button', { name: 'Place order' }));

    await screen.findByRole('alert');
    expect(placements).toHaveLength(2);
    expect(placements[1]?.key).not.toBe(placements[0]?.key);
  });

  it('sends one request with one key when Place order is pressed twice', async () => {
    let release = () => {};
    const held = new Promise<void>((resolve) => {
      release = resolve;
    });
    const placements = servePlace(async () => {
      await held;
      return placed();
    });
    serveOrder(order({ id: 1042 }), MENU);
    const { user } = await openMenu();
    await add(user, 'Margherita');

    await user.dblClick(screen.getByRole('button', { name: 'Place order' }));
    expect(screen.getByRole('status')).toHaveTextContent('Placing order');
    release();

    expect(await screen.findByRole('heading', { level: 1, name: 'Order 1042' })).toBeVisible();
    expect(placements).toHaveLength(1);
  });

  it('uses a new key once the order is changed after a failure', async () => {
    const placements = servePlace(() => HttpResponse.error(), placed);
    serveOrder(order({ id: 1042 }), MENU);
    const { user } = await openMenu();
    await add(user, 'Margherita');
    await user.click(screen.getByRole('button', { name: 'Place order' }));
    await screen.findByRole('alert');

    await add(user, 'Pepperoni');
    await user.click(screen.getByRole('button', { name: 'Place order' }));

    expect(await screen.findByRole('heading', { level: 1, name: 'Order 1042' })).toBeVisible();
    expect(placements).toHaveLength(2);
    expect(placements[1]?.key).not.toBe(placements[0]?.key);
  });

  it('uses a new key for the same order placed by another customer', async () => {
    const placements = servePlace(() => HttpResponse.error());
    rememberCustomers(
      [
        { id: 5, name: 'Alex Jansen' },
        { id: 6, name: 'Sam Lee' },
      ],
      5,
    );
    serveMerchant(merchant({ id: 1 }), MENU);
    const { user } = renderApp('/merchants/1');
    await screen.findByRole('listitem', { name: 'Margherita' });
    await add(user, 'Margherita');
    await user.click(screen.getByRole('button', { name: 'Place order' }));
    await screen.findByRole('alert');

    await user.click(screen.getByRole('button', { name: 'Customer Alex Jansen' }));
    await user.click(screen.getByRole('button', { name: 'Sam Lee' }));
    await user.click(screen.getByRole('button', { name: 'Place order' }));

    await screen.findByRole('alert');
    expect(placements).toHaveLength(2);
    expect(placements[1]?.body).toMatchObject({ customerId: 6 });
    expect(placements[1]?.key).not.toBe(placements[0]?.key);
  });

  it.each([
    ['MERCHANT_CLOSED', 422, 'This merchant closed while you were ordering. Pick another merchant.'],
    ['MERCHANT_UNKNOWN', 422, 'This merchant no longer exists. Pick another merchant.'],
    [
      'MENU_ITEM_UNAVAILABLE',
      422,
      'A menu item in your order is no longer available. Check your order, then place it again.',
    ],
    ['MENU_ITEM_UNKNOWN', 422, 'The menu changed while you were ordering. Check your order, then place it again.'],
    [
      'MENU_ITEM_WRONG_MERCHANT',
      422,
      'The menu changed while you were ordering. Check your order, then place it again.',
    ],
    [
      'CUSTOMER_UNKNOWN',
      422,
      'Dropoff does not know the current customer. Create a customer, then place the order again.',
    ],
    ['ORDER_TOTAL_TOO_LARGE', 422, "This order's total is too large. Take something off, then place it again."],
    [
      'INTERNAL_ERROR',
      500,
      'The order could not be placed; check that the services are running, then place it again.',
    ],
    [
      'IDEMPOTENCY_KEY_REUSED',
      422,
      'The order could not be placed; check that the services are running, then place it again.',
    ],
    [
      'VALIDATION_FAILED',
      400,
      'The order could not be placed; check that the services are running, then place it again.',
    ],
  ])('says what happened when placing answers %s', async (code, status, sentence) => {
    servePlace(() => problem(status, code));
    const { user } = await openMenu();
    await add(user, 'Margherita');

    await user.click(screen.getByRole('button', { name: 'Place order' }));

    expect(await screen.findByRole('alert')).toHaveTextContent(sentence);
    expect(screen.getByRole('alert')).not.toHaveTextContent(code);
    expect(window.location.pathname).toBe('/merchants/1');
  });

  it('loads the menu again when a menu item became unavailable, leaving it out of the order', async () => {
    let menuNow = MENU;
    rememberCustomers([{ id: 5, name: 'Alex Jansen' }], 5);
    serveMerchant(merchant({ id: 1 }), MENU);
    server.use(http.get('/api/merchant/v1/merchants/:id/menu', () => HttpResponse.json(menuNow)));
    const placements = servePlace(() => problem(422, 'MENU_ITEM_UNAVAILABLE'));
    const { user } = renderApp('/merchants/1');
    await screen.findByRole('listitem', { name: 'Margherita' });
    await add(user, 'Margherita');
    await add(user, 'Pepperoni');
    menuNow = MENU.map((item) => (item.id === 12 ? { ...item, available: false } : item));

    await user.click(screen.getByRole('button', { name: 'Place order' }));

    expect(await within(row('Pepperoni')).findByText('Unavailable')).toBeVisible();
    expect(screen.getByText('Total $10.99')).toBeVisible();
    await user.click(screen.getByRole('button', { name: 'Place order' }));
    expect(placements[1]?.body).toMatchObject({ lines: [{ menuItemId: 11, quantity: 1 }] });
    expect(placements[1]?.key).not.toBe(placements[0]?.key);
  });

  it('shows the merchant closed after placing finds it closed', async () => {
    let open = true;
    rememberCustomers([{ id: 5, name: 'Alex Jansen' }], 5);
    serveMerchant(merchant({ id: 1 }), MENU);
    server.use(http.get('/api/merchant/v1/merchants/:id', () => HttpResponse.json(merchant({ id: 1, open }))));
    servePlace(() => problem(422, 'MERCHANT_CLOSED'));
    const { user } = renderApp('/merchants/1');
    await screen.findByRole('listitem', { name: 'Margherita' });
    await add(user, 'Margherita');
    open = false;

    await user.click(screen.getByRole('button', { name: 'Place order' }));

    expect(await screen.findByText('This merchant is closed. Pick another merchant to order from.')).toBeVisible();
    expect(screen.queryByRole('button', { name: 'Place order' })).not.toBeInTheDocument();
    expect(screen.queryByRole('region', { name: 'Your order' })).not.toBeInTheDocument();
    expect(screen.getByRole('alert')).toHaveTextContent(
      'This merchant closed while you were ordering. Pick another merchant.',
    );
  });

  it('keeps the menu and the quantities chosen when loading the menu again fails', async () => {
    let menuCalls = 0;
    rememberCustomers([{ id: 5, name: 'Alex Jansen' }], 5);
    serveMerchant(merchant({ id: 1 }), MENU);
    server.use(
      http.get('/api/merchant/v1/merchants/:id/menu', () => {
        menuCalls += 1;
        return menuCalls === 1 ? HttpResponse.json(MENU) : problem(500, 'INTERNAL_ERROR');
      }),
    );
    servePlace(() => problem(422, 'MENU_ITEM_UNKNOWN'));
    const { user } = renderApp('/merchants/1');
    await screen.findByRole('listitem', { name: 'Margherita' });
    await add(user, 'Margherita', 2);

    await user.click(screen.getByRole('button', { name: 'Place order' }));

    expect(await screen.findByRole('alert')).toHaveTextContent(
      'The menu changed while you were ordering. Check your order, then place it again.',
    );
    await waitFor(() => {
      expect(menuCalls).toBe(2);
    });
    expect(within(row('Margherita')).getByText('2')).toBeVisible();
    expect(screen.getByText('Total $21.98')).toBeVisible();
  });

  it('keeps the menu and the quantities chosen when loading the menu again finds no merchant', async () => {
    rememberCustomers([{ id: 5, name: 'Alex Jansen' }], 5);
    serveMerchant(merchant({ id: 1, name: 'Pizza Palace' }), MENU);
    servePlace(() => problem(422, 'MERCHANT_CLOSED'));
    const { user } = renderApp('/merchants/1');
    await screen.findByRole('listitem', { name: 'Margherita' });
    await add(user, 'Margherita', 2);
    serveMerchant(merchant({ id: 2 }), MENU);

    await user.click(screen.getByRole('button', { name: 'Place order' }));

    expect(await screen.findByRole('alert')).toHaveTextContent(
      'This merchant closed while you were ordering. Pick another merchant.',
    );
    expect(screen.getByRole('heading', { level: 1, name: 'Pizza Palace' })).toBeVisible();
    expect(within(row('Margherita')).getByText('2')).toBeVisible();
  });

  it('offers Create customer when order-service does not know the current customer, then comes back to the menu', async () => {
    const placements = servePlace(() => problem(422, 'CUSTOMER_UNKNOWN'), placed);
    serveCreatedCustomer(customer({ id: 7, name: 'Sam Lee' }));
    serveOrder(order({ id: 1042 }), MENU);
    const { user } = await openMenu();
    await add(user, 'Margherita');
    await user.click(screen.getByRole('button', { name: 'Place order' }));

    await user.click(within(await screen.findByRole('alert')).getByRole('link', { name: 'Create customer' }));
    await createCustomer(user, 'Sam Lee');

    expect(await screen.findByRole('heading', { level: 1, name: 'Pizza Palace' })).toBeVisible();
    expect(within(row('Margherita')).getByText('1')).toBeVisible();
    await user.click(screen.getByRole('button', { name: 'Place order' }));
    expect(await screen.findByRole('heading', { level: 1, name: 'Order 1042' })).toBeVisible();
    expect(placements[1]?.body).toMatchObject({ customerId: 7 });
  });

  it('sends a visitor with no customer to create one first, then back to the menu with the quantities chosen', async () => {
    const placements = servePlace();
    serveMerchant(merchant({ id: 1, name: 'Pizza Palace' }), MENU);
    serveCreatedCustomer(customer({ id: 7, name: 'Alex Jansen' }));
    const { user } = renderApp('/merchants/1');
    await screen.findByRole('listitem', { name: 'Margherita' });
    await add(user, 'Margherita');

    await user.click(screen.getByRole('button', { name: 'Place order' }));

    expect(screen.getByRole('heading', { level: 1, name: 'Create customer' })).toBeVisible();
    expect(placements).toEqual([]);
    await createCustomer(user);

    expect(await screen.findByRole('heading', { level: 1, name: 'Pizza Palace' })).toBeVisible();
    expect(window.location.pathname).toBe('/merchants/1');
    expect(await within(row('Margherita')).findByText('1')).toBeVisible();
    expect(screen.getByText('Total $10.99')).toBeVisible();
  });

  it('never offers a placed order again on going back to the menu, after creating a customer on the way', async () => {
    const placements = servePlace(placed);
    serveMerchant(merchant({ id: 1, name: 'Pizza Palace' }), MENU);
    serveCreatedCustomer(customer({ id: 7, name: 'Alex Jansen' }));
    serveOrder(order({ id: 1042 }), MENU);
    const { user } = renderApp('/merchants/1');
    await screen.findByRole('listitem', { name: 'Margherita' });
    await add(user, 'Margherita');
    await user.click(screen.getByRole('button', { name: 'Place order' }));
    await createCustomer(user);
    await within(await screen.findByRole('listitem', { name: 'Margherita' })).findByText('1');
    await user.click(screen.getByRole('button', { name: 'Place order' }));
    expect(await screen.findByRole('heading', { level: 1, name: 'Order 1042' })).toBeVisible();

    await back();

    expect(await screen.findByRole('heading', { level: 1, name: 'Pizza Palace' })).toBeVisible();
    expect(screen.getByText('Total $0.00')).toBeVisible();
    await user.click(screen.getByRole('button', { name: 'Place order' }));
    expect(placements).toHaveLength(1);
  });

  it('never offers a placed order again on going back to the menu', async () => {
    const placements = servePlace(placed);
    serveOrder(order({ id: 1042 }), MENU);
    const { user } = await openMenu();
    await add(user, 'Margherita');
    await user.click(screen.getByRole('button', { name: 'Place order' }));
    expect(await screen.findByRole('heading', { level: 1, name: 'Order 1042' })).toBeVisible();

    await back();

    expect(await screen.findByRole('heading', { level: 1, name: 'Pizza Palace' })).toBeVisible();
    expect(screen.getByText('Total $0.00')).toBeVisible();
    expect(placements).toHaveLength(1);
  });

  it('keeps the quantities chosen when the customer is changed by creating one from the header', async () => {
    const placements = servePlace(() => problem(422, 'CUSTOMER_UNKNOWN'), placed);
    serveCreatedCustomer(customer({ id: 7, name: 'Sam Lee' }));
    serveOrder(order({ id: 1042 }), MENU);
    const { user } = await openMenu();
    await add(user, 'Margherita');
    await user.click(screen.getByRole('button', { name: 'Place order' }));
    await screen.findByRole('alert');

    await user.click(screen.getByRole('button', { name: 'Customer Alex Jansen' }));
    await user.click(within(screen.getByRole('banner')).getByRole('link', { name: 'Create customer' }));
    await createCustomer(user, 'Sam Lee');

    expect(await screen.findByRole('heading', { level: 1, name: 'Pizza Palace' })).toBeVisible();
    expect(within(row('Margherita')).getByText('1')).toBeVisible();
    expect(screen.getByText('Total $10.99')).toBeVisible();
    await user.click(screen.getByRole('button', { name: 'Place order' }));
    expect(await screen.findByRole('heading', { level: 1, name: 'Order 1042' })).toBeVisible();
    expect(placements[1]?.body).toMatchObject({ customerId: 7, lines: [{ menuItemId: 11, quantity: 1 }] });
    expect(placements[1]?.key).not.toBe(placements[0]?.key);
  });

  it('holds the quantities while the order is being placed, so the order placed is the one shown', async () => {
    let release = () => {};
    const held = new Promise<void>((resolve) => {
      release = resolve;
    });
    const placements = servePlace(async () => {
      await held;
      return placed();
    });
    serveOrder(order({ id: 1042 }), MENU);
    const { user } = await openMenu();
    await add(user, 'Margherita');

    await user.click(screen.getByRole('button', { name: 'Place order' }));
    const addPepperoni = screen.getByRole('button', { name: 'Add one Pepperoni' });
    const removeMargherita = screen.getByRole('button', { name: 'Remove one Margherita' });
    expect(addPepperoni).toHaveAttribute('aria-disabled', 'true');
    expect(removeMargherita).toHaveAttribute('aria-disabled', 'true');
    await user.click(addPepperoni);
    await user.click(removeMargherita);

    expect(within(row('Pepperoni')).getByText('0')).toBeVisible();
    expect(within(row('Margherita')).getByText('1')).toBeVisible();
    expect(screen.getByText('Total $10.99')).toBeVisible();
    release();
    expect(await screen.findByRole('heading', { level: 1, name: 'Order 1042' })).toBeVisible();
    expect(placements[0]?.body).toMatchObject({ lines: [{ menuItemId: 11, quantity: 1 }] });
  });

  it('lets the quantities change again after placing fails', async () => {
    servePlace(() => HttpResponse.error());
    const { user } = await openMenu();
    await add(user, 'Margherita');

    await user.click(screen.getByRole('button', { name: 'Place order' }));
    await screen.findByRole('alert');
    await add(user, 'Pepperoni');

    expect(screen.getByText('Total $23.98')).toBeVisible();
  });

  it('holds a quantity at 999, the most order-service accepts', async () => {
    rememberQuantities(1, { 11: 998 });
    const { user } = await openMenu();
    expect(within(row('Margherita')).getByText('998')).toBeVisible();

    await add(user, 'Margherita');

    const addOne = screen.getByRole('button', { name: 'Add one Margherita' });
    expect(within(row('Margherita')).getByText('999')).toBeVisible();
    expect(addOne).toHaveAttribute('aria-disabled', 'true');
    await user.click(addOne);
    expect(within(row('Margherita')).getByText('999')).toBeVisible();
    expect(screen.getByText('Total $10,979.01')).toBeVisible();
  });

  it.each(['/merchants/99', '/merchants/abc', '/merchants/0', '/merchants/1.5'])(
    'shows merchant not found at %s',
    async (path) => {
      serveMerchant(merchant({ id: 1 }), MENU);

      renderApp(path);

      expect(await screen.findByRole('heading', { level: 1, name: 'Merchant not found' })).toBeVisible();
      expect(document.title).toBe('Merchant not found · Dropoff');
      expect(screen.getByRole('link', { name: 'Browse merchants' })).toHaveAttribute('href', '/');
    },
  );

  it('says the menu could not be loaded, and loads it again on request', async () => {
    let calls = 0;
    serveMerchant(merchant({ id: 1, name: 'Pizza Palace' }), MENU);
    server.use(
      http.get('/api/merchant/v1/merchants/:id/menu', () => {
        calls += 1;
        return calls === 1 ? problem(500, 'INTERNAL_ERROR') : HttpResponse.json(MENU);
      }),
    );
    const { user } = renderApp('/merchants/1');

    expect(await screen.findByRole('alert')).toHaveTextContent(
      'The menu could not be loaded; check that the services are running, then reload it.',
    );
    await user.click(screen.getByRole('button', { name: 'Reload menu' }));

    expect(await screen.findByRole('listitem', { name: 'Margherita' })).toBeVisible();
  });
});
