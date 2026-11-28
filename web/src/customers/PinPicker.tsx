import L from 'leaflet';
import { useEffect, useEffectEvent, useState } from 'react';
import { DEMO_AREA, isInDemoArea } from '../map/demoArea';
import { deliveryPin } from '../map/markers';
import { useLeafletMap } from '../map/useLeafletMap';
import { secondaryButton } from '../ui/buttons';
import { FieldError } from '../ui/FieldError';
import { fieldErrorId } from '../ui/fieldErrorId';

/**
 * Pins the delivery address on a map: a click inside the demo area (drawn as a circle) moves the pin there, a click
 * outside leaves it and says why. Keyboard users pan the map with the arrow keys and place the pin at its centre.
 * `id` goes on the map, so a form can focus it; `error` is shown under it.
 */
export function PinPicker({
  id,
  pin,
  onPin,
  error,
}: {
  id: string;
  pin: L.LatLng | null;
  onPin: (pin: L.LatLng) => void;
  error: string | undefined;
}) {
  const { ref, map } = useLeafletMap();
  const [outside, setOutside] = useState(false);

  function placePin(point: L.LatLng) {
    const inside = isInDemoArea(point);
    setOutside(!inside);
    if (inside) onPin(point);
  }
  const onMapClick = useEffectEvent((event: L.LeafletMouseEvent) => {
    placePin(event.latlng);
  });

  useEffect(() => {
    if (!map) return;
    const area = L.circle(DEMO_AREA.center, {
      radius: DEMO_AREA.radiusMeters,
      className: 'stroke-accent',
      weight: 1,
      fill: false,
      interactive: false,
    }).addTo(map);
    const click = (event: L.LeafletMouseEvent) => {
      onMapClick(event);
    };
    map.on('click', click);
    return () => {
      map.off('click', click);
      area.remove();
    };
  }, [map]);

  useEffect(() => {
    if (!map || !pin) return;
    const marker = L.marker(pin, { icon: deliveryPin, interactive: false, keyboard: false }).addTo(map);
    return () => {
      marker.remove();
    };
  }, [map, pin]);

  return (
    <fieldset>
      <legend className="font-medium">Delivery address on the map</legend>
      <p className="mt-1 text-sm text-muted">
        Click the map where deliveries go, within {DEMO_AREA.radiusMeters / 1000} km of downtown Austin (the circle).
      </p>
      <div
        ref={ref}
        id={id}
        role="region"
        aria-label="Delivery address map"
        aria-describedby={error ? fieldErrorId(id) : undefined}
        className="isolate mt-3 aspect-[4/3] rounded-card border border-line bg-surface lg:aspect-[16/9]"
      />
      <div className="mt-3 flex flex-col gap-3 sm:flex-row sm:items-center">
        <button
          type="button"
          className={secondaryButton}
          onClick={() => {
            if (map) placePin(map.getCenter());
          }}
        >
          Place pin at map centre
        </button>
        <div aria-live="polite">
          <p>{pin ? `Pin at ${pin.lat.toFixed(4)}, ${pin.lng.toFixed(4)}` : 'No pin yet.'}</p>
          {outside && (
            <p className="text-danger">
              That spot is outside the Austin demo area, so the pin did not move. Click inside the circle.
            </p>
          )}
        </div>
      </div>
      <div className="mt-2">
        <FieldError fieldId={id} error={error} />
      </div>
    </fieldset>
  );
}
