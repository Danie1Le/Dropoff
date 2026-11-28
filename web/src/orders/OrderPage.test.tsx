import { focusManager } from '@tanstack/react-query';
import { act, screen, waitFor, within } from '@testing-library/react';
import { http, HttpResponse } from 'msw/http';
import { afterEach, describe, expect, it } from 'vitest';
import { menuItem, order } from '../test/builders';
import { problem, serveOrder } from '../test/handlers';
import { renderApp } from '../test/renderApp';
import { server } from '../test/server';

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

    expect(await screen.findByText(sentence, { exact: true })).toBeVisible();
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
    expect(screen.getByRole('link', { name: 'Browse merchants' })).toHaveAttribute('href', '/');
  });

  it('shows that the order is loading until it arrives', async () => {
    serveOrder(order({ id: 1042 }));

    renderApp('/orders/1042');

    expect(screen.getByRole('heading', { level: 1, name: 'Order 1042' })).toBeVisible();
    expect(screen.getByRole('status')).toHaveTextContent('Loading order');
    expect(await screen.findByText('Waiting for the merchant')).toBeVisible();
    expect(screen.queryByRole('status')).not.toBeInTheDocument();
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
      expect(screen.queryByRole('status')).not.toBeInTheDocument();
    });

    expect(screen.getByText('Waiting for the merchant')).toBeVisible();
    expect(screen.getByRole('heading', { level: 1, name: 'Order 1042' })).toBeVisible();
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
  });
});
