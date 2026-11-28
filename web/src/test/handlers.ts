import { http, HttpResponse } from 'msw/http';
import type { components as MerchantComponents } from '../api/generated/merchant';
import type { components as OrderComponents } from '../api/generated/order';
import { merchant, menuItem, order } from './builders';
import { server } from './server';

type Merchant = MerchantComponents['schemas']['MerchantResponse'];
type MenuItem = MerchantComponents['schemas']['MenuItemResponse'];
type Order = OrderComponents['schemas']['OrderResponse'];

/** A Problem Details response as the services send one: the status and the `code` the app reads. */
export function problem(status: number, code: string) {
  return HttpResponse.json(
    { type: 'about:blank', title: 'Error', status, detail: `Failed with ${code}.`, code },
    { status, headers: { 'Content-Type': 'application/problem+json' } },
  );
}

/**
 * Serves one merchant and its menu, as the merchant page and the order page load them. Any other merchant id answers
 * 404 MERCHANT_NOT_FOUND.
 */
export function serveMerchant(served: Merchant = merchant(), menu: MenuItem[] = [menuItem()]) {
  const known = (id: unknown) => Number(id) === served.id;
  server.use(
    http.get('/api/merchant/v1/merchants/:id', ({ params }) =>
      known(params.id) ? HttpResponse.json(served) : problem(404, 'MERCHANT_NOT_FOUND'),
    ),
    http.get('/api/merchant/v1/merchants/:id/menu', ({ params }) =>
      known(params.id) ? HttpResponse.json(menu) : problem(404, 'MERCHANT_NOT_FOUND'),
    ),
  );
}

/** Serves one order by id, and its merchant with the menu the order was placed from. Any other id answers 404 ORDER_NOT_FOUND. */
export function serveOrder(served: Order = order(), menu: MenuItem[] = [menuItem()]) {
  serveMerchant(merchant({ id: served.merchantId ?? 1 }), menu);
  server.use(
    http.get('/api/order/v1/orders/:id', ({ params }) =>
      Number(params.id) === served.id ? HttpResponse.json(served) : problem(404, 'ORDER_NOT_FOUND'),
    ),
  );
}
