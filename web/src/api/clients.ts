import createClient from 'openapi-fetch';
import type { paths as MerchantPaths } from './generated/merchant';

/**
 * Typed client for merchant-service, through the same-origin proxy (ADR-0009): nginx in Compose, Vite in dev.
 * The origin is spelled out because fetch outside a browser (the screen tests) cannot resolve a relative URL.
 */
export const merchantApi = createClient<MerchantPaths>({ baseUrl: `${window.location.origin}/api/merchant/v1` });
