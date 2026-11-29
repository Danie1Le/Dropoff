import { useEffect, useMemo, useState } from 'react';
import type { Merchant } from '../api/clients';
import { courierDot, deliveryPin, lastSeenText, merchantSquare } from '../map/markers';
import { useLeafletMap } from '../map/useLeafletMap';
import { useMarker } from '../map/useMarker';
import { courierAssigned, courierOnMap, isFinal, type CourierOnMap, type Tracking } from './liveTracking';

/**
 * The order on a map (spec #163, docs/web/DESIGN.md Map): the merchant, the delivery address and, from the first
 * courier location on, the courier, which moves with each new location and shows when it was last seen once it goes
 * quiet for 15 s. A line under the map says the same about the courier in text.
 */
export function OrderMap({ tracking, merchant }: { tracking: Tracking; merchant: Merchant | undefined }) {
  const { ref, map } = useLeafletMap();
  const now = useClock(isFinal(tracking) ? undefined : tracking.courier?.receivedAt);
  const courier = courierOnMap(tracking, now);
  const lastSeen = courier?.lastSeenSeconds;
  const courierIcon = useMemo(() => courierDot(lastSeen), [lastSeen]);
  useMarker(map, merchant, merchantSquare);
  useMarker(map, tracking.order?.deliveryAddress, deliveryPin);
  // Above the merchant and the delivery address, whose spots the courier passes. A reassigned order's new courier gets
  // its own marker, so it never seems to travel from the old courier's last spot (spec #163, story 30).
  useMarker(map, courier, courierIcon, 1000, courier?.courierId);

  const courierText = isFinal(tracking) ? undefined : describeCourier(courier, courierAssigned(tracking));
  return (
    <div>
      {/* 4:3 while stacked; beside the details it fills the column's height (docs/web/DESIGN.md, Order tracking). */}
      <div
        ref={ref}
        role="region"
        aria-label="Order map"
        className="isolate aspect-[4/3] rounded-panel border border-hairline bg-raised @two-columns:aspect-auto @two-columns:h-[min(100vh_-_160px,720px)]"
      />
      {courierText && <p className="mt-3 text-subhead text-ink-2">{courierText}</p>}
    </div>
  );
}

/** The courier's place on the map in words, for readers who do not see the map, agreeing with the status line. */
function describeCourier(courier: CourierOnMap | undefined, assigned: boolean): string {
  if (!courier && assigned) return 'Courier assigned; their location shows here once it arrives.';
  if (!courier) return 'The courier shows on the map once a courier location arrives.';
  if (courier.lastSeenSeconds === undefined) return 'Courier on the map, live.';
  return `Courier ${lastSeenText(courier.lastSeenSeconds).toLowerCase()}.`;
}

/**
 * The time now (ms since the epoch), read again every second from `since` on, so "last seen" counts up in step with
 * when the last location arrived. Not read again while `since` is undefined.
 */
function useClock(since: number | undefined) {
  const [now, setNow] = useState(Date.now);
  useEffect(() => {
    if (since === undefined) return;
    const timer = setInterval(() => {
      setNow(Date.now());
    }, 1000);
    return () => {
      clearInterval(timer);
    };
  }, [since]);
  return now;
}
