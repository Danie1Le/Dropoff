import L from 'leaflet';
import { useEffect, useEffectEvent, useRef } from 'react';

/**
 * Shows a marker with `icon` at `point` on `map` while both are known, and removes it when either goes or the caller
 * unmounts. The same marker follows `point` and `icon` as they change, so a move can be animated. Markers take no
 * clicks or focus: the text beside each map says the same. Leaflet stacks markers by latitude; `zIndexOffset` lifts
 * one above the others. When `identity` changes the marker is replaced rather than moved, so it appears at its new point
 * instead of travelling there from the old one's (a different courier is not the same courier moving).
 */
export function useMarker(
  map: L.Map | null,
  point: { lat?: number | undefined; lng?: number | undefined } | null | undefined,
  icon: L.DivIcon,
  zIndexOffset = 0,
  identity?: number,
) {
  const marker = useRef<L.Marker | null>(null);
  const lat = point?.lat;
  const lng = point?.lng;
  const at: L.LatLngTuple | null = lat !== undefined && lng !== undefined ? [lat, lng] : null;
  const shown = map !== null && at !== null;
  // Reads the latest point and icon without making them reasons to remove and add the marker again.
  const add = useEffectEvent(
    (to: L.Map) => at && L.marker(at, { icon, zIndexOffset, interactive: false, keyboard: false }).addTo(to),
  );

  useEffect(() => {
    if (!map || !shown) return;
    const added = add(map);
    marker.current = added;
    return () => {
      added?.remove();
      marker.current = null;
    };
  }, [map, shown, identity]);

  useEffect(() => {
    if (lat !== undefined && lng !== undefined) marker.current?.setLatLng([lat, lng]);
  }, [lat, lng]);

  useEffect(() => {
    marker.current?.setIcon(icon);
  }, [icon]);
}
