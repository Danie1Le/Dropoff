import { unavailable } from './buttons';
import { colorChange } from './motion';

/**
 * Minus / number / plus for how many of something (docs/web/DESIGN.md, Quantity stepper): 44px round buttons named
 * after what they count ("Remove one Margherita"), held between 0 and `max`. Both buttons are aria-disabled while
 * `disabled`.
 */
export function QuantityStepper({
  name,
  quantity,
  max,
  disabled = false,
  onChange,
}: {
  name: string;
  quantity: number;
  max: number;
  disabled?: boolean;
  onChange: (quantity: number) => void;
}) {
  return (
    <div className="flex items-center">
      <StepButton
        label={`Remove one ${name}`}
        disabled={disabled || quantity === 0}
        onPress={() => {
          onChange(quantity - 1);
        }}
        path="M4 8h8"
      />
      <span aria-live="polite" className="w-12 text-center tabular-nums">
        {quantity}
      </span>
      <StepButton
        label={`Add one ${name}`}
        disabled={disabled || quantity === max}
        onPress={() => {
          onChange(quantity + 1);
        }}
        path="M4 8h8M8 4v8"
      />
    </div>
  );
}

/** One stepper button: an icon (`path`, drawn on a 16px grid) with an accessible name; aria-disabled at the limit. */
function StepButton({
  label,
  disabled,
  onPress,
  path,
}: {
  label: string;
  disabled: boolean;
  onPress: () => void;
  path: string;
}) {
  return (
    <button
      type="button"
      aria-label={label}
      aria-disabled={disabled}
      onClick={() => {
        if (!disabled) onPress();
      }}
      className={`inline-flex size-11 items-center justify-center rounded-full border border-edge ${colorChange} not-aria-disabled:hover:bg-raised not-aria-disabled:active:bg-raised ${unavailable}`}
    >
      <svg aria-hidden="true" viewBox="0 0 16 16" width="16" height="16">
        <path d={path} fill="none" stroke="currentColor" strokeWidth="1.5" />
      </svg>
    </button>
  );
}
