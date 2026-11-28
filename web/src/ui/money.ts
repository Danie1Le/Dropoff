const dollars = new Intl.NumberFormat('en-US', { style: 'currency', currency: 'USD' });

/** An amount the services give in whole cents, as the app shows money: "$21.98". */
export function formatCents(cents: number): string {
  return dollars.format(cents / 100);
}
