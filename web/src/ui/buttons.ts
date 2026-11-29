/**
 * How any button looks while `aria-disabled` (docs/web/DESIGN.md, Buttons): the raised fill and an ink-2 label at full
 * opacity, so the label stays readable. Hover styles are written `not-aria-disabled:` so they leave it alone.
 */
export const unavailable = 'aria-disabled:bg-raised aria-disabled:text-ink-2';

/**
 * Classes shared by the design's one button pair, on a button or a link: 44px tall, a Headline label, full width on
 * phones.
 */
const button =
  'inline-flex min-h-11 w-full items-center justify-center rounded-control px-6 text-headline ' +
  `transition-colors duration-150 ease-out sm:w-auto ${unavailable}`;

/** The ink-filled button: the one main action of a view ("Create customer", "Place order"). */
export const primaryButton = `${button} bg-ink text-canvas not-aria-disabled:hover:bg-ink/85`;

/** An outlined button, taking the raised ground on hover; the outline and label colours are the caller's. */
const outlined = `${button} border not-aria-disabled:hover:bg-raised`;

/** The secondary button: an edge outline and ink label. */
export const secondaryButton = `${outlined} border-edge text-ink`;

/** The secondary button for an action that undoes something, such as "Cancel order": alert label and edge. */
export const alertButton = `${outlined} border-alert text-alert`;
