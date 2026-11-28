import { queryOptions, skipToken, useQuery, useQueryClient, type QueryClient } from '@tanstack/react-query';
import { merchantApi } from '../api/clients';
import { dataOf } from '../api/request';

/** A merchant and every item of its menu, available or not. */
export type Menu = Awaited<ReturnType<typeof loadMenu>>;

/** How long a loaded merchant or menu counts as fresh (ms): names and prices change rarely. */
const FRESH_FOR_MS = 30_000;

/**
 * One merchant loaded over REST, under one query key wherever it is shown (a merchant's menu, Your orders), so moving
 * between screens need not load it again. Its menu is cached under the same key prefix: invalidating this key loads the
 * merchant and its menu again.
 */
export function merchantQuery(merchantId: number) {
  return queryOptions({
    queryKey: ['merchant', merchantId],
    queryFn: () => dataOf(merchantApi.GET('/merchants/{id}', { params: { path: { id: merchantId } } })),
    staleTime: FRESH_FOR_MS,
  });
}

async function loadMenu(queryClient: QueryClient, merchantId: number) {
  const [merchant, items] = await Promise.all([
    queryClient.fetchQuery(merchantQuery(merchantId)),
    dataOf(merchantApi.GET('/merchants/{id}/menu', { params: { path: { id: merchantId } } })),
  ]);
  return { merchant, items };
}

/**
 * A merchant and its whole menu, loaded together: the merchant page shows both, and the order page names its merchant
 * and lines from them. Nothing loads while the merchant id is null (not known yet, or not a valid id).
 */
export function useMenu(merchantId: number | null) {
  const queryClient = useQueryClient();
  return useQuery({
    queryKey: ['merchant', merchantId, 'menu'],
    queryFn: merchantId === null ? skipToken : () => loadMenu(queryClient, merchantId),
    staleTime: FRESH_FOR_MS,
  });
}
