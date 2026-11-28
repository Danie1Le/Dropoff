import { primaryButton, secondaryButton } from './buttons';

/**
 * A button for an action that takes a moment, with a status line beside it ("Placing order") while it is `pending`.
 * It is aria-disabled, not disabled, while pending or `blocked`, so it keeps focus; the caller's `onClick` must send
 * nothing in those states (a press is not swallowed here, since a submit button has no `onClick` to guard).
 * `className` is for the row's margin.
 */
export function PendingButton({
  children,
  pending,
  pendingText,
  blocked = false,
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
  variant?: 'primary' | 'secondary';
  type?: 'button' | 'submit';
  onClick?: () => void;
  className?: string;
}) {
  return (
    <div className={`flex flex-col gap-3 sm:flex-row sm:items-center ${className}`.trim()}>
      <button
        type={type}
        aria-disabled={pending || blocked}
        className={variant === 'primary' ? primaryButton : secondaryButton}
        onClick={onClick}
      >
        {children}
      </button>
      {pending && <p role="status">{pendingText}</p>}
    </div>
  );
}
