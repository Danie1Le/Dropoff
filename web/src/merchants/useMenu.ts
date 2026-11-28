import { skipToken, useQuery } from '@tanstack/react-query';
import { merchantApi } from '../api/clients';
import type { components } from '../api/generated/merchant';
import { dataOf } from '../api/request';

/** A menu item as merchant-service lists it. */
export type MenuItem = components['schemas']['MenuItemResponse'];

/** A merchant and every item of its menu, available or not. */
export type Menu = Awaited<ReturnType<typeof loadMenu>>;

async function loadMenu(merchantId: number) {
  const path = { params: { path: { id: merchantId } } };
  const [merchant, items] = await Promise.all([
    dataOf(merchantApi.GET('/merchants/{id}', path)),
    dataOf(merchantApi.GET('/merchants/{id}/menu', path)),
  ]);
  return { merchant, items };
}

/** The query key of a merchant's menu, to load it again when placing an order finds the merchant or menu changed. */
export function menuKey(merchantId: number | null) {
  return ['menu', merchantId];
}

/**
 * A merchant and its whole menu, loaded together: the merchant page shows both, and the order page names its merchant
 * and lines from them. Nothing loads while the merchant id is null (not known yet, or not a valid id).
 */
export function useMenu(merchantId: number | null) {
  return useQuery({
    queryKey: menuKey(merchantId),
    queryFn: merchantId === null ? skipToken : () => loadMenu(merchantId),
    // Names and prices change rarely: moving between a merchant's menu and its orders need not load it each time.
    staleTime: 30_000,
  });
}
