import { screen, within } from '@testing-library/react';
import { http, HttpResponse } from 'msw/http';
import { describe, expect, it } from 'vitest';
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

describe('merchant list', () => {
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

  it.each([
    ['a server error', () => HttpResponse.json({ code: 'INTERNAL_ERROR' }, { status: 500 })],
    ['a validation error', () => HttpResponse.json({ code: 'VALIDATION_FAILED' }, { status: 400 })],
    ['no connection', () => HttpResponse.error()],
  ])('says the merchants could not be loaded after %s, and loads them again on request', async (_, failure) => {
    let calls = 0;
    server.use(
      http.get(MERCHANTS, () => {
        calls += 1;
        return calls === 1 ? failure() : HttpResponse.json(merchantPage([merchant({ name: 'Pizza Palace' })]));
      }),
    );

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
    let calls = 0;
    server.use(
      http.get(MERCHANTS, () => {
        calls += 1;
        return HttpResponse.json(merchantPage(calls === 1 ? [] : [merchant({ name: 'Pizza Palace' })]));
      }),
    );

    const { user } = renderApp('/');

    expect(await screen.findByText('There are no merchants yet.')).toBeVisible();
    expect(screen.queryByRole('navigation', { name: 'Merchant pages' })).not.toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: 'Reload merchants' }));

    expect(await screen.findByRole('listitem', { name: 'Pizza Palace' })).toBeVisible();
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
});
