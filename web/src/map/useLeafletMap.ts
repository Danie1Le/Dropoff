import L from 'leaflet';
import 'leaflet/dist/leaflet.css';
import { useCallback, useState } from 'react';
import { DEMO_AREA } from './demoArea';

const OSM_TILE_URL = 'https://tile.openstreetmap.org/{z}/{x}/{y}.png';
const OSM_ATTRIBUTION = '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors';

/**
 * OpenStreetMap's tile server unless the build sets `VITE_TILE_URL` (another provider, or a local tile server). An
 * empty variable, as `.env` files and Compose produce, counts as unset.
 */
const TILE_URL = import.meta.env.VITE_TILE_URL || OSM_TILE_URL;

/** Credit for the tiles: the build sets `VITE_TILE_ATTRIBUTION` (HTML) together with another `VITE_TILE_URL`. */
const TILE_ATTRIBUTION = import.meta.env.VITE_TILE_ATTRIBUTION || OSM_ATTRIBUTION;

/** Zoom used until the frame has a size to fit the demo area to (a frame under a skeleton is 0 px high). */
const FALLBACK_ZOOM = 11;

/**
 * Creates a Leaflet map with tiles and attribution, showing the whole demo area, in the element the returned ref is
 * put on, and removes it when that element goes. Returns the map once it exists, for the caller to add layers to.
 */
export function useLeafletMap() {
  const [map, setMap] = useState<L.Map | null>(null);
  const ref = useCallback((element: HTMLDivElement) => {
    // Panned onto the next copy of the world, the map jumps back to the first, where its markers and circle are.
    const created = L.map(element, { worldCopyJump: true }).setView(DEMO_AREA.center, FALLBACK_ZOOM);
    created.attributionControl.setPrefix('<a href="https://leafletjs.com">Leaflet</a>');
    L.tileLayer(TILE_URL, {
      attribution: TILE_ATTRIBUTION,
      maxZoom: 19,
      // The app sends no referrer (nginx), but OpenStreetMap's tile policy asks for one; the origin is enough.
      referrerPolicy: 'strict-origin-when-cross-origin',
    }).addTo(created);

    // Leaflet only watches the window, but the frame also resizes with the layout around it (menu, timeline). The
    // first observation with a real size fits the demo area to the frame; later ones keep the reader's view.
    let fitted = false;
    const observer = new ResizeObserver(() => {
      created.invalidateSize();
      const { x, y } = created.getSize();
      if (!fitted && x > 0 && y > 0) {
        created.fitBounds(DEMO_AREA.center.toBounds(2 * DEMO_AREA.radiusMeters), { animate: false });
        fitted = true;
      }
    });
    observer.observe(element);

    setMap(created);
    return () => {
      observer.disconnect();
      created.remove();
      setMap(null);
    };
  }, []);
  return { ref, map };
}
