import type { Actor, OrderStatus } from '../orders/orderStatus';
import { distanceMeters, type DemoCourier, type Point } from './world';

/**
 * One order's way through the demo, as a schedule: the merchant accepts, prepares and readies it, dispatch assigns the
 * nearest free courier, who drives to the merchant, picks up and drives to the delivery location. Everything is a pure
 * function of the schedule and a time, so a reload or a second tab sees the same order in the same place.
 *
 * The real system takes minutes (merchant bots wait 5 to 20 s a step, couriers drive at about 30 km/h); the demo
 * squeezes the whole flow into about 30 s so a visitor sees it end to end.
 */
export interface Journey {
  /** When the order was placed (ms since the epoch). */
  placedAt: number;
  courierId: number;
  /** Where the courier sets off from when assigned. */
  courierStart: Point;
  merchant: Point;
  drop: Point;
  /** When the customer cancelled it (ms since the epoch), if they did. */
  cancelledAt?: number;
}

/** Milliseconds after placing when each step happens. */
export const AFTER = {
  ACCEPTED: 3_000,
  PREPARING: 6_000,
  READY: 10_000,
  /** Dispatch has offered the delivery and the courier accepted: locations start. */
  COURIER_ASSIGNED: 11_000,
  PICKED_UP: 18_000,
  DELIVERED: 29_000,
} as const;

/** A status the order reached, who moved it there, and when (ms since the epoch). */
export interface StatusEvent {
  status: OrderStatus;
  actor: Actor;
  at: number;
}

const LIFECYCLE: readonly (Omit<StatusEvent, 'at'> & { after: number })[] = [
  { status: 'PLACED', actor: 'CUSTOMER', after: 0 },
  { status: 'ACCEPTED', actor: 'MERCHANT', after: AFTER.ACCEPTED },
  { status: 'PREPARING', actor: 'MERCHANT', after: AFTER.PREPARING },
  { status: 'READY', actor: 'MERCHANT', after: AFTER.READY },
  { status: 'PICKED_UP', actor: 'COURIER', after: AFTER.PICKED_UP },
  { status: 'DELIVERED', actor: 'COURIER', after: AFTER.DELIVERED },
];

/** Every status the order goes through, in order, ending in Cancelled when the customer cancelled it. */
export function statusEvents(journey: Journey): StatusEvent[] {
  const { placedAt, cancelledAt } = journey;
  const events = LIFECYCLE.map(({ status, actor, after }) => ({ status, actor, at: placedAt + after })).filter(
    (event) => cancelledAt === undefined || event.at <= cancelledAt,
  );
  return cancelledAt === undefined ? events : [...events, { status: 'CANCELLED', actor: 'CUSTOMER', at: cancelledAt }];
}

/** The order's status at `now`: the last status reached by then (Placed from the moment it was placed). */
export function statusAt(journey: Journey, now: number): OrderStatus {
  const reached = statusEvents(journey).filter((event) => event.at <= now);
  return reached.at(-1)?.status ?? 'PLACED';
}

/** When the order last changed: its last status, or its courier's assignment when that came later. */
export function updatedAt(journey: Journey, now: number): number {
  const lastStatus = statusEvents(journey).filter((event) => event.at <= now).at(-1)?.at ?? journey.placedAt;
  const assigned = courierIdAt(journey, now) === undefined ? 0 : journey.placedAt + AFTER.COURIER_ASSIGNED;
  return Math.max(lastStatus, assigned);
}

/** Whether the customer may still cancel at `now`: order-service allows it from Placed or Accepted only. */
export function cancellable(journey: Journey, now: number): boolean {
  const status = statusAt(journey, now);
  return status === 'PLACED' || status === 'ACCEPTED';
}

/** The courier assigned at `now`, or undefined before dispatch has assigned one (and for a cancelled order). */
export function courierIdAt(journey: Journey, now: number): number | undefined {
  if (journey.cancelledAt !== undefined) return undefined;
  return now >= journey.placedAt + AFTER.COURIER_ASSIGNED ? journey.courierId : undefined;
}

/**
 * Where the courier is at `now`, while there is one to show: from assignment to delivery, on a straight line to the
 * merchant and then on to the delivery location, as the simulator's couriers drive.
 */
export function courierAt(journey: Journey, now: number): Point | undefined {
  if (courierIdAt(journey, now) === undefined) return undefined;
  const elapsed = now - journey.placedAt;
  if (elapsed >= AFTER.DELIVERED) return undefined;
  if (elapsed < AFTER.PICKED_UP) {
    return between(journey.courierStart, journey.merchant, progress(elapsed, AFTER.COURIER_ASSIGNED, AFTER.PICKED_UP));
  }
  return between(journey.merchant, journey.drop, progress(elapsed, AFTER.PICKED_UP, AFTER.DELIVERED));
}

/** When the courier is busy with this order: from assignment until delivery (ms since the epoch). */
export function busyUntil(journey: Journey): number {
  return journey.cancelledAt === undefined ? journey.placedAt + AFTER.DELIVERED : journey.placedAt;
}

/**
 * The courier dispatch would offer an order at `merchant` placed at `placedAt`: the nearest one not busy with another
 * order by the time this one is ready, as dispatch picks the nearest available courier (ties go to the lower id).
 * Falls back to the nearest of all when every courier is busy.
 */
export function nearestFreeCourier(
  couriers: readonly DemoCourier[],
  merchant: Point,
  placedAt: number,
  others: readonly Journey[],
): DemoCourier {
  const readyAt = placedAt + AFTER.COURIER_ASSIGNED;
  const busy = new Set(others.filter((other) => busyUntil(other) > readyAt).map((other) => other.courierId));
  const free = couriers.filter((courier) => !busy.has(courier.id));
  const pool = free.length > 0 ? free : couriers;
  const [nearest] = [...pool].sort(
    (a, b) => distanceMeters(a.home, merchant) - distanceMeters(b.home, merchant) || a.id - b.id,
  );
  if (!nearest) throw new Error('The demo world has no couriers');
  return nearest;
}

function progress(elapsed: number, from: number, to: number): number {
  return Math.min(1, Math.max(0, (elapsed - from) / (to - from)));
}

function between(a: Point, b: Point, t: number): Point {
  return { lat: a.lat + (b.lat - a.lat) * t, lng: a.lng + (b.lng - a.lng) * t };
}
