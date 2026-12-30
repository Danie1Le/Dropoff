import L from 'leaflet';
import { glide } from '../ui/motion';

/**
 * Map markers drawn as inline SVG or HTML in the theme's colours rather than Leaflet's default images, each with an
 * accessible name (docs/web/DESIGN.md, Map).
 */

/** The delivery pin's outline in a 28 x 36 box, its tip at the bottom; the route strip draws the same pin. */
export const PIN_PATH = 'M14 0C6.3 0 0 6.1 0 13.7 0 24 14 36 14 36s14-12 14-22.3C28 6.1 21.7 0 14 0z';

/** The centre and radius of the hole in the delivery pin's head, in the pin's 28 x 36 box. */
export const PIN_HOLE = { cx: 14, cy: 13.5, r: 5 };

/** The corner radius of the merchant's 28 x 28 square. */
export const SQUARE_RADIUS = 8;

/** The fork on the merchant's square, in a 28 x 28 box; the route strip draws the same square. */
export const FORK_PATH = 'M11 7v4a3 3 0 0 0 6 0V7M14 7v14';

/** The courier's dot: signal, ringed in the canvas colour, on the map and on the route strip. */
export const courierDotLook = 'block size-4 rounded-full bg-signal ring-2 ring-canvas';

/** The delivery address: an ink pin whose tip marks the spot. */
export const deliveryPin = L.divIcon({
  className: '',
  html:
    '<svg role="img" aria-label="Delivery address" viewBox="0 0 28 36" width="28" height="36" class="text-ink">' +
    `<path fill="currentColor" d="${PIN_PATH}"/>` +
    `<circle cx="${String(PIN_HOLE.cx)}" cy="${String(PIN_HOLE.cy)}" r="${String(PIN_HOLE.r)}" class="fill-canvas"/></svg>`,
  iconSize: [28, 36],
  iconAnchor: [14, 36],
});

/** The merchant: an ink rounded square with a fork, centred on the spot. */
export const merchantSquare = L.divIcon({
  className: '',
  html:
    '<svg role="img" aria-label="Merchant" viewBox="0 0 28 28" width="28" height="28" class="text-ink">' +
    `<rect width="28" height="28" rx="${String(SQUARE_RADIUS)}" fill="currentColor"/>` +
    `<path d="${FORK_PATH}" fill="none" stroke-width="2" stroke-linecap="round" class="stroke-canvas"/>` +
    '</svg>',
  iconSize: [28, 28],
  iconAnchor: [14, 14],
});

/**
 * The courier: a signal dot ringed in the canvas colour, which glides to each new location (docs/web/DESIGN.md,
 * Motion). Once it has gone quiet (`lastSeenSeconds` set) the dot fades and a label says when it was last seen.
 */
export function courierDot(lastSeenSeconds?: number): L.DivIcon {
  const lastSeen = lastSeenSeconds === undefined ? undefined : lastSeenText(lastSeenSeconds);
  return L.divIcon({
    className: glide,
    html: lastSeen
      ? `<span role="img" aria-label="Courier, ${lastSeen.toLowerCase()}" class="relative block size-4">` +
        `<span class="${courierDotLook} opacity-40"></span>` +
        '<span aria-hidden="true" class="absolute top-1/2 left-6 -translate-y-1/2 rounded-control bg-canvas px-2 ' +
        `whitespace-nowrap text-footnote text-ink-2">${lastSeen}</span></span>`
      : `<span role="img" aria-label="Courier" class="${courierDotLook}"></span>`,
    iconSize: [16, 16],
    iconAnchor: [8, 8],
  });
}

/**
 * "Last seen 20 s ago": how long ago a quiet courier sent its last location, on the map and in the text beside it, in
 * whole minutes from one minute on and whole hours from one hour on.
 */
export function lastSeenText(seconds: number): string {
  const minutes = Math.floor(seconds / 60);
  if (minutes < 1) return `Last seen ${String(seconds)} s ago`;
  if (minutes < 60) return `Last seen ${String(minutes)} min ago`;
  return `Last seen ${String(Math.floor(minutes / 60))} h ago`;
}
