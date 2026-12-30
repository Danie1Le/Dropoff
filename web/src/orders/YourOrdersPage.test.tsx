import { act, screen, within } from '@testing-library/react';
import { http, HttpResponse } from 'msw/http';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { merchant, order, orderPage } from '../test/builders';
import { problem, serveMerchants, serveOrder } from '../test/handlers';
import { renderApp } from '../test/renderApp';
import { server } from '../test/server';
import { rememberCustomers } from '../test/storage';

/**
 * Serves customer 5's orders by zero-based page number, checking the page size the screen asks for. Another customer
 * answers 404 CUSTOMER_NOT_FOUND and a page the test did not list answers 500, so a wrong request shows as an error.
 */
function serveOrderPages(pages: Record<number, ReturnType<typeof orderPage>>, customerId = 5) {
  server.use(
    http.get('/api/order/v1/customers/:id/orders', ({ params, request }) => {
      if (Number(params.id) !== customerId) return problem(404, 'CUSTOMER_NOT_FOUND');
      const query = new URL(request.url).searchParams;
      expect(query.get('size')).toBe('20');
      const page = pages[Number(query.get('page'))];
      return page ? HttpResponse.json(page) : problem(500, 'INTERNAL_ERROR');
    }),
  );
}

/** Serves merchants by id (any other id answers 404), counting the requests for each. */
function serveMerchantsById(names: Partial<Record<number, string>>) {
  const requests: Record<number, number> = {};
  server.use(
    http.get('/api/merchant/v1/merchants/:id', ({ params }) => {
      const id = Number(params.id);
      requests[id] = (requests[id] ?? 0) + 1;
      const name = names[id];
      return name ? HttpResponse.json(merchant({ id, name })) : problem(404, 'MERCHANT_NOT_FOUND');
    }),
  );
  return requests;
}

describe('Your orders', () => {
  // The day the orders below were placed.
  beforeEach(() => {
    vi.setSystemTime('2026-11-28T23:00:00Z');
  });
  afterEach(() => {
    vi.useRealTimers();
  });

  it("lists the current customer's orders as order-service returns them, newest first, with status, merchant and total", async () => {
    rememberCustomers(
      [
        { id: 4, name: 'Sam Okafor' },
        { id: 5, name: 'Alex Jansen' },
      ],
      5,
    );
    serveOrderPages({
      0: orderPage([
        order({ id: 1043, merchantId: 2, status: 'PICKED_UP', totalCents: 1299 }),
        order({ id: 1042, merchantId: 1, status: 'DELIVERED', totalCents: 2198 }),
      ]),
    });
    serveMerchantsById({ 1: 'Pizza Palace', 2: 'Taco Stand' });

    renderApp('/orders');

    expect(screen.getByRole('heading', { level: 1, name: 'Your orders' })).toBeVisible();
    expect(document.title).toBe('Your orders · Dropoff');
    const rows = await screen.findAllByRole('listitem');
    expect(rows.map((row) => within(row).getByRole('link').textContent)).toEqual(['Order 1043', 'Order 1042']);
    const newest = screen.getByRole('listitem', { name: 'Order 1043' });
    const older = screen.getByRole('listitem', { name: 'Order 1042' });
    expect(within(newest).getByRole('link', { name: 'Order 1043' })).toHaveAttribute('href', '/orders/1043');
    expect(within(newest).getByText('On its way to you')).toBeVisible();
    expect(await within(newest).findByText('Taco Stand')).toBeVisible();
    expect(within(newest).getByText('$12.99')).toBeVisible();
    expect(within(older).getByRole('link', { name: 'Order 1042' })).toHaveAttribute('href', '/orders/1042');
    expect(within(older).getByText('Delivered')).toBeVisible();
    expect(await within(older).findByText('Pizza Palace')).toBeVisible();
    expect(within(older).getByText('$21.98')).toBeVisible();
  });

  // Vitest runs with TZ=UTC (vite.config.ts), so these instants read the same on every machine.
  it.each([
    ['evening', '2026-11-28T22:35:00Z', '10:35 PM'],
    ['just after midnight', '2026-11-28T00:05:00Z', '12:05 AM'],
    ['another day', '2026-11-21T22:35:00Z', 'Nov 21, 10:35 PM'],
  ])('shows when the order was placed beside its merchant: %s', async (_, createdAt, shown) => {
    rememberCustomers([{ id: 5, name: 'Alex Jansen' }], 5);
    serveOrderPages({ 0: orderPage([order({ id: 1042, merchantId: 1, createdAt })]) });
    serveMerchantsById({ 1: 'Pizza Palace' });

    renderApp('/orders');

    const row = await screen.findByRole('listitem', { name: 'Order 1042' });
    const time = within(row).getByText(shown);
    expect(time).toHaveAttribute('datetime', createdAt);
    expect(await within(row).findByText('Pizza Palace')).toBeVisible();
    // The time stays out of the link, whose name is the order alone.
    expect(within(row).getByRole('link')).toHaveAccessibleName('Order 1042');
  });

  it('leaves the time out when the order has no creation time', async () => {
    rememberCustomers([{ id: 5, name: 'Alex Jansen' }], 5);
    const unstamped = order({ id: 1042, merchantId: 1 });
    delete unstamped.createdAt;
    serveOrderPages({ 0: orderPage([unstamped]) });
    serveMerchantsById({ 1: 'Pizza Palace' });

    renderApp('/orders');

    const row = await screen.findByRole('listitem', { name: 'Order 1042' });
    expect(await within(row).findByText('Pizza Palace')).toBeVisible();
    expect(row.querySelector('time')).toBeNull();
    expect(row).not.toHaveTextContent('·');
  });

  it('loads each merchant named on the page once, however many orders it has', async () => {
    rememberCustomers([{ id: 5, name: 'Alex Jansen' }], 5);
    serveOrderPages({
      0: orderPage([order({ id: 3, merchantId: 1 }), order({ id: 2, merchantId: 1 }), order({ id: 1, merchantId: 1 })]),
    });
    const requests = serveMerchantsById({ 1: 'Pizza Palace' });

    renderApp('/orders');

    expect(await screen.findAllByText('Pizza Palace')).toHaveLength(3);
    expect(requests).toEqual({ 1: 1 });
  });

  it('opens an order without loading its merchant again', async () => {
    rememberCustomers([{ id: 5, name: 'Alex Jansen' }], 5);
    serveOrderPages({ 0: orderPage([order({ id: 1042, merchantId: 1 })]) });
    serveOrder(order({ id: 1042, merchantId: 1 }));
    const requests = serveMerchantsById({ 1: 'Pizza Palace' });
    const { user } = renderApp('/orders');
    expect(await screen.findByText('Pizza Palace')).toBeVisible();

    await user.click(screen.getByRole('link', { name: 'Order 1042' }));

    expect(await screen.findByRole('link', { name: 'Pizza Palace' })).toHaveAttribute('href', '/merchants/1');
    expect(requests).toEqual({ 1: 1 });
  });

  it('names the merchant by its id when the merchant cannot be loaded', async () => {
    rememberCustomers([{ id: 5, name: 'Alex Jansen' }], 5);
    serveOrderPages({ 0: orderPage([order({ id: 1042, merchantId: 9 })]) });
    serveMerchantsById({});

    renderApp('/orders');

    const row = await screen.findByRole('listitem', { name: 'Order 1042' });
    expect(within(row).getByText('Merchant 9')).toBeVisible();
    expect(within(row).getByText('$21.98')).toBeVisible();
  });

  it('pages through the orders, 20 at a time, and moves focus to the heading when the page changes', async () => {
    rememberCustomers([{ id: 5, name: 'Alex Jansen' }], 5);
    serveOrderPages({
      0: orderPage([order({ id: 1042 })], { number: 0, totalElements: 21 }),
      1: orderPage([order({ id: 1001 })], { number: 1, totalElements: 21 }),
    });
    serveMerchantsById({ 1: 'Pizza Palace' });
    const { user } = renderApp('/orders');

    expect(await screen.findByRole('listitem', { name: 'Order 1042' })).toBeVisible();
    expect(screen.getByText('Page 1 of 2')).toBeVisible();
    const pages = screen.getByRole('navigation', { name: 'Order pages' });
    expect(within(pages).queryByRole('link', { name: 'Previous page' })).not.toBeInTheDocument();

    screen.getByRole('link', { name: 'Next page' }).focus();
    await user.keyboard('{Enter}');

    expect(await screen.findByRole('listitem', { name: 'Order 1001' })).toBeVisible();
    expect(screen.queryByRole('listitem', { name: 'Order 1042' })).not.toBeInTheDocument();
    expect(screen.getByText('Page 2 of 2')).toBeVisible();
    expect(window.location.search).toBe('?page=2');
    expect(screen.getByRole('heading', { level: 1, name: 'Your orders' })).toHaveFocus();

    await user.click(screen.getByRole('link', { name: 'Previous page' }));

    expect(await screen.findByRole('listitem', { name: 'Order 1042' })).toBeVisible();
  });

  it('offers the first page when the address names a page past the last', async () => {
    rememberCustomers([{ id: 5, name: 'Alex Jansen' }], 5);
    serveOrderPages({
      0: orderPage([order({ id: 1042 })]),
      4: orderPage([], { number: 4, totalElements: 1 }),
    });
    serveMerchantsById({ 1: 'Pizza Palace' });
    const { user } = renderApp('/orders?page=5');

    expect(await screen.findByText('This page is past the last order.')).toBeVisible();
    await user.click(screen.getByRole('link', { name: 'Go to the first page' }));

    expect(await screen.findByRole('listitem', { name: 'Order 1042' })).toBeVisible();
  });

  it('says so when the customer has no orders yet, and points to the merchants', async () => {
    rememberCustomers([{ id: 5, name: 'Alex Jansen' }], 5);
    serveOrderPages({ 0: orderPage([]) });

    renderApp('/orders');

    expect(await screen.findByText('You have no orders yet.')).toBeVisible();
    expect(screen.getByRole('link', { name: 'Browse merchants' })).toHaveAttribute('href', '/');
    expect(screen.queryByRole('navigation', { name: 'Order pages' })).not.toBeInTheDocument();
  });

  it('asks for a customer when there is none, and comes back here once one is created', async () => {
    const { user } = renderApp('/orders');

    expect(screen.getByText('Create a customer to see their orders.')).toBeVisible();
    await user.click(within(screen.getByRole('main')).getByRole('link', { name: 'Create customer' }));

    expect(window.location.pathname).toBe('/customers/new');
    expect((window.history.state as { usr?: unknown } | null)?.usr).toEqual({ returnTo: '/orders' });
  });

  it('asks for a customer when order-service does not know the current one', async () => {
    rememberCustomers([{ id: 6, name: 'Alex Jansen' }], 6);
    serveOrderPages({ 0: orderPage([order()]) });

    renderApp('/orders');

    expect(await screen.findByText('Dropoff does not know the current customer. Create a customer to see their orders.')).toBeVisible();
    expect(within(screen.getByRole('main')).getByRole('link', { name: 'Create customer' })).toHaveAttribute(
      'href',
      '/customers/new',
    );
  });

  it.each([
    ['a server error', () => problem(500, 'INTERNAL_ERROR')],
    ['a validation error', () => problem(400, 'VALIDATION_FAILED')],
    ['no connection', () => HttpResponse.error()],
  ])('says the orders could not be loaded after %s, and loads them again on request', async (_, failure) => {
    rememberCustomers([{ id: 5, name: 'Alex Jansen' }], 5);
    let calls = 0;
    server.use(
      http.get('/api/order/v1/customers/:id/orders', () => {
        calls += 1;
        return calls === 1 ? failure() : HttpResponse.json(orderPage([order({ id: 1042 })]));
      }),
    );
    serveMerchantsById({ 1: 'Pizza Palace' });
    const { user } = renderApp('/orders');

    expect(await screen.findByRole('alert')).toHaveTextContent(
      'Your orders could not be loaded; check that the services are running, then reload them.',
    );
    await user.click(screen.getByRole('button', { name: 'Reload orders' }));

    expect(await screen.findByRole('listitem', { name: 'Order 1042' })).toBeVisible();
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
  });

  it('shows the orders of the customer switched to', async () => {
    rememberCustomers(
      [
        { id: 4, name: 'Sam Okafor' },
        { id: 5, name: 'Alex Jansen' },
      ],
      4,
    );
    server.use(
      http.get('/api/order/v1/customers/:id/orders', ({ params }) =>
        HttpResponse.json(orderPage([order({ id: Number(params.id) === 4 ? 2001 : 1042 })])),
      ),
    );
    serveMerchantsById({ 1: 'Pizza Palace' });
    const { user } = renderApp('/orders');
    expect(await screen.findByRole('listitem', { name: 'Order 2001' })).toBeVisible();

    await user.click(screen.getByRole('button', { name: 'Customer Sam Okafor' }));
    await user.click(screen.getByRole('button', { name: 'Alex Jansen' }));

    expect(await screen.findByRole('listitem', { name: 'Order 1042' })).toBeVisible();
    expect(screen.queryByRole('listitem', { name: 'Order 2001' })).not.toBeInTheDocument();
  });

  it("never shows the previous customer's orders after a switch, only a loading state until the new customer's arrive", async () => {
    rememberCustomers(
      [
        { id: 4, name: 'Sam Okafor' },
        { id: 5, name: 'Alex Jansen' },
      ],
      4,
    );
    let release: () => void = () => undefined;
    const alexOrdersArrive = new Promise<void>((resolve) => {
      release = resolve;
    });
    server.use(
      http.get('/api/order/v1/customers/:id/orders', async ({ params }) => {
        if (Number(params.id) === 5) await alexOrdersArrive;
        return HttpResponse.json(orderPage([order({ id: Number(params.id) === 4 ? 2001 : 1042 })]));
      }),
    );
    serveMerchantsById({ 1: 'Pizza Palace' });
    const { user } = renderApp('/orders');
    expect(await screen.findByRole('listitem', { name: 'Order 2001' })).toBeVisible();

    await user.click(screen.getByRole('button', { name: 'Customer Sam Okafor' }));
    await user.click(screen.getByRole('button', { name: 'Alex Jansen' }));

    expect(await screen.findByText('Loading orders')).toBeInTheDocument();
    expect(screen.queryByRole('link', { name: 'Order 2001' })).not.toBeInTheDocument();
    release();
    expect(await screen.findByRole('listitem', { name: 'Order 1042' })).toBeVisible();
  });

  it('keeps the orders on screen, marked busy, while the next page of the same customer loads', async () => {
    rememberCustomers([{ id: 5, name: 'Alex Jansen' }], 5);
    let release: () => void = () => undefined;
    const secondPageArrives = new Promise<void>((resolve) => {
      release = resolve;
    });
    server.use(
      http.get('/api/order/v1/customers/:id/orders', async ({ request }) => {
        const first = new URL(request.url).searchParams.get('page') === '0';
        if (!first) await secondPageArrives;
        return HttpResponse.json(
          first
            ? orderPage([order({ id: 1042 })], { number: 0, totalElements: 21 })
            : orderPage([order({ id: 1001 })], { number: 1, totalElements: 21 }),
        );
      }),
    );
    serveMerchantsById({ 1: 'Pizza Palace' });
    const { user } = renderApp('/orders');
    expect(await screen.findByRole('listitem', { name: 'Order 1042' })).toBeVisible();

    await user.click(screen.getByRole('link', { name: 'Next page' }));

    expect(screen.getByRole('listitem', { name: 'Order 1042' })).toBeVisible();
    expect(screen.getByRole('list')).toHaveAttribute('aria-busy', 'true');
    release();
    expect(await screen.findByRole('listitem', { name: 'Order 1001' })).toBeVisible();
  });

  it('words a Ready order by whether a courier has accepted it', async () => {
    rememberCustomers([{ id: 5, name: 'Alex Jansen' }], 5);
    serveOrderPages({
      0: orderPage([
        order({ id: 1043, status: 'READY', courierId: 9 }),
        order({ id: 1042, status: 'READY' }),
      ]),
    });
    serveMerchantsById({ 1: 'Pizza Palace' });

    renderApp('/orders');

    const withCourier = await screen.findByRole('listitem', { name: 'Order 1043' });
    expect(within(withCourier).getByText('Courier on the way to the merchant')).toBeVisible();
    const without = screen.getByRole('listitem', { name: 'Order 1042' });
    expect(within(without).getByText('Ready, finding a courier')).toBeVisible();
  });

  it('opens an order from its row, and is reached from the header', async () => {
    rememberCustomers([{ id: 5, name: 'Alex Jansen' }], 5);
    serveOrderPages({ 0: orderPage([order({ id: 1042 })]) });
    serveOrder(order({ id: 1042 }));
    serveMerchants();
    const { user } = renderApp('/');

    await user.click(within(screen.getByRole('navigation', { name: 'Main' })).getByRole('link', { name: 'Your orders' }));
    await user.click(await screen.findByRole('link', { name: 'Order 1042' }));

    expect(await screen.findByRole('heading', { level: 1, name: 'Order 1042' })).toBeVisible();
    expect(window.location.pathname).toBe('/orders/1042');
  });
});

describe('Your orders while an order is on its way', () => {
  beforeEach(() => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
  });
  afterEach(() => {
    vi.useRealTimers();
  });

  it('follows the orders by itself until every one is Delivered or Cancelled', async () => {
    rememberCustomers([{ id: 5, name: 'Alex Jansen' }], 5);
    const cancelled = order({ id: 1041, status: 'CANCELLED' });
    const answers = [
      () => HttpResponse.json(orderPage([order({ id: 1042, status: 'PLACED' }), cancelled])),
      () => problem(500, 'INTERNAL_ERROR'),
      () => HttpResponse.json(orderPage([order({ id: 1042, status: 'DELIVERED' }), cancelled])),
    ];
    let calls = 0;
    server.use(
      http.get('/api/order/v1/customers/:id/orders', () => {
        calls += 1;
        return answers[calls - 1]?.() ?? problem(500, 'INTERNAL_ERROR');
      }),
    );
    serveMerchantsById({ 1: 'Pizza Palace' });
    const pass = (ms: number) => act(() => vi.advanceTimersByTimeAsync(ms));
    renderApp('/orders');
    expect(await screen.findByText('Waiting for the merchant')).toBeVisible();

    // A failed load keeps the list as it is, with no loading or error state, and the next one still comes.
    await pass(3_000);
    await vi.waitFor(() => {
      expect(calls).toBe(2);
    });
    expect(screen.getByText('Waiting for the merchant')).toBeVisible();
    expect(screen.getByRole('list')).toHaveAttribute('aria-busy', 'false');
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();

    await pass(3_000);
    expect(await screen.findByText('Delivered')).toBeVisible();

    await pass(30_000);
    expect(calls).toBe(3);
  });

  it('stops, and asks for a customer, once order-service no longer knows the current one', async () => {
    rememberCustomers([{ id: 5, name: 'Alex Jansen' }], 5);
    let calls = 0;
    server.use(
      http.get('/api/order/v1/customers/:id/orders', () => {
        calls += 1;
        return calls === 1
          ? HttpResponse.json(orderPage([order({ id: 1042, status: 'PLACED' })]))
          : problem(404, 'CUSTOMER_NOT_FOUND');
      }),
    );
    serveMerchantsById({ 1: 'Pizza Palace' });
    renderApp('/orders');
    expect(await screen.findByText('Waiting for the merchant')).toBeVisible();

    await act(() => vi.advanceTimersByTimeAsync(3_000));

    expect(await screen.findByText(/^Dropoff does not know the current customer\./)).toBeVisible();
    expect(screen.queryByRole('listitem', { name: 'Order 1042' })).not.toBeInTheDocument();
    await act(() => vi.advanceTimersByTimeAsync(30_000));
    expect(calls).toBe(2);
  });
});
