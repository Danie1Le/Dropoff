import L from 'leaflet';
import { useEffect, useEffectEvent, useRef } from 'react';

/**
 * Shows a marker with `icon` at `point` on `map` while both are known, and removes it when either goes or the caller
 * unmounts. The same marker follows `point` and `icon` as they change, so a move can be animated. Markers take no
 * clicks or focus: the text beside each map says the same.
 */
export function useMarker(
  map: L.Map | null,
  point: { lat?: number | undefined; lng?: number | undefined } | null | undefined,
  icon: L.DivIcon,
) {
  const marker = useRef<L.Marker | null>(null);
  const lat = point?.lat;
  const lng = point?.lng;
  const shown = map !== null && lat !== undefined && lng !== undefined;
  // Reads the latest point and icon without making them reasons to remove and add the marker again.
  const add = useEffectEvent((to: L.Map) =>
    lat === undefined || lng === undefined
      ? null
      : L.marker([lat, lng], { icon, interactive: false, keyboard: false }).addTo(to),
  );

  useEffect(() => {
    if (!map || !shown) return;
    const added = add(map);
    marker.current = added;
    return () => {
      added?.remove();
      marker.current = null;
    };
  }, [map, shown]);

  useEffect(() => {
    if (lat !== undefined && lng !== undefined) marker.current?.setLatLng([lat, lng]);
  }, [lat, lng]);

  useEffect(() => {
    marker.current?.setIcon(icon);
  }, [icon]);
}
