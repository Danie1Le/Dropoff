/**
 * Puts customers in local storage as if they had been created in this browser earlier, `currentId` being the one
 * the app acts as. Uses the stored format directly, because that format outlives any one version of the app.
 */
export function rememberCustomers(customers: { id: number; name: string; address?: string }[], currentId: number) {
  localStorage.setItem('dropoff.customers', JSON.stringify({ customers, currentId }));
}

/**
 * Puts quantities chosen on a merchant's menu in session storage, as if chosen earlier in this tab and not placed yet.
 * Uses the stored format directly, like `rememberCustomers`.
 */
export function rememberQuantities(merchantId: number, quantities: Record<number, number>) {
  sessionStorage.setItem(`dropoff.orderDraft.${String(merchantId)}`, JSON.stringify({ quantities }));
}
