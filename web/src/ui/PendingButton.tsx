import { alertButton, primaryButton, secondaryButton } from './buttons';

const VARIANT = { primary: primaryButton, secondary: secondaryButton, alert: alertButton };

/**
 * A button for an action that takes a moment, with a status line beside it ("Placing order") while it is `pending`.
 * It is aria-disabled, not disabled, while pending or `blocked`, so it keeps focus; the caller's `onClick` must send
 * nothing in those states (a press is not swallowed here, since a submit button has no `onClick` to guard).
 * `className` is for the row's margin. On a page that already has its one status region (the order page's Connection
 * indicator, docs/web/DESIGN.md) `announce={false}` makes the pending line a polite live paragraph, mounted from the
 * start and empty until pending, instead.
 */
export function PendingButton({
  children,
  pending,
  pendingText,
  blocked = false,
  announce = true,
  variant = 'secondary',
  type = 'button',
  onClick,
  className = '',
}: {
  children: string;
  pending: boolean;
  pendingText: string;
  /** Not available for another reason than pending, such as nothing chosen yet. */
  blocked?: boolean;
  /** Whether the pending line is a status region; false on a page that already has its one status region. */
  announce?: boolean;
  variant?: keyof typeof VARIANT;
  type?: 'button' | 'submit';
  onClick?: () => void;
  className?: string;
}) {
  return (
    <div className={`flex flex-col gap-3 sm:flex-row sm:items-center ${className}`.trim()}>
      <button
        type={type}
        aria-disabled={pending || blocked}
        className={VARIANT[variant]}
        onClick={onClick}
      >
        {children}
      </button>
      {announce ? (
        pending && <p role="status">{pendingText}</p>
      ) : (
        // Always mounted, so the text put in it is announced; a live region inserted already filled often is not.
        <p aria-live="polite" className={pending ? undefined : 'sr-only'}>
          {pending && pendingText}
        </p>
      )}
    </div>
  );
}
