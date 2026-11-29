import { colorChange } from './motion';

/**
 * How any button looks while `aria-disabled` (docs/web/DESIGN.md, Buttons): the raised fill and an ink-2 label at full
 * opacity, so the label stays readable. Hover styles are written `not-aria-disabled:` so they leave it alone.
 */
export const unavailable = 'aria-disabled:bg-raised aria-disabled:text-ink-2';

/**
 * An unavailable button's edge from 1024px, for one that sits on the raised ground (the order bar's summary column):
 * there the raised fill of `unavailable` would vanish, so the button keeps an edge outline in
 * the `edge` token.
 */
export const unavailableOnRaisedFromLg = 'lg:aria-disabled:border lg:aria-disabled:border-edge';

/**
 * Classes shared by the design's one button pair, on a button or a link: 44px tall, a Headline label, full width on
 * phones.
 */
const button =
  'inline-flex min-h-11 w-full items-center justify-center rounded-control px-6 text-headline ' +
  `${colorChange} sm:w-auto ${unavailable}`;

/**
 * The ink-filled button: the one main action of a view ("Create customer", "Place order"). The fill lightens under
 * the pointer and a little more while pressed, so a tap on a phone shows at once.
 */
export const primaryButton = `${button} bg-ink text-canvas not-aria-disabled:hover:bg-ink/85 not-aria-disabled:active:bg-ink/75`;

/** An outlined button, taking the raised ground on hover and while pressed; the outline and label colours are the caller's. */
const outlined = `${button} border not-aria-disabled:hover:bg-raised not-aria-disabled:active:bg-raised`;

/** The secondary button: an edge outline and ink label. */
export const secondaryButton = `${outlined} border-edge text-ink`;

/** The secondary button for an action that undoes something, such as "Cancel order": alert label and edge. */
export const alertButton = `${outlined} border-alert text-alert`;
