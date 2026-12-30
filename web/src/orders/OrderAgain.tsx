import { useId } from 'react';
import { useNavigate } from 'react-router';
import type { Order } from '../api/clients';
import { savedQuantities, startDraft } from '../merchants/orderDraft';
import { secondaryButton } from '../ui/buttons';

/**
 * Order again: starts an order draft with this order's menu items and quantities and opens the merchant's menu, where
 * the customer still places it. The menu decides what of it can be ordered now, and at what price. A draft already
 * started there is replaced, and the page says so before the button is pressed.
 */
export function OrderAgain({ order }: { order: Order }) {
  const navigate = useNavigate();
  const noteId = useId();
  const merchantId = order.merchantId ?? 0;
  const replaces = Object.values(savedQuantities(merchantId)).some((quantity) => quantity > 0);
  return (
    <div className="mt-4 sm:text-end">
      {replaces && (
        <p id={noteId} className="mb-2 text-subhead text-ink-2">
          This replaces the menu items you have already chosen from this merchant.
        </p>
      )}
      <button
        type="button"
        aria-describedby={replaces ? noteId : undefined}
        className={secondaryButton}
        onClick={() => {
          const quantities = (order.lines ?? []).map((line) => [line.menuItemId ?? 0, line.quantity ?? 0] as const);
          startDraft(merchantId, Object.fromEntries(quantities));
          void navigate(`/merchants/${String(merchantId)}`);
        }}
      >
        Order again
      </button>
    </div>
  );
}
