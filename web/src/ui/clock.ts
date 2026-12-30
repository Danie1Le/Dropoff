const TIME = { hour: 'numeric', minute: '2-digit' } as const;
const DAY = { month: 'short', day: 'numeric' } as const;
const TODAY = new Intl.DateTimeFormat('en-US', TIME);
const THIS_YEAR = new Intl.DateTimeFormat('en-US', { ...DAY, ...TIME });
const EARLIER = new Intl.DateTimeFormat('en-US', { ...DAY, year: 'numeric', ...TIME });

/**
 * An ISO instant as the clock reads in the browser's zone: `10:35 PM`, with its date when that is not today's
 * (`Dec 28, 10:35 PM`) and its year when that is not this one. The one format for a moment in an order's life (the
 * time an order was placed, a step on its timeline).
 */
export function formatClock(instant: string, now = new Date()): string {
  const at = new Date(instant);
  if (at.toDateString() === now.toDateString()) return TODAY.format(at);
  return (at.getFullYear() === now.getFullYear() ? THIS_YEAR : EARLIER).format(at);
}
