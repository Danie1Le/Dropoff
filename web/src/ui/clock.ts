const CLOCK = new Intl.DateTimeFormat('en-US', { hour: 'numeric', minute: '2-digit' });

/**
 * The time of day of an ISO instant, as the clock reads in the browser's zone: `10:35 PM`. The one format for a
 * moment in an order's life (the time an order was placed, a step on its timeline).
 */
export function formatClock(instant: string): string {
  return CLOCK.format(new Date(instant));
}
