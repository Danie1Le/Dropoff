import { focusManager } from '@tanstack/react-query';
import { act, screen, waitFor, within } from '@testing-library/react';
import { http, HttpResponse } from 'msw/http';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { switchCustomer } from '../customers/customerStore';
import { locationMessage, menuItem, merchant, order, statusMessage } from '../test/builders';
import { FakeStomp } from '../test/fakeStomp';
import { problem, serveMerchant, serveOrder } from '../test/handlers';
import { markerPosition } from '../test/leaflet';
import { renderApp } from '../test/renderApp';
import { server } from '../test/server';
import { rememberCustomers, rememberQuantities } from '../test/storage';

/** The status line: the status in words, which the timeline (an `ol`) may repeat as a step name. */
function findStatusLine(text: string) {
  return screen.findByText(text, { exact: true, ignore: 'ol *, script, style' });
}

const timeline = () => screen.getByRole('list', { name: 'Order status' });
const step = (name: string) => within(timeline()).getByRole('listitem', { name });

// The day the orders below were placed.
beforeEach(() => {
  vi.setSystemTime('2026-11-28T13:00:00Z');
});
afterEach(() => {
  vi.useRealTimers();
});

describe('order page', () => {
  afterEach(() => {
    focusManager.setFocused(undefined);
  });

  it("shows the order from its address: status, lines at the prices ordered, the server's total and the delivery address", async () => {
    serveOrder(
      order({
        id: 1042,
        merchantId: 1,
        status: 'PLACED',
        // The lines keep the prices of when the order was placed; the menu has changed since.
        lines: [
          { menuItemId: 11, quantity: 2, priceCents: 1099 },
          { menuItemId: 12, quantity: 1, priceCents: 1299 },
        ],
        totalCents: 3497,
        deliveryAddress: { address: '500 Congress Ave, Austin', lat: 30.27, lng: -97.74 },
      }),
      [menuItem({ id: 11, name: 'Margherita', priceCents: 1199 }), menuItem({ id: 12, name: 'Pepperoni', priceCents: 1399 })],
    );

    renderApp('/orders/1042');

    expect(screen.getByRole('heading', { level: 1, name: 'Order 1042' })).toBeVisible();
    expect(document.title).toBe('Order 1042 · Dropoff');
    expect(await screen.findByText('Waiting for the merchant')).toBeVisible();
    expect(await screen.findByRole('link', { name: 'Pizza Palace' })).toHaveAttribute('href', '/merchants/1');
    const margherita = screen.getByRole('listitem', { name: '2 × Margherita' });
    expect(within(margherita).getByText('$21.98')).toBeVisible();
    const pepperoni = screen.getByRole('listitem', { name: '1 × Pepperoni' });
    expect(within(pepperoni).getByText('$12.99')).toBeVisible();
    expect(screen.getByText('Total $34.97')).toBeVisible();
    expect(screen.getByText('500 Congress Ave, Austin')).toBeVisible();
  });

  it.each([
    ['PLACED', 'Waiting for the merchant'],
    ['ACCEPTED', 'Merchant accepted'],
    ['PREPARING', 'Being prepared'],
    ['READY', 'Ready, finding a courier'],
    ['PICKED_UP', 'On its way to you'],
    ['DELIVERED', 'Delivered'],
    ['CANCELLED', 'Cancelled'],
  ] as const)('reads status %s as "%s"', async (status, sentence) => {
    serveOrder(order({ id: 1042, status }));

    renderApp('/orders/1042');

    expect(await findStatusLine(sentence)).toBeVisible();
  });

  it('announces the status line politely without making it a second status region', async () => {
    serveOrder(order({ id: 1042, status: 'PLACED' }));
    const { stomp } = renderApp('/orders/1042');
    expect(await findStatusLine('Waiting for the merchant')).toBeVisible();

    stomp.send(statusMessage('ACCEPTED', 'MERCHANT', '2026-11-28T12:01:00Z'));

    const statusLine = await findStatusLine('Merchant accepted');
    expect(statusLine.closest('[aria-live="polite"]')).not.toBeNull();
    expect(screen.getAllByRole('status').map((region) => region.textContent)).toEqual(['Live']);
  });

  it('hides the route strip from assistive technology: its glyphs are named only on the map', async () => {
    serveOrder(order({ id: 1042, status: 'PICKED_UP' }));
    const { stomp } = renderApp('/orders/1042');
    expect(await findStatusLine('On its way to you')).toBeVisible();
    stomp.send(locationMessage());

    const orderMap = screen.getByRole('region', { name: 'Order map' });
    expect(await within(orderMap).findByRole('img', { name: 'Courier' })).toBeInTheDocument();
    expect(await within(orderMap).findByRole('img', { name: 'Merchant' })).toBeInTheDocument();
    for (const name of ['Merchant', 'Courier', 'Delivery address']) {
      expect(screen.getAllByRole('img', { name }).every((glyph) => orderMap.contains(glyph))).toBe(true);
    }
  });

  it('names a line by its menu item id when the menu cannot be loaded', async () => {
    serveOrder(order({ id: 1042, lines: [{ menuItemId: 11, quantity: 2, priceCents: 1099 }] }));
    server.use(http.get('/api/merchant/v1/merchants/:id/menu', () => problem(500, 'INTERNAL_ERROR')));

    renderApp('/orders/1042');

    expect(await screen.findByRole('listitem', { name: '2 × Menu item 11' })).toBeVisible();
  });

  it.each(['/orders/99', '/orders/abc', '/orders/0', '/orders/-1'])('shows order not found at %s', async (path) => {
    serveOrder(order({ id: 1042 }));

    renderApp(path);

    expect(await screen.findByRole('heading', { level: 1, name: 'Order not found' })).toBeVisible();
    expect(document.title).toBe('Order not found · Dropoff');
    expect(screen.getByText(/There is nothing at this address\./)).toBeVisible();
    expect(screen.getByRole('link', { name: 'Browse merchants' })).toHaveAttribute('href', '/');
  });

  it('shows that the order is loading until it arrives', async () => {
    serveOrder(order({ id: 1042 }));
    const stomp = new FakeStomp({ autoConnect: false });

    renderApp('/orders/1042', { stomp });

    expect(screen.getByRole('heading', { level: 1, name: 'Order 1042' })).toBeVisible();
    // Read by screen readers, but not as a second status region beside the Connection indicator.
    expect(screen.getByText('Loading order')).toBeInTheDocument();
    expect(screen.getAllByRole('status').map((region) => region.textContent)).toEqual(['Connecting']);
    stomp.connect();
    expect(await screen.findByText('Waiting for the merchant')).toBeVisible();
    expect(screen.queryByText('Loading order')).not.toBeInTheDocument();
  });

  it('says the order could not be loaded, and loads it again on request', async () => {
    let calls = 0;
    serveOrder(order({ id: 1042 }));
    server.use(
      http.get('/api/order/v1/orders/:id', () => {
        calls += 1;
        return calls === 1 ? HttpResponse.error() : HttpResponse.json(order({ id: 1042 }));
      }),
    );
    const { user } = renderApp('/orders/1042');

    expect(await screen.findByRole('alert')).toHaveTextContent(
      'The order could not be loaded; check that the services are running, then reload it.',
    );
    await user.click(screen.getByRole('button', { name: 'Reload order' }));

    expect(await screen.findByText('Waiting for the merchant')).toBeVisible();
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
  });

  it.each([
    ['no connection', () => HttpResponse.error()],
    ['a server error', () => problem(500, 'INTERNAL_ERROR')],
    ['order not found', () => problem(404, 'ORDER_NOT_FOUND')],
  ])('keeps showing the loaded order when a background reload fails with %s', async (_, failure) => {
    serveOrder(order({ id: 1042 }));
    renderApp('/orders/1042');
    expect(await screen.findByText('Waiting for the merchant')).toBeVisible();
    let reloads = 0;
    server.use(
      http.get('/api/order/v1/orders/:id', () => {
        reloads += 1;
        return failure();
      }),
    );

    // Coming back to the tab refetches the order (TanStack Query's refetch on window focus).
    act(() => {
      focusManager.setFocused(false);
      focusManager.setFocused(true);
    });
    await waitFor(() => {
      expect(reloads).toBe(1);
    });
    await waitFor(() => {
      expect(screen.queryByText('Loading order')).not.toBeInTheDocument();
    });

    expect(screen.getByText('Waiting for the merchant')).toBeVisible();
    expect(screen.getByRole('heading', { level: 1, name: 'Order 1042' })).toBeVisible();
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
  });
});

describe('live tracking on the order page', () => {
  it("subscribes to the order's topic through /ws before it loads the order", async () => {
    const happened: string[] = [];
    serveOrder(order({ id: 1042 }));
    server.use(
      http.get('/api/order/v1/orders/:id', () => {
        happened.push('load the order');
        return HttpResponse.json(order({ id: 1042 }));
      }),
    );
    const stomp = new FakeStomp({ autoConnect: false, onSubscribe: (topic) => happened.push(`subscribe to ${topic}`) });

    renderApp('/orders/1042', { stomp });

    expect(stomp.brokerURL).toBe(`${window.location.origin.replace(/^http/, 'ws')}/ws`);
    expect(screen.getByText('Connecting')).toBeVisible();
    stomp.connect();
    expect(await findStatusLine('Waiting for the merchant')).toBeVisible();
    expect(happened).toEqual(['subscribe to /topic/orders/1042', 'load the order']);
  });

  it('counts a status message that arrives before the order has loaded', async () => {
    serveOrder(order({ id: 1042, status: 'PLACED' }));
    const stomp = new FakeStomp({ autoConnect: false });
    renderApp('/orders/1042', { stomp });

    stomp.connect();
    stomp.send(statusMessage('ACCEPTED', 'MERCHANT', '2026-11-28T12:01:00Z'));

    expect(await findStatusLine('Merchant accepted')).toBeVisible();
    expect(step('Accepted')).toHaveAttribute('aria-current', 'step');
  });

  it('moves the timeline as status messages arrive, each step with its time and actor', async () => {
    serveOrder(order({ id: 1042, status: 'PLACED', createdAt: '2026-11-28T12:00:00Z' }));
    const { stomp } = renderApp('/orders/1042');
    expect(await findStatusLine('Waiting for the merchant')).toBeVisible();
    expect(within(timeline()).getAllByRole('listitem').map((item) => item.getAttribute('aria-current'))).toEqual([
      'step',
      null,
      null,
      null,
      null,
      null,
    ]);

    stomp.send(statusMessage('ACCEPTED', 'MERCHANT', '2026-11-28T12:01:00Z'));
    stomp.send(statusMessage('PREPARING', 'MERCHANT', '2026-11-28T12:02:00Z'));

    expect(await findStatusLine('Being prepared')).toBeVisible();
    expect(within(step('Placed')).getByText('12:00 PM · Customer')).toBeVisible();
    expect(within(step('Accepted')).getByText('12:01 PM · Merchant')).toBeVisible();
    expect(within(step('Preparing')).getByText('12:02 PM · Merchant')).toBeVisible();
    expect(step('Preparing')).toHaveAttribute('aria-current', 'step');
    for (const upcoming of ['Ready', 'Picked up', 'Delivered']) {
      expect(within(step(upcoming)).getByText('Not yet')).toBeInTheDocument();
    }
  });

  it('never moves backwards on a repeated or older status message', async () => {
    serveOrder(order({ id: 1042, status: 'PLACED' }));
    const { stomp } = renderApp('/orders/1042');
    expect(await findStatusLine('Waiting for the merchant')).toBeVisible();

    stomp.send(statusMessage('PREPARING', 'MERCHANT', '2026-11-28T12:02:00Z'));
    stomp.send(statusMessage('ACCEPTED', 'MERCHANT', '2026-11-28T12:01:00Z'));
    stomp.send(statusMessage('PREPARING', 'MERCHANT', '2026-11-28T12:03:00Z'));

    expect(await findStatusLine('Being prepared')).toBeVisible();
    expect(within(timeline()).getAllByRole('listitem')).toHaveLength(6);
    expect(within(step('Preparing')).getByText('12:02 PM · Merchant')).toBeVisible();
    expect(within(step('Accepted')).getByText('Merchant')).toBeVisible();
  });

  it('reads a cancellation by the system as the merchant not accepting in time, and stops live tracking', async () => {
    serveOrder(order({ id: 1042, status: 'PLACED' }));
    const { stomp } = renderApp('/orders/1042');
    expect(await findStatusLine('Waiting for the merchant')).toBeVisible();

    stomp.send(statusMessage('CANCELLED', 'SYSTEM', '2026-11-28T12:05:00Z'));

    expect(await findStatusLine('Cancelled: the merchant did not accept in time')).toBeVisible();
    expect(within(step('Cancelled')).getByText('12:05 PM · System')).toBeVisible();
    expect(within(step('Cancelled')).getByText('The merchant did not accept in time.')).toBeVisible();
    expect(within(timeline()).getAllByRole('listitem')).toHaveLength(2);
    expect(stomp.active).toBe(false);
    expect(screen.queryByText('Live')).not.toBeInTheDocument();
  });

  it('names who cancelled when the customer or the merchant did', async () => {
    serveOrder(order({ id: 1042, status: 'ACCEPTED' }));
    const { stomp } = renderApp('/orders/1042');
    expect(await findStatusLine('Merchant accepted')).toBeVisible();

    stomp.send(statusMessage('CANCELLED', 'CUSTOMER', '2026-11-28T12:05:00Z'));

    expect(await findStatusLine('Cancelled')).toBeVisible();
    expect(within(step('Cancelled')).getByText('12:05 PM · Customer')).toBeVisible();
    expect(within(timeline()).getAllByRole('listitem')).toHaveLength(3);
  });

  it("calls the current customer's own steps \"You\", and another customer's \"Customer\"", async () => {
    rememberCustomers(
      [
        { id: 5, name: 'Ada' },
        { id: 6, name: 'Grace' },
      ],
      5,
    );
    serveOrder(order({ id: 1042, customerId: 5, status: 'PLACED', createdAt: '2026-11-28T12:00:00Z' }));
    const { stomp } = renderApp('/orders/1042');
    expect(await findStatusLine('Waiting for the merchant')).toBeVisible();
    expect(within(step('Placed')).getByText('12:00 PM · You')).toBeVisible();

    stomp.send(statusMessage('CANCELLED', 'CUSTOMER', '2026-11-28T12:05:00Z'));
    expect(await within(timeline()).findByText('12:05 PM · You')).toBeVisible();

    act(() => {
      switchCustomer(6);
    });
    expect(await within(step('Placed')).findByText('12:00 PM · Customer')).toBeVisible();
    expect(within(step('Cancelled')).getByText('12:05 PM · Customer')).toBeVisible();
  });

  it('reads Ready as finding a courier until a courier location arrives', async () => {
    serveOrder(order({ id: 1042, status: 'READY', updatedAt: '2026-11-28T12:09:00Z' }));
    const { stomp } = renderApp('/orders/1042');

    expect(await findStatusLine('Ready, finding a courier')).toBeVisible();
    expect(within(step('Ready')).getByText('Finding a courier')).toBeVisible();
    // The order changed at 12:09 because a courier was assigned or unassigned, not because it became Ready.
    expect(within(step('Ready')).getByText('Merchant')).toBeVisible();
    stomp.send(locationMessage({ courierId: 7 }));

    expect(await findStatusLine('Courier on the way to the merchant')).toBeVisible();
    expect(within(step('Ready')).queryByText('Finding a courier')).not.toBeInTheDocument();
  });

  it('shows whether live tracking is connected, and loads the order again after a reconnect', async () => {
    vi.spyOn(Math, 'random').mockReturnValue(0);
    serveOrder(order({ id: 1042, status: 'PLACED' }));
    const { stomp } = renderApp('/orders/1042');
    expect(await findStatusLine('Waiting for the merchant')).toBeVisible();
    expect(screen.getByRole('status')).toHaveTextContent('Live');

    stomp.drop();
    expect(screen.getByRole('status')).toHaveTextContent('Reconnecting');
    // While the connection was down the merchant accepted and started preparing; no message reached the page.
    serveOrder(order({ id: 1042, status: 'PREPARING', updatedAt: '2026-11-28T12:02:00Z' }));
    stomp.connect();

    // Connected again, but the page still shows the status from before the gap.
    expect(screen.getByRole('status')).toHaveTextContent('Reconnecting');
    expect(await findStatusLine('Being prepared')).toBeVisible();
    await waitFor(() => {
      expect(screen.getByRole('status')).toHaveTextContent('Live');
    });
    expect(stomp.subscriptions).toEqual(['/topic/orders/1042', '/topic/orders/1042']);
  });

  it('still loads the order when live tracking cannot connect, and loads it again once it does', async () => {
    vi.spyOn(Math, 'random').mockReturnValue(0);
    serveOrder(order({ id: 1042, status: 'PLACED' }));
    const stomp = new FakeStomp({ autoConnect: false });
    renderApp('/orders/1042', { stomp });

    stomp.drop();

    expect(await findStatusLine('Waiting for the merchant')).toBeVisible();
    expect(screen.getByRole('status')).toHaveTextContent('Reconnecting');
    // The merchant accepted between that load and the first subscription; no message reached the page.
    serveOrder(order({ id: 1042, status: 'ACCEPTED' }));
    stomp.connect();

    expect(await findStatusLine('Merchant accepted')).toBeVisible();
    await waitFor(() => {
      expect(screen.getByRole('status')).toHaveTextContent('Live');
    });
  });

  it('stops live tracking once the order is delivered', async () => {
    serveOrder(order({ id: 1042, status: 'PICKED_UP' }));
    const { stomp } = renderApp('/orders/1042');
    expect(await findStatusLine('On its way to you')).toBeVisible();
    expect(stomp.active).toBe(true);

    stomp.send(statusMessage('DELIVERED', 'COURIER', '2026-11-28T12:30:00Z'));

    expect(await findStatusLine('Delivered')).toBeVisible();
    expect(within(step('Delivered')).getByText('12:30 PM · Courier')).toBeVisible();
    expect(stomp.active).toBe(false);
    expect(screen.queryByRole('status')).not.toBeInTheDocument();
  });

  it('marks only the current step of a live order', async () => {
    serveOrder(order({ id: 1042, status: 'PICKED_UP' }));
    renderApp('/orders/1042');
    expect(await findStatusLine('On its way to you')).toBeVisible();

    // Its signal ring follows isFinal (liveTracking.test.ts); the colour itself is checked by eye (DESIGN.md, finish gate).
    const current = within(timeline())
      .getAllByRole('listitem')
      .filter((item) => item.getAttribute('aria-current') === 'step');
    expect(current).toEqual([step('Picked up')]);
  });

  it.each([
    ['DELIVERED', 'Delivered'],
    ['CANCELLED', 'Cancelled'],
  ] as const)('marks the last step of a %s order as the current step', async (status, name) => {
    serveOrder(order({ id: 1042, status }));
    renderApp('/orders/1042');
    expect(await screen.findByRole('list', { name: 'Order status' })).toBeVisible();

    expect(step(name)).toHaveAttribute('aria-current', 'step');
  });

  it.each(['DELIVERED', 'CANCELLED'] as const)('stops live tracking when the order loads %s', async (status) => {
    serveOrder(order({ id: 1042, status }));
    const { stomp } = renderApp('/orders/1042');

    expect(await screen.findByRole('list', { name: 'Order status' })).toBeVisible();
    expect(stomp.active).toBe(false);
  });

  it('stops live tracking on leaving the page', async () => {
    serveOrder(order({ id: 1042, merchantId: 1 }));
    const { stomp, user } = renderApp('/orders/1042');
    await user.click(await screen.findByRole('link', { name: 'Pizza Palace' }));

    expect(await screen.findByRole('heading', { level: 1, name: 'Pizza Palace' })).toBeVisible();
    expect(stomp.active).toBe(false);
  });

  it('ignores a message it cannot read', async () => {
    serveOrder(order({ id: 1042, status: 'PLACED' }));
    const { stomp } = renderApp('/orders/1042');
    expect(await findStatusLine('Waiting for the merchant')).toBeVisible();

    stomp.send('not json');
    stomp.send({ type: 'STATUS', orderId: 1042, status: 'LOST', actor: 'MERCHANT', at: '2026-11-28T12:01:00Z' });
    stomp.send({ type: 'STATUS', orderId: 1042, status: 'ACCEPTED' });
    stomp.send({ ...locationMessage(), lat: 'north' });
    stomp.send({ type: 'PING' });
    stomp.send(statusMessage('PREPARING', 'MERCHANT', 'not a time'));
    stomp.send({ ...statusMessage('PREPARING', 'MERCHANT', '2026-11-28T12:02:00Z'), actor: 'ROBOT' });
    stomp.send({ ...statusMessage('PREPARING', 'MERCHANT', '2026-11-28T12:02:00Z'), orderId: '1042' });
    stomp.send({ ...locationMessage(), courierId: '7' });
    stomp.send({ ...locationMessage(), at: 'yesterday' });
    stomp.send(statusMessage('ACCEPTED', 'MERCHANT', '2026-11-28T12:01:00Z'));

    expect(await findStatusLine('Merchant accepted')).toBeVisible();
    expect(screen.getByRole('status')).toHaveTextContent('Live');
  });

  it("ignores a message about another order on this order's topic", async () => {
    serveOrder(order({ id: 1042, status: 'PLACED' }));
    const { stomp } = renderApp('/orders/1042');
    expect(await findStatusLine('Waiting for the merchant')).toBeVisible();

    stomp.send({ ...statusMessage('PREPARING', 'MERCHANT', '2026-11-28T12:02:00Z'), orderId: 999 });
    stomp.send({ ...locationMessage(), orderId: 999 });
    stomp.send(statusMessage('ACCEPTED', 'MERCHANT', '2026-11-28T12:01:00Z'));

    expect(await findStatusLine('Merchant accepted')).toBeVisible();
    expect(within(step('Accepted')).getByText('12:01 PM · Merchant')).toBeVisible();
  });

  it('loads the order without waiting when the first connection stalls, and loads it again once subscribed', async () => {
    vi.spyOn(Math, 'random').mockReturnValue(0);
    vi.useFakeTimers({ shouldAdvanceTime: true });
    try {
      serveOrder(order({ id: 1042, status: 'PLACED' }));
      const stomp = new FakeStomp({ autoConnect: false });
      renderApp('/orders/1042', { stomp });
      expect(screen.getByText('Connecting')).toHaveAttribute('role', 'status');

      act(() => {
        vi.advanceTimersByTime(5000);
      });

      expect(await findStatusLine('Waiting for the merchant')).toBeVisible();
      expect(screen.getByText('Reconnecting')).toHaveAttribute('role', 'status');
      serveOrder(order({ id: 1042, status: 'ACCEPTED' }));
      stomp.connect();

      expect(await findStatusLine('Merchant accepted')).toBeVisible();
      expect(await screen.findByText('Live')).toHaveAttribute('role', 'status');
    } finally {
      vi.useRealTimers();
    }
  });

  it('shows an error banner under the header, not a blank page, when the order cannot be drawn', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => {});
    serveOrder(order({ id: 1042, createdAt: 'not a time' }));
    renderApp('/orders/1042');

    expect(await screen.findByRole('alert')).toHaveTextContent(
      'This page could not be shown. Reload the page to try again.',
    );
    expect(screen.getByRole('button', { name: 'Reload page' })).toBeVisible();
    expect(screen.getByRole('link', { name: 'Your orders' })).toBeVisible();
  });

  it('follows the order its address names after moving to another order', async () => {
    serveOrder(order({ id: 1042, status: 'PLACED' }));
    server.use(
      http.get('/api/order/v1/orders/1043', () => HttpResponse.json(order({ id: 1043, status: 'READY' }))),
    );
    const { stomp } = renderApp('/orders/1042');
    expect(await findStatusLine('Waiting for the merchant')).toBeVisible();
    stomp.send(statusMessage('ACCEPTED', 'MERCHANT', '2026-11-28T12:01:00Z'));

    act(() => {
      window.history.pushState(null, '', '/orders/1043');
      window.dispatchEvent(new PopStateEvent('popstate'));
    });

    expect(await screen.findByRole('heading', { level: 1, name: 'Order 1043' })).toBeVisible();
    expect(await findStatusLine('Ready, finding a courier')).toBeVisible();
    expect(stomp.subscriptions).toEqual(['/topic/orders/1042', '/topic/orders/1043']);
  });
});

describe('courier on the map', () => {
  const orderMap = () => screen.getByRole('region', { name: 'Order map' });
  /** The courier marker, by its accessible name. */
  const findCourier = (name = 'Courier') => within(orderMap()).findByRole('img', { name });
  const COURIER_ASSIGNED = 'Courier assigned; their location shows here once it arrives.';

  it('shows the merchant and the delivery address on an OpenStreetMap map with its credit', async () => {
    serveOrder(order({ id: 1042, status: 'PREPARING', deliveryAddress: { address: 'Home', lat: 30.28, lng: -97.73 } }));
    renderApp('/orders/1042');
    expect(await findStatusLine('Being prepared')).toBeVisible();

    expect(await within(orderMap()).findByRole('img', { name: 'Merchant' })).toBeInTheDocument();
    expect(within(orderMap()).getByRole('img', { name: 'Delivery address' })).toBeInTheDocument();
    expect(within(orderMap()).getByRole('link', { name: 'OpenStreetMap' })).toBeInTheDocument();
    expect(within(orderMap()).queryByRole('img', { name: /Courier/ })).not.toBeInTheDocument();
    expect(screen.getByText('The courier shows on the map once a courier location arrives.')).toBeVisible();
  });

  it('says a picked-up order\'s courier is assigned until its first location arrives after a reload', async () => {
    serveOrder(order({ id: 1042, status: 'PICKED_UP' }));
    const { stomp } = renderApp('/orders/1042');
    expect(await findStatusLine('On its way to you')).toBeVisible();
    expect(screen.getByText(COURIER_ASSIGNED)).toBeVisible();

    stomp.send(locationMessage());

    expect(await screen.findByText('Courier on the map, live.')).toBeVisible();
    expect(screen.queryByText(COURIER_ASSIGNED)).not.toBeInTheDocument();
  });

  it('says a loaded order\'s courier is on the way, but draws it only once a location arrives', async () => {
    // The status wording alone cannot tell a location has reached the page (the e2e waits for the marker for this).
    serveOrder(order({ id: 1042, status: 'READY', courierId: 7 }));
    const { stomp } = renderApp('/orders/1042');
    expect(await findStatusLine('Courier on the way to the merchant')).toBeVisible();
    expect(within(orderMap()).queryByRole('img', { name: /Courier/ })).not.toBeInTheDocument();
    expect(screen.getByText(COURIER_ASSIGNED)).toBeVisible();

    stomp.send(locationMessage({ courierId: 7 }));

    expect(await findCourier()).toBeInTheDocument();
  });

  it('shows the courier on the first courier location and moves it with each later one', async () => {
    serveOrder(order({ id: 1042, status: 'READY' }));
    const { stomp } = renderApp('/orders/1042');
    expect(await findStatusLine('Ready, finding a courier')).toBeVisible();

    stomp.send(locationMessage({ courierId: 7, lat: 30.27, lng: -97.74, at: '2026-11-28T12:10:00Z' }));
    const courier = await findCourier();
    const first = markerPosition(courier);
    expect(screen.getByText('Courier on the map, live.')).toBeVisible();
    expect(screen.queryByText('Finding a courier')).not.toBeInTheDocument();

    stomp.send(locationMessage({ courierId: 7, lat: 30.29, lng: -97.72, at: '2026-11-28T12:10:05Z' }));
    await waitFor(() => {
      expect(markerPosition(courier)).not.toBe(first);
    });
    expect(within(orderMap()).getAllByRole('img', { name: 'Courier' })).toHaveLength(1);
  });

  it('keeps the courier where it is for a location older than the one shown', async () => {
    serveOrder(order({ id: 1042, status: 'PICKED_UP' }));
    const { stomp } = renderApp('/orders/1042');
    expect(await findStatusLine('On its way to you')).toBeVisible();
    stomp.send(locationMessage({ lat: 30.29, at: '2026-11-28T12:10:05Z' }));
    const shown = markerPosition(await findCourier());

    stomp.send(locationMessage({ lat: 30.27, at: '2026-11-28T12:10:00Z' }));

    expect(markerPosition(await findCourier())).toBe(shown);
  });

  it('shows the new courier of a reassignment where it is, not travelling there from the old one', async () => {
    serveOrder(order({ id: 1042, status: 'READY' }));
    const { stomp } = renderApp('/orders/1042');
    expect(await findStatusLine('Ready, finding a courier')).toBeVisible();
    stomp.send(locationMessage({ courierId: 7, lat: 30.27, lng: -97.74, at: '2026-11-28T12:10:00Z' }));
    const oldCourier = await findCourier();
    const before = markerPosition(oldCourier);

    stomp.send(locationMessage({ courierId: 9, lat: 30.25, lng: -97.76, at: '2026-11-28T12:11:00Z' }));

    await waitFor(async () => {
      expect(markerPosition(await findCourier())).not.toBe(before);
    });
    // A new marker: Leaflet glides only a marker it keeps, so reusing the old one would show it crossing the gap.
    expect(await findCourier()).not.toBe(oldCourier);
    expect(oldCourier).not.toBeInTheDocument();
    expect(within(orderMap()).getAllByRole('img', { name: 'Courier' })).toHaveLength(1);
  });

  it('shows the courier as last seen once no location has arrived for 15 s, and live again on the next', async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    try {
      serveOrder(order({ id: 1042, status: 'PICKED_UP' }));
      const { stomp } = renderApp('/orders/1042');
      expect(await findStatusLine('On its way to you')).toBeVisible();
      stomp.send(locationMessage({ at: '2026-11-28T12:10:00Z' }));
      expect(await findCourier()).toBeInTheDocument();

      act(() => {
        vi.advanceTimersByTime(14_000);
      });
      expect(await findCourier()).toBeInTheDocument();

      act(() => {
        vi.advanceTimersByTime(1_000);
      });
      expect(await findCourier('Courier, last seen 15 s ago')).toBeInTheDocument();
      expect(screen.getByText('Courier last seen 15 s ago.')).toBeVisible();

      act(() => {
        vi.advanceTimersByTime(5_000);
      });
      expect(await findCourier('Courier, last seen 20 s ago')).toBeInTheDocument();

      stomp.send(locationMessage({ at: '2026-11-28T12:10:30Z' }));
      expect(await findCourier()).toBeInTheDocument();
      expect(screen.getByText('Courier on the map, live.')).toBeVisible();
    } finally {
      vi.useRealTimers();
    }
  });

  it('takes the courier off the map once the order is delivered', async () => {
    serveOrder(order({ id: 1042, status: 'PICKED_UP' }));
    const { stomp } = renderApp('/orders/1042');
    expect(await findStatusLine('On its way to you')).toBeVisible();
    stomp.send(locationMessage());
    expect(await findCourier()).toBeInTheDocument();

    stomp.send(statusMessage('DELIVERED', 'COURIER', '2026-11-28T12:30:00Z'));

    expect(await findStatusLine('Delivered')).toBeVisible();
    expect(within(orderMap()).queryByRole('img', { name: /Courier/ })).not.toBeInTheDocument();
    expect(within(orderMap()).getByRole('img', { name: 'Delivery address' })).toBeInTheDocument();
  });
});

describe('cancelling an order on the order page', () => {
  const CANCEL = '/api/order/v1/customers/:customerId/orders/:orderId/cancel';
  const cancelOrder = () => screen.getByRole('button', { name: 'Cancel order' });
  const cancelOffered = () => screen.queryByRole('button', { name: 'Cancel order' }) !== null;
  const cancelled = () => HttpResponse.json(order({ id: 1042, status: 'CANCELLED', updatedAt: '2026-11-28T12:05:00Z' }));

  /** Holds each cancel's answer until `answer()` is called, noting each request's path meanwhile. */
  function holdCancel() {
    const paths: string[] = [];
    let release = () => {};
    server.use(
      http.post(CANCEL, async ({ request }) => {
        paths.push(new URL(request.url).pathname);
        await new Promise<void>((resolve) => {
          release = resolve;
        });
        return cancelled();
      }),
    );
    return {
      paths,
      answer: () => {
        release();
      },
    };
  }

  const STARTED_PREPARING = 'The merchant has started preparing this order, so it can no longer be cancelled.';
  const TRY_AGAIN = 'The order could not be cancelled; check that the services are running, then cancel it again.';

  beforeEach(() => {
    rememberCustomers([{ id: 5, name: 'Ada' }], 5);
  });

  it.each([
    ['PLACED', 'Waiting for the merchant', true],
    ['ACCEPTED', 'Merchant accepted', true],
    ['PREPARING', 'Being prepared', false],
    ['READY', 'Ready, finding a courier', false],
    ['PICKED_UP', 'On its way to you', false],
    ['DELIVERED', 'Delivered', false],
    ['CANCELLED', 'Cancelled', false],
  ] as const)('offers Cancel order only while the order is Placed or Accepted: %s', async (status, pill, offered) => {
    serveOrder(order({ id: 1042, customerId: 5, status }));

    renderApp('/orders/1042');

    expect(await findStatusLine(pill)).toBeVisible();
    expect(cancelOffered()).toBe(offered);
  });

  it("offers no Cancel order on another customer's order", async () => {
    rememberCustomers([{ id: 6, name: 'Grace' }], 6);
    serveOrder(order({ id: 1042, customerId: 5, status: 'PLACED' }));

    renderApp('/orders/1042');

    expect(await findStatusLine('Waiting for the merchant')).toBeVisible();
    expect(cancelOffered()).toBe(false);
  });

  it('hides Cancel order once the merchant starts preparing', async () => {
    serveOrder(order({ id: 1042, customerId: 5, status: 'ACCEPTED' }));
    const { stomp } = renderApp('/orders/1042');
    expect(await findStatusLine('Merchant accepted')).toBeVisible();
    expect(cancelOrder()).toBeVisible();

    stomp.send(statusMessage('PREPARING', 'MERCHANT', '2026-11-28T12:02:00Z'));

    expect(await findStatusLine('Being prepared')).toBeVisible();
    expect(cancelOffered()).toBe(false);
  });

  it('cancels the order for the current customer, and shows it as Cancelled', async () => {
    const { paths, answer } = holdCancel();
    serveOrder(order({ id: 1042, customerId: 5, status: 'ACCEPTED' }));
    const { stomp, user } = renderApp('/orders/1042');
    expect(await findStatusLine('Merchant accepted')).toBeVisible();

    await user.click(cancelOrder());
    answer();

    expect(await findStatusLine('Cancelled')).toBeVisible();
    expect(paths).toEqual(['/api/order/v1/customers/5/orders/1042/cancel']);
    expect(within(timeline()).getAllByRole('listitem')).toHaveLength(3);
    expect(cancelOffered()).toBe(false);
    // Still following, for the status message that names who cancelled.
    expect(stomp.active).toBe(true);
  });

  it('moves focus to the order status and announces the cancellation once', async () => {
    const { answer } = holdCancel();
    serveOrder(order({ id: 1042, customerId: 5, status: 'ACCEPTED' }));
    const { user } = renderApp('/orders/1042');
    expect(await findStatusLine('Merchant accepted')).toBeVisible();
    cancelOrder().focus();

    await user.keyboard('{Enter}');
    answer();

    const statusLine = await findStatusLine('Cancelled');
    expect(statusLine.closest('[aria-live="polite"]')).not.toBeNull();
    expect(screen.getByRole('heading', { level: 2, name: 'Order status' })).toHaveFocus();
    // The status line is the one announcement: no other live region says it too.
    const announcing = [...document.querySelectorAll('[aria-live], [role="alert"]')].filter(
      (region) => region.textContent.trim() !== '',
    );
    expect(announcing.map((region) => region.textContent)).toEqual(['Cancelled']);
    expect(screen.queryByText('Order cancelled')).not.toBeInTheDocument();
  });

  // order-service answers 200 with the unchanged order when it is already cancelled, so the answer says nothing about
  // who cancelled it: only a STATUS message does.
  it('names who cancelled from the status message, which arrives before the answer', async () => {
    const { answer } = holdCancel();
    serveOrder(order({ id: 1042, customerId: 5, status: 'PLACED' }));
    const { stomp, user } = renderApp('/orders/1042');
    expect(await findStatusLine('Waiting for the merchant')).toBeVisible();

    await user.click(cancelOrder());
    stomp.send(statusMessage('CANCELLED', 'MERCHANT', '2026-11-28T12:05:00Z'));
    answer();

    expect(await findStatusLine('Cancelled')).toBeVisible();
    await waitFor(() => {
      expect(screen.queryByText('Cancelling order')).not.toBeInTheDocument();
    });
    expect(within(step('Cancelled')).getByText('12:05 PM · Merchant')).toBeVisible();
    expect(within(timeline()).getAllByRole('listitem')).toHaveLength(2);
  });

  it('names the customer, as "You", as the canceller from the status message that arrives after the answer', async () => {
    const { answer } = holdCancel();
    serveOrder(order({ id: 1042, customerId: 5, status: 'PLACED' }));
    const { stomp, user } = renderApp('/orders/1042');
    expect(await findStatusLine('Waiting for the merchant')).toBeVisible();

    await user.click(cancelOrder());
    answer();
    expect(await findStatusLine('Cancelled')).toBeVisible();
    stomp.send(statusMessage('CANCELLED', 'CUSTOMER', '2026-11-28T12:05:00Z'));

    expect(within(step('Cancelled')).getByText('12:05 PM · You')).toBeVisible();
    expect(stomp.active).toBe(false);
  });

  it('stops waiting for the status message 15 s after the answer, naming nobody as the canceller', async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    try {
      const { answer } = holdCancel();
      serveOrder(order({ id: 1042, customerId: 5, status: 'PLACED' }));
      const { stomp, user } = renderApp('/orders/1042');
      expect(await findStatusLine('Waiting for the merchant')).toBeVisible();

      await user.click(cancelOrder());
      answer();
      expect(await findStatusLine('Cancelled')).toBeVisible();

      act(() => {
        vi.advanceTimersByTime(14_000);
      });
      expect(stomp.active).toBe(true);
      act(() => {
        vi.advanceTimersByTime(1_000);
      });

      expect(stomp.active).toBe(false);
      expect(step('Cancelled')).not.toHaveTextContent(/Customer|Merchant|System/);
    } finally {
      vi.useRealTimers();
    }
  });

  it('sends one cancel for a double press', async () => {
    const { paths, answer } = holdCancel();
    serveOrder(order({ id: 1042, customerId: 5, status: 'PLACED' }));
    const { user } = renderApp('/orders/1042');
    expect(await findStatusLine('Waiting for the merchant')).toBeVisible();

    await user.dblClick(cancelOrder());

    expect(screen.getByText('Cancelling order')).toBeVisible();
    // The Connection indicator stays the page's only status region (spec #199, story 23).
    expect(screen.getAllByRole('status')).toHaveLength(1);
    expect(cancelOrder()).toHaveAttribute('aria-disabled', 'true');
    answer();
    expect(await findStatusLine('Cancelled')).toBeVisible();
    expect(paths).toHaveLength(1);
  });

  it('says why when the merchant started preparing first, and loads the order again', async () => {
    server.use(http.post(CANCEL, () => problem(409, 'INVALID_STATUS_TRANSITION')));
    serveOrder(order({ id: 1042, customerId: 5, status: 'ACCEPTED' }));
    const { user } = renderApp('/orders/1042');
    expect(await findStatusLine('Merchant accepted')).toBeVisible();
    // The merchant started preparing; no message has reached the page yet.
    serveOrder(order({ id: 1042, customerId: 5, status: 'PREPARING' }));

    await user.click(cancelOrder());

    expect(await screen.findByText(STARTED_PREPARING)).toHaveAttribute('aria-live', 'polite');
    expect(await findStatusLine('Being prepared')).toBeVisible();
    expect(cancelOffered()).toBe(false);
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
    expect(screen.getByRole('heading', { level: 2, name: 'Order status' })).toHaveFocus();
  });

  it('says the order could not be cancelled when the services cannot be reached, and lets the customer try again', async () => {
    let calls = 0;
    server.use(
      http.post(CANCEL, () => {
        calls += 1;
        return calls === 1 ? HttpResponse.error() : cancelled();
      }),
    );
    serveOrder(order({ id: 1042, customerId: 5, status: 'PLACED' }));
    const { user } = renderApp('/orders/1042');
    expect(await findStatusLine('Waiting for the merchant')).toBeVisible();

    await user.click(cancelOrder());

    expect(await screen.findByRole('alert')).toHaveTextContent(TRY_AGAIN);
    await user.click(cancelOrder());

    expect(await findStatusLine('Cancelled')).toBeVisible();
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
  });

  it('stops asking to cancel again once the order has moved on', async () => {
    server.use(http.post(CANCEL, () => HttpResponse.error()));
    serveOrder(order({ id: 1042, customerId: 5, status: 'PLACED' }));
    const { stomp, user } = renderApp('/orders/1042');
    expect(await findStatusLine('Waiting for the merchant')).toBeVisible();
    await user.click(cancelOrder());
    expect(await screen.findByRole('alert')).toHaveTextContent(TRY_AGAIN);

    stomp.send(statusMessage('ACCEPTED', 'MERCHANT', '2026-11-28T12:01:00Z'));
    stomp.send(statusMessage('PREPARING', 'MERCHANT', '2026-11-28T12:02:00Z'));

    expect(await findStatusLine('Being prepared')).toBeVisible();
    expect(cancelOffered()).toBe(false);
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
  });

  it('stops asking to cancel again once the customer is switched', async () => {
    rememberCustomers(
      [
        { id: 5, name: 'Ada' },
        { id: 6, name: 'Grace' },
      ],
      5,
    );
    server.use(http.post(CANCEL, () => HttpResponse.error()));
    serveOrder(order({ id: 1042, customerId: 5, status: 'PLACED' }));
    const { user } = renderApp('/orders/1042');
    expect(await findStatusLine('Waiting for the merchant')).toBeVisible();
    await user.click(cancelOrder());
    expect(await screen.findByRole('alert')).toHaveTextContent(TRY_AGAIN);

    act(() => {
      switchCustomer(6);
    });

    await waitFor(() => {
      expect(cancelOffered()).toBe(false);
    });
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
  });
});

describe('ordering again from the order page', () => {
  const REPLACES = 'This replaces the menu items you have already chosen from this merchant.';
  const orderAgain = () => screen.findByRole('button', { name: 'Order again' });

  beforeEach(() => {
    rememberCustomers([{ id: 5, name: 'Ada' }], 5);
  });

  it.each(['DELIVERED', 'CANCELLED'] as const)(
    'opens the menu with the quantities of a %s order at current prices, leaving out what cannot be ordered',
    async (status) => {
      const ordered = [
        { menuItemId: 11, quantity: 2, priceCents: 1099 },
        { menuItemId: 12, quantity: 3, priceCents: 1299 },
        { menuItemId: 99, quantity: 1, priceCents: 500 },
      ];
      // Since then the Margherita costs more, the Pepperoni is unavailable and menu item 99 is gone.
      serveOrder(order({ id: 1042, merchantId: 1, customerId: 5, status, lines: ordered }), [
        menuItem({ id: 11, name: 'Margherita', priceCents: 1199 }),
        menuItem({ id: 12, name: 'Pepperoni', available: false }),
      ]);
      const placements: unknown[] = [];
      server.use(
        http.post('/api/order/v1/orders', async ({ request }) => {
          placements.push(await request.json());
          return HttpResponse.json(order({ id: 1043 }), { status: 201 });
        }),
      );
      const { user } = renderApp('/orders/1042');

      await user.click(await orderAgain());

      expect(await screen.findByRole('heading', { level: 1, name: 'Pizza Palace' })).toBeVisible();
      expect(window.location.pathname).toBe('/merchants/1');
      expect(screen.getByText('Total $23.98')).toBeVisible();
      expect(placements).toEqual([]);
      await user.click(screen.getByRole('button', { name: 'Place order' }));
      await waitFor(() => {
        expect(placements).toEqual([{ customerId: 5, merchantId: 1, lines: [{ menuItemId: 11, quantity: 2 }] }]);
      });
    },
  );

  it.each([
    ['is still on its way', 5, 'PICKED_UP', 'On its way to you'],
    ["is another customer's", 6, 'DELIVERED', 'Delivered'],
  ] as const)('is not offered while the order %s', async (_, customerId, status, sentence) => {
    serveOrder(order({ id: 1042, customerId, status }));

    renderApp('/orders/1042');

    expect(await findStatusLine(sentence)).toBeVisible();
    expect(screen.queryByRole('button', { name: 'Order again' })).not.toBeInTheDocument();
  });

  it('is offered as soon as the order is delivered', async () => {
    serveOrder(order({ id: 1042, customerId: 5, status: 'PICKED_UP' }));
    const { stomp } = renderApp('/orders/1042');
    expect(await findStatusLine('On its way to you')).toBeVisible();

    stomp.send(statusMessage('DELIVERED', 'COURIER', '2026-11-28T12:20:00Z'));

    expect(await orderAgain()).toBeVisible();
  });

  it('says beforehand that it replaces the menu items already chosen from that merchant', async () => {
    rememberQuantities(1, { 12: 4 });
    serveOrder(order({ id: 1042, customerId: 5, status: 'DELIVERED' }), [
      menuItem({ id: 11, name: 'Margherita', priceCents: 1099 }),
      menuItem({ id: 12, name: 'Pepperoni', priceCents: 1299 }),
    ]);
    const { user } = renderApp('/orders/1042');

    const button = await orderAgain();
    expect(button).toHaveAccessibleDescription(REPLACES);
    await user.click(button);

    expect(await screen.findByText('Total $21.98')).toBeVisible();
  });

  it('says nothing about replacing when nothing is chosen from that merchant', async () => {
    rememberQuantities(1, { 12: 0 });
    rememberQuantities(2, { 21: 1 });
    serveOrder(order({ id: 1042, merchantId: 1, customerId: 5, status: 'DELIVERED' }));

    renderApp('/orders/1042');

    expect(await orderAgain()).toBeVisible();
    expect(screen.queryByText(REPLACES)).not.toBeInTheDocument();
  });

  it('opens the menu of a merchant that has closed, which says so', async () => {
    serveOrder(order({ id: 1042, merchantId: 1, customerId: 5, status: 'DELIVERED' }));
    serveMerchant(merchant({ id: 1, name: 'Pizza Palace', open: false }));
    const { user } = renderApp('/orders/1042');

    await user.click(await orderAgain());

    expect(await screen.findByText(/This merchant is closed\./)).toBeVisible();
    expect(screen.queryByRole('button', { name: 'Place order' })).not.toBeInTheDocument();
  });
});
