import L from 'leaflet';

/**
 * Map markers drawn as inline SVG in the theme's colours rather than Leaflet's default images, each with an accessible
 * name (DESIGN.md, Map).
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
