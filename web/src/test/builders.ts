import type { components } from '../api/generated/merchant';

type Merchant = components['schemas']['MerchantResponse'];
type MerchantPage = components['schemas']['PagedModelMerchantResponse'];

/** A merchant as merchant-service returns it; pass only the fields a test cares about. */
export function merchant(overrides: Partial<Merchant> = {}): Merchant {
  return {
    id: 1,
    name: 'Pizza Palace',
    address: '100 Congress Ave, Austin',
    lat: 30.2672,
    lng: -97.7431,
    open: true,
    ...overrides,
  };
}

/** One page of a paged list, with the page metadata Spring's PagedModel adds. */
export function merchantPage(
  content: Merchant[],
  { number = 0, size = 12, totalElements = content.length }: { number?: number; size?: number; totalElements?: number } = {},
): MerchantPage {
  return { content, page: { number, size, totalElements, totalPages: Math.ceil(totalElements / size) } };
}
