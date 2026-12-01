import L from 'leaflet';
import { DEMO_AREA_CENTER, DEMO_AREA_RADIUS_METERS } from './demoAreaNumbers';

/**
 * The Austin demo area: 8 km around downtown, where the simulator seeds merchants and couriers (spec #163). A delivery
 * location outside it could never be reached by a demo courier.
 */
export const DEMO_AREA = {
  center: L.latLng(DEMO_AREA_CENTER.lat, DEMO_AREA_CENTER.lng),
  radiusMeters: DEMO_AREA_RADIUS_METERS,
};

/** Whether a point lies in the demo area. */
export function isInDemoArea(point: L.LatLng): boolean {
  return DEMO_AREA.center.distanceTo(point) <= DEMO_AREA.radiusMeters;
}
