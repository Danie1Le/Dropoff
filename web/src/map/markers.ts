import L from 'leaflet';

/**
 * Map markers drawn as inline SVG or HTML in the theme's colours rather than Leaflet's default images, each with an
 * accessible name (DESIGN.md, Map).
 */

/** The delivery address: an accent pin whose tip marks the spot. */
export const deliveryPin = L.divIcon({
  className: '',
  html:
    '<svg role="img" aria-label="Delivery address" viewBox="0 0 28 36" width="28" height="36" class="text-accent">' +
    '<path fill="currentColor" d="M14 0C6.3 0 0 6.1 0 13.7 0 24 14 36 14 36s14-12 14-22.3C28 6.1 21.7 0 14 0z"/>' +
    '<circle cx="14" cy="13.5" r="5" class="fill-bg"/></svg>',
  iconSize: [28, 36],
  iconAnchor: [14, 36],
});

/** The merchant: an ink rounded square with a fork, centred on the spot. */
export const merchantSquare = L.divIcon({
  className: '',
  html:
    '<svg role="img" aria-label="Merchant" viewBox="0 0 28 28" width="28" height="28" class="text-ink">' +
    '<rect width="28" height="28" rx="8" fill="currentColor"/>' +
    '<path d="M11 7v4a3 3 0 0 0 6 0V7M14 7v14" fill="none" stroke-width="2" stroke-linecap="round" class="stroke-bg"/>' +
    '</svg>',
  iconSize: [28, 28],
  iconAnchor: [14, 14],
});

/**
 * The courier: an accent dot ringed in the page colour, which glides to each new location (DESIGN.md, Motion). Once it
 * has gone quiet (`lastSeenSeconds` set) the dot fades and a label says when it was last seen.
 */
export function courierDot(lastSeenSeconds?: number): L.DivIcon {
  const dot = 'block size-4 rounded-full bg-accent ring-2 ring-bg';
  const lastSeen = lastSeenSeconds === undefined ? undefined : lastSeenText(lastSeenSeconds);
  return L.divIcon({
    // Above the merchant and the delivery address, whose spots the courier passes: Leaflet stacks markers by latitude
    // with an inline z-index, which only an important rule overrides.
    className: 'z-1000! transition-transform duration-600 ease-linear',
    html: lastSeen
      ? `<span role="img" aria-label="Courier, ${lastSeen.toLowerCase()}" class="relative block size-4">` +
        `<span class="${dot} opacity-40"></span>` +
        '<span aria-hidden="true" class="absolute top-1/2 left-6 -translate-y-1/2 rounded-control bg-bg px-2 ' +
        `whitespace-nowrap text-label text-muted">${lastSeen}</span></span>`
      : `<span role="img" aria-label="Courier" class="${dot}"></span>`,
    iconSize: [16, 16],
    iconAnchor: [8, 8],
  });
}

/** "Last seen 20 s ago": how long ago a quiet courier sent its last location, on the map and in the text beside it. */
export function lastSeenText(seconds: number): string {
  return `Last seen ${String(seconds)} s ago`;
}
