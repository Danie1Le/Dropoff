import L from 'leaflet';

/**
 * The Austin demo area: 8 km around downtown, where the simulator seeds merchants and couriers (spec #163). A delivery
 * location outside it could never be reached by a demo courier.
 */
export const DEMO_AREA = { center: L.latLng(30.2672, -97.7431), radiusMeters: 8_000 };

/** Whether a point lies in the demo area. */
export function isInDemoArea(point: L.LatLng): boolean {
  return DEMO_AREA.center.distanceTo(point) <= DEMO_AREA.radiusMeters;
}
