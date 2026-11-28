import createClient from 'openapi-fetch';
import type { components as MerchantComponents, paths as MerchantPaths } from './generated/merchant';
import type { components as OrderComponents, paths as OrderPaths } from './generated/order';

/**
 * Typed client for merchant-service, through the same-origin proxy (ADR-0009): nginx in Compose, Vite in dev.
 * The origin is spelled out because fetch outside a browser (the screen tests) cannot resolve a relative URL.
 */
export const merchantApi = createClient<MerchantPaths>({ baseUrl: `${window.location.origin}/api/merchant/v1` });

/** Typed client for order-service (customers and orders), through the same proxy. */
export const orderApi = createClient<OrderPaths>({ baseUrl: `${window.location.origin}/api/order/v1` });

/** A merchant as merchant-service returns it. */
export type Merchant = MerchantComponents['schemas']['MerchantResponse'];

/** One page of the merchant list. */
export type MerchantPage = MerchantComponents['schemas']['PagedModelMerchantResponse'];

/** A menu item as merchant-service lists it. */
export type MenuItem = MerchantComponents['schemas']['MenuItemResponse'];

/** A customer as order-service returns it. */
export type Customer = OrderComponents['schemas']['CustomerResponse'];

/** An order as order-service returns it. */
export type Order = OrderComponents['schemas']['OrderResponse'];

/** One page of a customer's orders. */
export type OrderPage = OrderComponents['schemas']['PagedModelOrderResponse'];
