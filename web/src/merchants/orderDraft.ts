/** How many of each menu item (by id) the customer has chosen on a merchant's menu. */
export type Quantities = Record<number, number>;

/** The last attempt to place an order: its body (as JSON text) and the Idempotency-Key it was sent with. */
export interface Attempt {
  body: string;
  key: string;
}

/** order-service accepts 1 to 999 of a menu item in one order line. */
export const MAX_QUANTITY = 999;

interface Draft {
  quantities: Quantities;
  attempt: Attempt | null;
}

const keyOf = (merchantId: number) => `dropoff.orderDraft.${String(merchantId)}`;

/**
 * The order being put together on a merchant's menu and not placed yet: the quantities chosen and the last attempt to
 * place it. It is kept for this tab (session storage) so it survives leaving the menu to create or change the customer
 * and a reload (#167); with the attempt kept too, placing the same order again after a lost answer reuses its key and
 * order-service makes one order. Placing it forgets the whole draft, so going back to the menu never offers the
 * placed order again. Anything stored that this app would not have written reads as nothing chosen and no attempt.
 */
function read(merchantId: number): Draft {
  try {
    const saved = JSON.parse(sessionStorage.getItem(keyOf(merchantId)) ?? 'null') as {
      quantities?: unknown;
      attempt?: unknown;
    } | null;
    return { quantities: quantitiesIn(saved?.quantities), attempt: isAttempt(saved?.attempt) ? saved.attempt : null };
  } catch {
    return { quantities: {}, attempt: null };
  }
}

/** The whole quantities in range (0 to MAX_QUANTITY) of a stored value; the rest is dropped. */
function quantitiesIn(saved: unknown): Quantities {
  const quantities: Quantities = {};
  if (typeof saved !== 'object' || saved === null) return quantities;
  for (const [id, quantity] of Object.entries(saved as Record<string, unknown>)) {
    if (typeof quantity === 'number' && Number.isInteger(quantity) && quantity >= 0 && quantity <= MAX_QUANTITY) {
      quantities[Number(id)] = quantity;
    }
  }
  return quantities;
}

function isAttempt(value: unknown): value is Attempt {
  const attempt = value as Partial<Record<keyof Attempt, unknown>> | null | undefined;
  return typeof attempt?.body === 'string' && typeof attempt.key === 'string';
}

function write(merchantId: number, draft: Draft) {
  try {
    sessionStorage.setItem(keyOf(merchantId), JSON.stringify(draft));
  } catch {
    // Storage blocked or full: the draft still works on the page, it just does not outlive it.
  }
}

/** The quantities kept for a merchant's menu (see `read`), or none. */
export function savedQuantities(merchantId: number): Quantities {
  return read(merchantId).quantities;
}

/** Keeps the quantities chosen on a merchant's menu, with the draft's last attempt. */
export function saveQuantities(merchantId: number, quantities: Quantities) {
  write(merchantId, { ...read(merchantId), quantities });
}

/** Starts a merchant's draft over with these quantities: with no attempt kept, placing it always makes a new order. */
export function startDraft(merchantId: number, quantities: Quantities) {
  write(merchantId, { quantities, attempt: null });
}

/** The last attempt to place the order kept for a merchant's menu (see `read`), or null. */
export function savedAttempt(merchantId: number): Attempt | null {
  return read(merchantId).attempt;
}

/** Keeps the last attempt to place the order on a merchant's menu, with the draft's quantities. */
export function saveAttempt(merchantId: number, attempt: Attempt) {
  write(merchantId, { ...read(merchantId), attempt });
}

/** Forgets a merchant's draft, quantities and attempt, once it has been placed as an order. */
export function forgetDraft(merchantId: number) {
  try {
    sessionStorage.removeItem(keyOf(merchantId));
  } catch {
    // Storage blocked: nothing was kept.
  }
}
