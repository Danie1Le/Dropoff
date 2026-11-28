/** How many of each menu item (by id) the customer has chosen on a merchant's menu. */
export type Quantities = Record<number, number>;

/** order-service accepts 1 to 999 of a menu item in one order line. */
export const MAX_QUANTITY = 999;

const keyOf = (merchantId: number) => `dropoff.orderDraft.${String(merchantId)}`;

/**
 * The quantities chosen on a merchant's menu and not placed yet, or none. They are kept for this tab (session storage)
 * so they survive leaving the menu to create or change the customer (#167); placing the order forgets them, so going
 * back to the menu afterwards never offers the placed order again. Stored values that are not whole quantities in
 * range are dropped.
 */
export function savedQuantities(merchantId: number): Quantities {
  try {
    const saved: unknown = JSON.parse(sessionStorage.getItem(keyOf(merchantId)) ?? 'null');
    if (typeof saved !== 'object' || saved === null) return {};
    const quantities: Quantities = {};
    for (const [id, quantity] of Object.entries(saved as Record<string, unknown>)) {
      if (typeof quantity === 'number' && Number.isInteger(quantity) && quantity >= 0 && quantity <= MAX_QUANTITY) {
        quantities[Number(id)] = quantity;
      }
    }
    return quantities;
  } catch {
    return {};
  }
}

/** Keeps the quantities chosen on a merchant's menu (see `savedQuantities`). */
export function saveQuantities(merchantId: number, quantities: Quantities) {
  try {
    sessionStorage.setItem(keyOf(merchantId), JSON.stringify(quantities));
  } catch {
    // Storage blocked or full: the quantities still work on the page, they just do not outlive it.
  }
}

/** Forgets the quantities chosen on a merchant's menu, once they have been placed as an order. */
export function forgetQuantities(merchantId: number) {
  try {
    sessionStorage.removeItem(keyOf(merchantId));
  } catch {
    // Storage blocked: nothing was kept.
  }
}
