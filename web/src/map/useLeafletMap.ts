import L from 'leaflet';
import 'leaflet/dist/leaflet.css';
import { useCallback, useState } from 'react';
import { DEMO_AREA } from './demoArea';

/** OpenStreetMap's tile server unless the build sets `VITE_TILE_URL` (another provider, or a local tile server). */
const TILE_URL = import.meta.env.VITE_TILE_URL ?? 'https://tile.openstreetmap.org/{z}/{x}/{y}.png';

/** Zoom that shows the whole 8 km demo area in a phone-width map frame. */
const DEMO_AREA_ZOOM = 11;

/**
 * Creates a Leaflet map with tiles and attribution, centred on the demo area, in the element the returned ref is
 * put on, and removes it when that element goes. Returns the map once it exists, for the caller to add layers to.
 */
export function useLeafletMap() {
  const [map, setMap] = useState<L.Map | null>(null);
  const ref = useCallback((element: HTMLDivElement) => {
    const created = L.map(element).setView(DEMO_AREA.center, DEMO_AREA_ZOOM);
    created.attributionControl.setPrefix('<a href="https://leafletjs.com">Leaflet</a>');
    L.tileLayer(TILE_URL, {
      attribution: '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors',
      maxZoom: 19,
      // The app sends no referrer (nginx), but OpenStreetMap's tile policy asks for one; the origin is enough.
      referrerPolicy: 'strict-origin-when-cross-origin',
    }).addTo(created);
    setMap(created);
    return () => {
      created.remove();
      setMap(null);
    };
  }, []);
  return { ref, map };
}
