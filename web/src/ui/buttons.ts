/**
 * Classes shared by the design's one button pair, on a button or a link (docs/web/DESIGN.md, Buttons): 44px tall, a
 * Headline label, full width on phones. While `aria-disabled` it takes the raised fill and an ink-2 label rather than
 * fading, so the label stays readable, and hover leaves it alone.
 */
const button =
  'inline-flex min-h-11 w-full items-center justify-center rounded-control px-6 text-headline ' +
  'transition-colors duration-150 ease-out aria-disabled:bg-raised aria-disabled:text-ink-2 sm:w-auto';

/** The ink-filled button: the one main action of a view ("Create customer", "Place order"). */
export const primaryButton = `${button} bg-ink text-canvas not-aria-disabled:hover:bg-ink/85`;

/** The secondary button: an edge outline and ink label. */
export const secondaryButton = `${button} border border-edge text-ink not-aria-disabled:hover:bg-raised`;
