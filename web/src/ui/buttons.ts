/**
 * Classes shared by the design's one button pair, on a button or a link: 44px tall, pill, full width on phones, 40%
 * opacity while `aria-disabled`.
 */
const button =
  'inline-flex min-h-11 w-full items-center justify-center rounded-full px-6 font-medium ' +
  'transition duration-150 ease-out active:scale-[0.98] aria-disabled:opacity-40 sm:w-auto';

/** The filled accent button: the one main action of a view ("Create customer", "Place order"). */
export const primaryButton = `${button} bg-accent text-accent-ink hover:brightness-90`;

/** The secondary button: 1px line, ink text. */
export const secondaryButton = `${button} border border-line text-ink hover:bg-surface`;
