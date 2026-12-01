/**
 * The demo area as plain numbers: 8 km around downtown Austin. Kept free of Leaflet so the in-browser demo world
 * (web/src/demo/world.ts) shares it without pulling the map library in.
 */
export const DEMO_AREA_CENTER = { lat: 30.2672, lng: -97.7431 } as const;
export const DEMO_AREA_RADIUS_METERS = 8_000;
