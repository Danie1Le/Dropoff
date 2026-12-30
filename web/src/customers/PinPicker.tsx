import L from 'leaflet';
import { useEffect, useEffectEvent, useState } from 'react';
import { DEMO_AREA, isInDemoArea } from '../map/demoArea';
import { deliveryPin } from '../map/markers';
import { useLeafletMap } from '../map/useLeafletMap';
import { useMarker } from '../map/useMarker';
import { secondaryButton } from '../ui/buttons';
import { FieldError } from '../ui/FieldError';
import { fieldErrorId } from '../ui/fieldErrorId';

/**
 * What to do on the map, in words that fit a mouse, a finger or the keyboard (docs/web/DESIGN.md, Copy voice). It is
 * also the form's error sentence while no pin is placed.
 */
export const CHOOSE_THE_SPOT = 'Choose the spot on the map where deliveries go, inside the circle.';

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

  function placePin(at: L.LatLng) {
    // The map repeats the world sideways; on a copy the longitude is 360 degrees off for each world over.
    // Any other longitude stays as it is: wrapping would change its last digits.
    const point = Math.abs(at.lng) > 180 ? at.wrap() : at;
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
      className: 'stroke-ink',
      weight: 1,
      dashArray: '4 4',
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

  useMarker(map, pin, deliveryPin);

  return (
    <fieldset>
      <legend className="font-semibold">Delivery address on the map</legend>
      <p className="mt-1">{CHOOSE_THE_SPOT}</p>
      <p className="mt-1 text-subhead text-ink-2">
        The circle is the demo area, within {DEMO_AREA.radiusMeters / 1000} km of downtown Austin.
      </p>
      {/* From 1024 px the map leaves the form's column for the 600 px column beside it, top-aligned with the form,
          which is its positioned ancestor (docs/web/DESIGN.md, Create customer). The wrapper takes the position because
          Leaflet sets its own container's position inline. */}
      <div className="mt-3 lg:absolute lg:top-0 lg:right-0 lg:mt-0 lg:w-[min(600px,calc(100%_-_472px))]">
        <div
          ref={ref}
          id={id}
          role="region"
          aria-label="Delivery address map"
          aria-describedby={error ? fieldErrorId(id) : undefined}
          className="isolate aspect-[4/3] rounded-panel border border-hairline bg-raised"
        />
      </div>
      <div className="mt-3 flex flex-col items-start gap-3">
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
          <p className="text-subhead text-ink-2">
            {pin ? `Pin at ${pin.lat.toFixed(4)}, ${pin.lng.toFixed(4)}` : 'No pin yet.'}
          </p>
          {outside && (
            <p className="mt-1 text-alert">
              That spot is outside the Austin demo area, so the pin did not move. Choose a spot inside the circle.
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
