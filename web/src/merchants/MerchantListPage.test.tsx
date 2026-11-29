import { focusManager } from '@tanstack/react-query';
import { act, screen, waitFor, within } from '@testing-library/react';
import { http, HttpResponse } from 'msw/http';
import { afterEach, describe, expect, it } from 'vitest';
import { merchant, merchantPage } from '../test/builders';
import { renderApp } from '../test/renderApp';
import { server } from '../test/server';

const MERCHANTS = '/api/merchant/v1/merchants';

/**
 * Serves the merchant list by zero-based page number, checking the page size the screen asks for. A page the test
 * did not list answers 500, so a request for the wrong page shows as the error state.
 */
function serveMerchantPages(pages: Record<number, ReturnType<typeof merchantPage>>) {
  server.use(
    http.get(MERCHANTS, ({ request }) => {
      const query = new URL(request.url).searchParams;
      expect(query.get('size')).toBe('12');
      const page = pages[Number(query.get('page'))];
      return page ? HttpResponse.json(page) : HttpResponse.json({ code: 'INTERNAL_ERROR' }, { status: 500 });
    }),
  );
}

/**
 * Serves the merchant list so that the first request gets `first` and every later one gets `afterwards` (by default
 * one merchant, Pizza Palace): a failure or an empty list, then the screen's "Reload merchants".
 */
function serveMerchantsAfter(
  first: () => Response,
  afterwards: () => Response | Promise<Response> = () => HttpResponse.json(merchantPage([merchant({ name: 'Pizza Palace' })])),
) {
  let calls = 0;
  server.use(
    http.get(MERCHANTS, () => {
      calls += 1;
      return calls === 1 ? first() : afterwards();
    }),
  );
}

/** A reload that answers with one merchant only after `release()`, counting the requests it received. */
function heldReload() {
  let release = () => {};
  const gate = new Promise<void>((resolve) => {
    release = resolve;
  });
  let requests = 0;
  return {
    release: () => {
      release();
    },
    requests: () => requests,
    respond: async () => {
      requests += 1;
      await gate;
      return HttpResponse.json(merchantPage([merchant({ name: 'Pizza Palace' })]));
    },
  };
}

describe('merchant list', () => {
  afterEach(() => {
    focusManager.setFocused(undefined);
  });

  it('shows each merchant with its address and whether it is open', async () => {
    serveMerchantPages({
      0: merchantPage([
        merchant({ id: 1, name: 'Pizza Palace', address: '100 Congress Ave, Austin', open: true }),
        merchant({ id: 2, name: 'Taco Stand', address: '200 Lamar Blvd, Austin', open: false }),
      ]),
    });

    renderApp('/');

    const pizza = await screen.findByRole('listitem', { name: 'Pizza Palace' });
    expect(within(pizza).getByText('100 Congress Ave, Austin')).toBeVisible();
    expect(within(pizza).getByText('Open')).toBeVisible();
    const taco = screen.getByRole('listitem', { name: 'Taco Stand' });
    expect(within(taco).getByText('200 Lamar Blvd, Austin')).toBeVisible();
    expect(within(taco).getByText('Closed')).toBeVisible();
    expect(screen.getByRole('heading', { level: 1, name: 'Merchants' })).toBeVisible();
    expect(document.title).toBe('Merchants · Dropoff');
  });

  it('shows each merchant as a row: the name as the heading and link, then the address and state as separate text', async () => {
    serveMerchantPages({
      0: merchantPage([merchant({ id: 7, name: 'Pizza Palace', address: '100 Congress Ave, Austin', open: true })]),
    });

    renderApp('/');

    const row = await screen.findByRole('listitem', { name: 'Pizza Palace' });
    const heading = within(row).getByRole('heading', { level: 2 });
    expect(heading).toHaveTextContent(/^Pizza Palace$/);
    expect(within(heading).getByRole('link', { name: 'Pizza Palace' })).toHaveAttribute('href', '/merchants/7');
    // Address and state are their own text, with the dot between them out of the accessibility tree.
    const address = within(row).getByText('100 Congress Ave, Austin', { exact: true });
    const state = within(row).getByText('Open', { exact: true });
    expect(address.parentElement).toBe(state.parentElement);
    expect(within(row).getByText('·')).toHaveAttribute('aria-hidden', 'true');
    expect(address.parentElement).toHaveTextContent('100 Congress Ave, Austin · Open');
  });

  it('shows a closed merchant in ink-2 throughout, still linking to its page', async () => {
    serveMerchantPages({
      0: merchantPage([
        merchant({ id: 1, name: 'Pizza Palace', open: true }),
        merchant({ id: 2, name: 'Taco Stand', open: false }),
      ]),
    });

    renderApp('/');

    const closed = await screen.findByRole('listitem', { name: 'Taco Stand' });
    expect(within(closed).getByRole('link', { name: 'Taco Stand' })).toHaveAttribute('href', '/merchants/2');
    expect(within(closed).getByRole('link', { name: 'Taco Stand' })).toHaveClass('text-ink-2');
    expect(within(screen.getByRole('listitem', { name: 'Pizza Palace' })).getByRole('link')).not.toHaveClass(
      'text-ink-2',
    );
  });

  it.each([
    [1, [1]],
    [2, [1, 1]],
    [5, [3, 2]],
    [12, [6, 6]],
  ])('lays %i merchants out as grouped lists of %j rows, in the order served', async (count, perList) => {
    const merchants = Array.from({ length: count }, (_, i) => merchant({ id: i + 1, name: `Place ${String(i + 1)}` }));
    serveMerchantPages({ 0: merchantPage(merchants) });

    renderApp('/');

    await screen.findByRole('listitem', { name: 'Place 1' });
    const lists = within(screen.getByRole('main')).getAllByRole('list');
    expect(lists.map((list) => within(list).getAllByRole('listitem').length)).toEqual(perList);
    expect(screen.getAllByRole('listitem').map((row) => within(row).getByRole('heading').textContent)).toEqual(
      merchants.map((m) => m.name),
    );
  });

  it('pages through the merchants, 12 at a time', async () => {
    serveMerchantPages({
      0: merchantPage([merchant({ id: 1, name: 'Pizza Palace' })], { number: 0, totalElements: 13 }),
      1: merchantPage([merchant({ id: 13, name: 'Taco Stand' })], { number: 1, totalElements: 13 }),
    });

    const { user } = renderApp('/');

    expect(await screen.findByRole('listitem', { name: 'Pizza Palace' })).toBeVisible();
    expect(screen.getByText('Page 1 of 2')).toBeVisible();
    expect(screen.queryByRole('link', { name: 'Previous page' })).not.toBeInTheDocument();

    await user.click(screen.getByRole('link', { name: 'Next page' }));

    expect(await screen.findByRole('listitem', { name: 'Taco Stand' })).toBeVisible();
    expect(screen.queryByRole('listitem', { name: 'Pizza Palace' })).not.toBeInTheDocument();
    expect(screen.getByText('Page 2 of 2')).toBeVisible();
    expect(window.location.search).toBe('?page=2');
    expect(screen.queryByRole('link', { name: 'Next page' })).not.toBeInTheDocument();

    await user.click(screen.getByRole('link', { name: 'Previous page' }));

    expect(await screen.findByRole('listitem', { name: 'Pizza Palace' })).toBeVisible();
  });

  it('opens the page named in the address', async () => {
    serveMerchantPages({ 2: merchantPage([merchant({ name: 'Noodle Bar' })], { number: 2, totalElements: 30 }) });

    renderApp('/?page=3');

    expect(await screen.findByRole('listitem', { name: 'Noodle Bar' })).toBeVisible();
    expect(screen.getByText('Page 3 of 3')).toBeVisible();
  });

  it.each(['0', '-1', 'abc', '1.5', '99999999999'])('treats page=%s in the address as the first page', async (page) => {
    serveMerchantPages({ 0: merchantPage([merchant({ name: 'Pizza Palace' })]) });

    renderApp(`/?page=${page}`);

    expect(await screen.findByRole('listitem', { name: 'Pizza Palace' })).toBeVisible();
  });

  it('shows that merchants are loading until they arrive', async () => {
    serveMerchantPages({ 0: merchantPage([merchant({ name: 'Pizza Palace' })]) });

    renderApp('/');

    expect(screen.getByRole('status')).toHaveTextContent('Loading merchants');
    expect(await screen.findByRole('listitem', { name: 'Pizza Palace' })).toBeVisible();
    expect(screen.queryByRole('status')).not.toBeInTheDocument();
  });

  it('shows placeholder rows in the list shape that pulse only when motion is allowed', () => {
    serveMerchantPages({ 0: merchantPage([merchant({ name: 'Pizza Palace' })]) });

    renderApp('/');

    const placeholders = within(screen.getByRole('main')).getAllByRole('listitem', { hidden: true });
    expect(placeholders).toHaveLength(6);
    for (const row of placeholders) {
      expect(row).toHaveClass('min-h-16', 'motion-safe:animate-pulse');
      expect(row).not.toHaveClass('animate-pulse');
    }
  });

  it.each([
    ['a server error', () => HttpResponse.json({ code: 'INTERNAL_ERROR' }, { status: 500 })],
    ['a validation error', () => HttpResponse.json({ code: 'VALIDATION_FAILED' }, { status: 400 })],
    ['no connection', () => HttpResponse.error()],
  ])('says the merchants could not be loaded after %s, and loads them again on request', async (_, failure) => {
    serveMerchantsAfter(failure);

    const { user } = renderApp('/');

    expect(await screen.findByRole('alert')).toHaveTextContent(
      'Merchants could not be loaded; check that the services are running, then reload them.',
    );
    expect(screen.queryByRole('navigation', { name: 'Merchant pages' })).not.toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: 'Reload merchants' }));

    expect(await screen.findByRole('listitem', { name: 'Pizza Palace' })).toBeVisible();
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
  });

  it('says so when there are no merchants yet, and loads them again on request', async () => {
    serveMerchantsAfter(() => HttpResponse.json(merchantPage([])));

    const { user } = renderApp('/');

    expect(await screen.findByText('There are no merchants yet.')).toBeVisible();
    expect(screen.queryByRole('navigation', { name: 'Merchant pages' })).not.toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: 'Reload merchants' }));

    expect(await screen.findByRole('listitem', { name: 'Pizza Palace' })).toBeVisible();
  });

  it('shows that merchants are loading again after "Reload merchants" in the error banner', async () => {
    const reload = heldReload();
    serveMerchantsAfter(() => HttpResponse.json({ code: 'INTERNAL_ERROR' }, { status: 500 }), reload.respond);
    const { user } = renderApp('/');

    await user.click(await screen.findByRole('button', { name: 'Reload merchants' }));

    expect(await screen.findByRole('status')).toHaveTextContent('Loading merchants');
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
    reload.release();
    expect(await screen.findByRole('listitem', { name: 'Pizza Palace' })).toBeVisible();
  });

  it('shows that merchants are loading again, once, after "Reload merchants" in the empty state', async () => {
    const reload = heldReload();
    serveMerchantsAfter(() => HttpResponse.json(merchantPage([])), reload.respond);
    const { user } = renderApp('/');

    await user.click(await screen.findByRole('button', { name: 'Reload merchants' }));

    expect(await screen.findByRole('status')).toHaveTextContent('Loading merchants');
    const button = screen.getByRole('button', { name: 'Reload merchants' });
    expect(button).toHaveAttribute('aria-disabled', 'true');
    await user.click(button);
    reload.release();
    expect(await screen.findByRole('listitem', { name: 'Pizza Palace' })).toBeVisible();
    expect(reload.requests()).toBe(1);
  });

  it('moves focus to the heading when the page changes, so a paging link that disappears does not lose it', async () => {
    serveMerchantPages({
      0: merchantPage([merchant({ id: 1, name: 'Pizza Palace' })], { number: 0, totalElements: 13 }),
      1: merchantPage([merchant({ id: 13, name: 'Taco Stand' })], { number: 1, totalElements: 13 }),
    });
    const { user } = renderApp('/');
    await screen.findByRole('listitem', { name: 'Pizza Palace' });
    const heading = screen.getByRole('heading', { level: 1, name: 'Merchants' });
    expect(heading).not.toHaveFocus();

    // On page 1 of 2 the "Next page" link is the one that disappears once page 2 arrives.
    screen.getByRole('link', { name: 'Next page' }).focus();
    await user.keyboard('{Enter}');

    expect(await screen.findByRole('listitem', { name: 'Taco Stand' })).toBeVisible();
    expect(heading).toHaveFocus();

    screen.getByRole('link', { name: 'Previous page' }).focus();
    await user.keyboard('{Enter}');

    expect(await screen.findByRole('listitem', { name: 'Pizza Palace' })).toBeVisible();
    expect(heading).toHaveFocus();
  });

  it('offers the first page when the address names a page past the last', async () => {
    serveMerchantPages({
      0: merchantPage([merchant({ name: 'Pizza Palace' })], { totalElements: 3 }),
      8: merchantPage([], { number: 8, totalElements: 3 }),
    });

    const { user } = renderApp('/?page=9');

    expect(await screen.findByText('This page is past the last merchant.')).toBeVisible();
    await user.click(screen.getByRole('link', { name: 'Go to the first page' }));

    expect(await screen.findByRole('listitem', { name: 'Pizza Palace' })).toBeVisible();
  });

  it('keeps showing the merchants when loading them again in the background fails', async () => {
    let calls = 0;
    serveMerchantsAfter(
      () => HttpResponse.json(merchantPage([merchant({ name: 'Pizza Palace' })])),
      () => {
        calls += 1;
        return HttpResponse.json({ code: 'INTERNAL_ERROR' }, { status: 500 });
      },
    );
    renderApp('/');
    expect(await screen.findByRole('listitem', { name: 'Pizza Palace' })).toBeVisible();

    // Coming back to the tab loads the list again (TanStack Query's refetch on window focus).
    act(() => {
      focusManager.setFocused(false);
      focusManager.setFocused(true);
    });
    await waitFor(() => {
      expect(calls).toBe(1);
    });
    // Let the failed answer reach the screen.
    await act(() => new Promise((resolve) => setTimeout(resolve, 50)));

    expect(screen.getByRole('listitem', { name: 'Pizza Palace' })).toBeVisible();
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
  });
});
