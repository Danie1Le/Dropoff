/**
 * The id in a route's address (`/orders/1042`), or null when the segment is not an id the services could have issued:
 * a whole number from 1, small enough to stay exact as a JavaScript number.
 */
export function routeId(segment: string | undefined): number | null {
  if (!segment || !/^\d+$/.test(segment)) return null;
  const id = Number(segment);
  return id >= 1 && Number.isSafeInteger(id) ? id : null;
}
