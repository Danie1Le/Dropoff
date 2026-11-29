import { describe, expect, it } from 'vitest';
import { locationMessage, order, statusMessage } from '../test/builders';
import {
  NOTHING_YET,
  courierOnMap,
  describeStatus,
  isFinal,
  routeStrip,
  track,
  type StripLook,
  type Tracking,
  type TrackingEvent,
} from './liveTracking';
import type { OrderStatus } from './orderStatus';

/** Folds the events in the order they arrive, as the order page does. */
function fold(...events: TrackingEvent[]): Tracking {
  return events.reduce(track, NOTHING_YET);
}

const loaded = (overrides: Parameters<typeof order>[0]): TrackingEvent => ({ type: 'ORDER', order: order(overrides) });
/** A courier location as the page received it, `receivedAt` ms after the epoch by the browser's clock. */
const arrived = (overrides: Parameters<typeof locationMessage>[0], receivedAt = 0): TrackingEvent => ({
  ...locationMessage(overrides),
  receivedAt,
});
const labelOf = (tracking: Tracking) => describeStatus(tracking)?.label;
const noteOf = (tracking: Tracking) => describeStatus(tracking)?.note;

describe('live tracking fold', () => {
  it('starts from the loaded order: Placed at the time it was placed, by the customer', () => {
    const tracking = fold(
      loaded({ status: 'PLACED', createdAt: '2026-11-28T12:00:00Z', updatedAt: '2026-11-28T12:00:00Z' }),
    );

    expect(tracking.order?.id).toBe(1042);
    expect(tracking.steps).toEqual([{ status: 'PLACED', at: '2026-11-28T12:00:00Z', actor: 'CUSTOMER' }]);
  });

  it('fills in the steps a loaded order has passed, timed only at Placed', () => {
    const tracking = fold(
      loaded({ status: 'PREPARING', createdAt: '2026-11-28T12:00:00Z', updatedAt: '2026-11-28T12:03:00Z' }),
    );

    expect(tracking.steps).toEqual([
      { status: 'PLACED', at: '2026-11-28T12:00:00Z', actor: 'CUSTOMER' },
      { status: 'ACCEPTED', actor: 'MERCHANT' },
      { status: 'PREPARING', actor: 'MERCHANT' },
    ]);
  });

  it('never times a step by when the loaded order last changed: assigning a courier changes it too', () => {
    const tracking = fold(loaded({ status: 'READY', courierId: 7, updatedAt: '2026-11-28T12:09:00Z' }));

    expect(tracking.steps.at(-1)).toEqual({ status: 'READY', actor: 'MERCHANT' });
  });

  it('adds a step with its time and actor for each status message', () => {
    const tracking = fold(
      loaded({ status: 'PLACED' }),
      statusMessage('ACCEPTED', 'MERCHANT', '2026-11-28T12:01:00Z'),
      statusMessage('PREPARING', 'MERCHANT', '2026-11-28T12:02:00Z'),
    );

    expect(tracking.steps.slice(1)).toEqual([
      { status: 'ACCEPTED', at: '2026-11-28T12:01:00Z', actor: 'MERCHANT' },
      { status: 'PREPARING', at: '2026-11-28T12:02:00Z', actor: 'MERCHANT' },
    ]);
  });

  it('counts a status message that arrives before the order is loaded', () => {
    const tracking = fold(
      statusMessage('ACCEPTED', 'MERCHANT', '2026-11-28T12:01:00Z'),
      loaded({ status: 'PLACED', createdAt: '2026-11-28T12:00:00Z' }),
    );

    expect(tracking.steps).toEqual([
      { status: 'PLACED', at: '2026-11-28T12:00:00Z', actor: 'CUSTOMER' },
      { status: 'ACCEPTED', at: '2026-11-28T12:01:00Z', actor: 'MERCHANT' },
    ]);
    expect(labelOf(tracking)).toBe('Merchant accepted');
  });

  it('never moves backwards: an older status, from a message or a reloaded order, is ignored', () => {
    const tracking = fold(
      loaded({ status: 'PLACED' }),
      statusMessage('PREPARING', 'MERCHANT', '2026-11-28T12:02:00Z'),
      statusMessage('ACCEPTED', 'MERCHANT', '2026-11-28T12:01:00Z'),
      loaded({ status: 'ACCEPTED', updatedAt: '2026-11-28T12:01:00Z' }),
    );

    expect(tracking.steps.map((step) => step.status)).toEqual(['PLACED', 'ACCEPTED', 'PREPARING']);
    expect(tracking.steps[1]).toEqual({ status: 'ACCEPTED', actor: 'MERCHANT' });
  });

  it('ignores a repeated status, keeping the time it first arrived with', () => {
    const tracking = fold(
      loaded({ status: 'PLACED' }),
      statusMessage('ACCEPTED', 'MERCHANT', '2026-11-28T12:01:00Z'),
      statusMessage('ACCEPTED', 'MERCHANT', '2026-11-28T12:05:00Z'),
      loaded({ status: 'ACCEPTED', updatedAt: '2026-11-28T12:01:00Z' }),
    );

    expect(tracking.steps).toHaveLength(2);
    expect(tracking.steps[1]?.at).toBe('2026-11-28T12:01:00Z');
  });

  it('moves forward when a reloaded order is further along than the messages', () => {
    const tracking = fold(
      loaded({ status: 'ACCEPTED' }),
      loaded({ status: 'READY', updatedAt: '2026-11-28T12:09:00Z' }),
    );

    expect(tracking.steps.map((step) => step.status)).toEqual(['PLACED', 'ACCEPTED', 'PREPARING', 'READY']);
    expect(tracking.steps.at(-1)).toEqual({ status: 'READY', actor: 'MERCHANT' });
  });

  it('fills in the time it was placed once the order loads after a message', () => {
    const tracking = fold(
      statusMessage('PREPARING', 'MERCHANT', '2026-11-28T12:02:00Z'),
      loaded({ status: 'ACCEPTED', createdAt: '2026-11-28T12:00:00Z', updatedAt: '2026-11-28T12:01:00Z' }),
    );

    expect(tracking.steps).toEqual([
      { status: 'PLACED', at: '2026-11-28T12:00:00Z', actor: 'CUSTOMER' },
      { status: 'ACCEPTED', actor: 'MERCHANT' },
      { status: 'PREPARING', at: '2026-11-28T12:02:00Z', actor: 'MERCHANT' },
    ]);
  });

  it.each([
    ['Delivered', 'PICKED_UP', statusMessage('DELIVERED', 'COURIER', '2026-11-28T12:30:00Z')],
    ['Cancelled', 'PLACED', statusMessage('CANCELLED', 'CUSTOMER', '2026-11-28T12:01:00Z')],
  ] as const)('treats %s as final: nothing after it counts', (_, before, final) => {
    const tracking = fold(
      loaded({ status: before }),
      final,
      statusMessage('READY', 'MERCHANT', '2026-11-28T12:31:00Z'),
      statusMessage('CANCELLED', 'MERCHANT', '2026-11-28T12:31:00Z'),
      statusMessage('DELIVERED', 'COURIER', '2026-11-28T12:32:00Z'),
      arrived({ courierId: 7 }),
      loaded({ status: before }),
    );

    expect(tracking.steps.at(-1)).toEqual({ status: final.status, at: final.at, actor: final.actor });
    expect(tracking.steps.filter((step) => step.status === final.status)).toHaveLength(1);
    expect(tracking.courier).toBeUndefined();
    expect(isFinal(tracking)).toBe(true);
  });

  it('leaves the courier as it was when the order ended, whatever location arrives after', () => {
    const delivered = fold(
      loaded({ status: 'PICKED_UP' }),
      arrived({ courierId: 7, lat: 30.27, at: '2026-11-28T12:10:00Z' }),
      statusMessage('DELIVERED', 'COURIER', '2026-11-28T12:30:00Z'),
    );

    const later = track(delivered, arrived({ courierId: 9, lat: 30.29, at: '2026-11-28T12:31:00Z' }));

    expect(later.courier).toEqual(delivered.courier);
    expect(later.courier?.courierId).toBe(7);
  });

  it('is not final while the order is on its way', () => {
    expect(isFinal(fold(loaded({ status: 'PICKED_UP' })))).toBe(false);
    expect(isFinal(NOTHING_YET)).toBe(false);
  });

  it('ends a cancellation after the step it was cancelled from, even before the order is loaded', () => {
    expect(fold(statusMessage('CANCELLED', 'SYSTEM', '2026-11-28T12:05:00Z')).steps).toEqual([
      { status: 'PLACED', actor: 'CUSTOMER' },
      { status: 'CANCELLED', at: '2026-11-28T12:05:00Z', actor: 'SYSTEM' },
    ]);
    expect(
      fold(loaded({ status: 'ACCEPTED' }), statusMessage('CANCELLED', 'CUSTOMER', '2026-11-28T12:02:00Z')).steps.map(
        (step) => step.status,
      ),
    ).toEqual(['PLACED', 'ACCEPTED', 'CANCELLED']);
  });

  it('keeps who cancelled when the cancellation message arrives before the cancelled order is loaded', () => {
    const tracking = fold(
      statusMessage('CANCELLED', 'SYSTEM', '2026-11-28T12:05:00Z'),
      loaded({ status: 'CANCELLED' }),
    );

    expect(tracking.steps.at(-1)?.actor).toBe('SYSTEM');
  });

  it('learns who cancelled from a cancellation message that arrives after the cancelled order was loaded', () => {
    const tracking = fold(
      loaded({ status: 'PLACED' }),
      loaded({ status: 'CANCELLED' }),
      statusMessage('CANCELLED', 'MERCHANT', '2026-11-28T12:05:00Z'),
    );

    expect(tracking.steps).toEqual([
      { status: 'PLACED', at: '2026-11-28T12:00:00Z', actor: 'CUSTOMER' },
      { status: 'CANCELLED', at: '2026-11-28T12:05:00Z', actor: 'MERCHANT' },
    ]);
  });

  it('keeps the first cancellation message when a second names another actor', () => {
    const tracking = fold(
      statusMessage('CANCELLED', 'MERCHANT', '2026-11-28T12:05:00Z'),
      statusMessage('CANCELLED', 'CUSTOMER', '2026-11-28T12:06:00Z'),
    );

    expect(tracking.steps.at(-1)).toEqual({ status: 'CANCELLED', at: '2026-11-28T12:05:00Z', actor: 'MERCHANT' });
  });

  it('keeps the Accepted step an older load or message knows when the cancellation was folded first', () => {
    const cancelled = statusMessage('CANCELLED', 'CUSTOMER', '2026-11-28T12:05:00Z');

    expect(fold(cancelled, loaded({ status: 'ACCEPTED' })).steps).toEqual([
      { status: 'PLACED', at: '2026-11-28T12:00:00Z', actor: 'CUSTOMER' },
      { status: 'ACCEPTED', actor: 'MERCHANT' },
      { status: 'CANCELLED', at: '2026-11-28T12:05:00Z', actor: 'CUSTOMER' },
    ]);
    expect(
      fold(cancelled, statusMessage('ACCEPTED', 'MERCHANT', '2026-11-28T12:01:00Z'), loaded({ status: 'ACCEPTED' }))
        .steps,
    ).toEqual([
      { status: 'PLACED', at: '2026-11-28T12:00:00Z', actor: 'CUSTOMER' },
      { status: 'ACCEPTED', at: '2026-11-28T12:01:00Z', actor: 'MERCHANT' },
      { status: 'CANCELLED', at: '2026-11-28T12:05:00Z', actor: 'CUSTOMER' },
    ]);
  });

  it('names no actor and no time for a cancellation it only knows from the loaded order', () => {
    const tracking = fold(loaded({ status: 'CANCELLED', updatedAt: '2026-11-28T12:05:00Z' }));

    expect(tracking.steps.at(-1)).toEqual({ status: 'CANCELLED' });
    expect(labelOf(tracking)).toBe('Cancelled');
  });

  it('reads a cancellation by the system as the merchant not accepting in time', () => {
    expect(
      labelOf(fold(loaded({ status: 'PLACED' }), statusMessage('CANCELLED', 'SYSTEM', '2026-11-28T12:05:00Z'))),
    ).toBe('Cancelled: the merchant did not accept in time');
    expect(
      labelOf(fold(loaded({ status: 'PLACED' }), statusMessage('CANCELLED', 'MERCHANT', '2026-11-28T12:05:00Z'))),
    ).toBe('Cancelled');
  });

  it('reads Ready as finding a courier until a courier location arrives', () => {
    const ready = fold(loaded({ status: 'READY' }));
    expect(labelOf(ready)).toBe('Ready, finding a courier');
    expect(noteOf(ready)).toBe('Finding a courier');

    const located = track(ready, arrived({ courierId: 7, lat: 30.27, lng: -97.74 }));
    expect(labelOf(located)).toBe('Courier on the way to the merchant');
    expect(noteOf(located)).toBe('Courier on the way to the merchant');
    expect(located.courier).toMatchObject({ courierId: 7, lat: 30.27, lng: -97.74 });
  });

  it('reads Ready as a courier on the way when the loaded order already names its courier', () => {
    const assigned = fold(loaded({ status: 'READY', courierId: 7 }));

    expect(labelOf(assigned)).toBe('Courier on the way to the merchant');
    expect(noteOf(assigned)).toBe('Courier on the way to the merchant');
  });

  it('notes why the system cancelled, and nothing under other current steps', () => {
    const placed = fold(loaded({ status: 'PLACED' }));
    expect(noteOf(track(placed, statusMessage('CANCELLED', 'SYSTEM', '2026-11-28T12:05:00Z')))).toBe(
      'The merchant did not accept in time.',
    );
    expect(noteOf(track(placed, statusMessage('CANCELLED', 'CUSTOMER', '2026-11-28T12:05:00Z')))).toBeUndefined();
    expect(noteOf(fold(loaded({ status: 'PICKED_UP' })))).toBeUndefined();
    expect(noteOf(NOTHING_YET)).toBeUndefined();
  });

  it('has no status before anything has arrived', () => {
    expect(NOTHING_YET.steps).toEqual([]);
    expect(labelOf(NOTHING_YET)).toBeUndefined();
  });
});

describe('courier on the map', () => {
  const ready = loaded({ status: 'READY' });

  it('has no courier until the first courier location arrives', () => {
    expect(courierOnMap(fold(ready), 0)).toBeUndefined();
  });

  it('shows the courier where the first location puts it', () => {
    const tracking = fold(ready, arrived({ courierId: 7, lat: 30.27, lng: -97.74 }, 1_000));

    expect(courierOnMap(tracking, 1_000)).toEqual({ courierId: 7, lat: 30.27, lng: -97.74 });
  });

  it('moves the courier to each later location', () => {
    const tracking = fold(
      ready,
      arrived({ courierId: 7, lat: 30.27, at: '2026-11-28T12:10:00Z' }),
      arrived({ courierId: 7, lat: 30.28, at: '2026-11-28T12:10:05Z' }),
      arrived({ courierId: 7, lat: 30.29, at: '2026-11-28T12:10:10Z' }),
    );

    expect(courierOnMap(tracking, 0)?.lat).toBe(30.29);
  });

  it('ignores a location older than the one shown, and a repeated one, which say nothing new', () => {
    const latest = arrived({ courierId: 7, lat: 30.28, at: '2026-11-28T12:10:05Z' }, 1_000);
    const tracking = fold(
      ready,
      latest,
      arrived({ courierId: 7, lat: 30.27, at: '2026-11-28T12:10:00Z' }, 2_000),
      arrived({ courierId: 7, lat: 30.28, at: '2026-11-28T12:10:05Z' }, 20_000),
    );

    expect(courierOnMap(tracking, 0)?.lat).toBe(30.28);
    // The repeat does not keep a courier that has gone quiet looking live.
    expect(courierOnMap(tracking, 16_000)?.lastSeenSeconds).toBe(15);
  });

  it('switches to the new courier when a location from another courier arrives (Reassignment)', () => {
    const tracking = fold(
      ready,
      arrived({ courierId: 7, lat: 30.27, at: '2026-11-28T12:10:00Z' }, 1_000),
      arrived({ courierId: 9, lat: 30.25, lng: -97.75, at: '2026-11-28T12:11:00Z' }, 61_000),
    );

    expect(courierOnMap(tracking, 61_000)).toEqual({ courierId: 9, lat: 30.25, lng: -97.75 });
  });

  it('never switches back to the old courier for its location that arrives late', () => {
    const tracking = fold(
      ready,
      arrived({ courierId: 9, lat: 30.25, at: '2026-11-28T12:11:00Z' }),
      arrived({ courierId: 7, lat: 30.27, at: '2026-11-28T12:10:00Z' }),
    );

    expect(courierOnMap(tracking, 0)?.courierId).toBe(9);
  });

  it('says when the courier was last seen once no location has arrived for 15 s', () => {
    const tracking = fold(ready, arrived({ courierId: 7 }, 100_000));

    expect(courierOnMap(tracking, 114_999)?.lastSeenSeconds).toBeUndefined();
    expect(courierOnMap(tracking, 115_000)?.lastSeenSeconds).toBe(15);
    expect(courierOnMap(tracking, 120_400)?.lastSeenSeconds).toBe(20);
  });

  it('shows the courier live again when a new location arrives', () => {
    const quiet = fold(ready, arrived({ courierId: 7, at: '2026-11-28T12:10:00Z' }, 0));
    expect(courierOnMap(quiet, 30_000)?.lastSeenSeconds).toBe(30);

    const heard = track(quiet, arrived({ courierId: 7, at: '2026-11-28T12:10:31Z' }, 31_000));
    expect(courierOnMap(heard, 31_000)?.lastSeenSeconds).toBeUndefined();
  });

  it('reads a location that arrived after the clock was last read as just seen', () => {
    expect(courierOnMap(fold(ready, arrived({ courierId: 7 }, 5_000)), 4_000)?.lastSeenSeconds).toBeUndefined();
  });

  it('shows no courier once the order is delivered: there is nothing left to follow', () => {
    const tracking = fold(
      loaded({ status: 'PICKED_UP' }),
      arrived({ courierId: 7 }),
      statusMessage('DELIVERED', 'COURIER', '2026-11-28T12:30:00Z'),
    );

    expect(courierOnMap(tracking, 0)).toBeUndefined();
  });
});

describe('route strip', () => {
  const AT_THE_MERCHANT: StripLook = {
    merchant: 'current',
    pin: 'ahead',
    line: { reached: 'merchant', look: 'moving' },
  };
  const READY_WITHOUT_A_COURIER: StripLook = {
    merchant: 'passed',
    courier: 'finding',
    pin: 'ahead',
    line: { reached: 'third', look: 'moving' },
  };
  const COURIER_TO_THE_MERCHANT: StripLook = { ...READY_WITHOUT_A_COURIER, courier: 'on-the-way' };
  const ON_ITS_WAY: StripLook = {
    merchant: 'passed',
    courier: 'on-the-way',
    pin: 'ahead',
    line: { reached: 'middle', look: 'moving' },
  };
  const DELIVERED: StripLook = { merchant: 'passed', pin: 'arrived', line: { reached: 'pin', look: 'arrived' } };
  const STOPPED_AT_THE_MERCHANT: StripLook = {
    merchant: 'stopped',
    pin: 'stopped',
    line: { reached: 'merchant', look: 'stopped' },
  };
  const cancelledAfter = (reached: StripLook['line']['reached']): StripLook => ({
    merchant: 'stopped',
    courier: 'stopped',
    pin: 'stopped',
    line: { reached, look: 'stopped' },
  });
  const cancelled = statusMessage('CANCELLED', 'CUSTOMER', '2026-11-28T12:05:00Z');

  it('has no strip before anything has arrived', () => {
    expect(routeStrip(NOTHING_YET)).toBeUndefined();
  });

  it.each<[OrderStatus, StripLook]>([
    ['PLACED', AT_THE_MERCHANT],
    ['ACCEPTED', AT_THE_MERCHANT],
    ['PREPARING', AT_THE_MERCHANT],
    ['READY', READY_WITHOUT_A_COURIER],
    ['PICKED_UP', ON_ITS_WAY],
    ['DELIVERED', DELIVERED],
  ])('draws a %s order', (status, strip) => {
    expect(routeStrip(fold(loaded({ status })))).toEqual(strip);
  });

  it('draws a Ready order the same whether it was loaded or reached by message', () => {
    expect(
      routeStrip(
        fold(
          loaded({ status: 'PLACED' }),
          statusMessage('ACCEPTED', 'MERCHANT', '2026-11-28T12:01:00Z'),
          statusMessage('PREPARING', 'MERCHANT', '2026-11-28T12:02:00Z'),
          statusMessage('READY', 'MERCHANT', '2026-11-28T12:03:00Z'),
        ),
      ),
    ).toEqual(READY_WITHOUT_A_COURIER);
  });

  it('fills the courier dot once a courier location arrives or the loaded order names its courier', () => {
    expect(routeStrip(fold(loaded({ status: 'READY' }), arrived({ courierId: 7 })))).toEqual(COURIER_TO_THE_MERCHANT);
    expect(routeStrip(fold(loaded({ status: 'READY', courierId: 7 })))).toEqual(COURIER_TO_THE_MERCHANT);
  });

  it('keeps a courier location that arrives before the Ready message for when the order is Ready', () => {
    const preparing = fold(loaded({ status: 'PREPARING' }), arrived({ courierId: 7 }));
    const ready = track(preparing, statusMessage('READY', 'MERCHANT', '2026-11-28T12:03:00Z'));

    expect(routeStrip(preparing)).toEqual(AT_THE_MERCHANT);
    expect(routeStrip(ready)).toEqual(COURIER_TO_THE_MERCHANT);
  });

  it('has no strip for a courier location that arrives before the load, and uses it once the order loads', () => {
    const located = fold(arrived({ courierId: 7 }));

    expect(routeStrip(located)).toBeUndefined();
    expect(routeStrip(track(located, loaded({ status: 'READY' })))).toEqual(COURIER_TO_THE_MERCHANT);
  });

  it.each<[OrderStatus, StripLook]>([
    ['PLACED', STOPPED_AT_THE_MERCHANT],
    ['ACCEPTED', STOPPED_AT_THE_MERCHANT],
    ['PREPARING', STOPPED_AT_THE_MERCHANT],
    ['READY', cancelledAfter('third')],
    ['PICKED_UP', cancelledAfter('middle')],
  ])('stops the line where a %s order was cancelled, with no signal left', (status, strip) => {
    expect(routeStrip(fold(loaded({ status }), cancelled))).toEqual(strip);
  });

  it('stops at the merchant for an order cancelled before it loaded, or known cancelled only from its load', () => {
    expect(routeStrip(fold(cancelled))).toEqual(STOPPED_AT_THE_MERCHANT);
    expect(routeStrip(fold(loaded({ status: 'CANCELLED' })))).toEqual(STOPPED_AT_THE_MERCHANT);
  });

  it('ignores repeated and older status messages, and a message that arrives before the load', () => {
    const tracking = fold(
      statusMessage('PICKED_UP', 'COURIER', '2026-11-28T12:20:00Z'),
      loaded({ status: 'READY' }),
      statusMessage('READY', 'MERCHANT', '2026-11-28T12:03:00Z'),
      statusMessage('PICKED_UP', 'COURIER', '2026-11-28T12:20:00Z'),
    );

    expect(routeStrip(tracking)).toEqual(ON_ITS_WAY);
  });

  it('keeps a delivered strip delivered, whatever arrives after', () => {
    const tracking = fold(
      loaded({ status: 'PICKED_UP' }),
      statusMessage('DELIVERED', 'COURIER', '2026-11-28T12:30:00Z'),
      statusMessage('PICKED_UP', 'COURIER', '2026-11-28T12:20:00Z'),
      cancelled,
      arrived({ courierId: 7, at: '2026-11-28T12:31:00Z' }),
      loaded({ status: 'READY' }),
    );

    expect(routeStrip(tracking)).toEqual(DELIVERED);
  });

  it('keeps a cancelled strip where it stopped, whatever arrives after', () => {
    const tracking = fold(
      loaded({ status: 'PLACED' }),
      cancelled,
      statusMessage('ACCEPTED', 'MERCHANT', '2026-11-28T12:01:00Z'),
      statusMessage('READY', 'MERCHANT', '2026-11-28T12:03:00Z'),
      statusMessage('DELIVERED', 'COURIER', '2026-11-28T12:30:00Z'),
      arrived({ courierId: 7 }),
    );

    expect(routeStrip(tracking)).toEqual(STOPPED_AT_THE_MERCHANT);
  });
});
