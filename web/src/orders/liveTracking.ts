import type { Order } from '../api/clients';
import { FINDING_A_COURIER, SYSTEM_CANCELLATION, statusText, type Actor, type OrderStatus } from './orderStatus';

/** The `STATUS` message on `/topic/orders/{id}`: the order moved to `status`, by `actor`, at `at` (ISO instant). */
export interface StatusMessage {
  type: 'STATUS';
  orderId: number;
  status: OrderStatus;
  actor: Actor;
  at: string;
}

/** The `LOCATION` message on `/topic/orders/{id}`: the order's courier was at lat/lng at `at` (Courier Location). */
export interface LocationMessage {
  type: 'LOCATION';
  orderId: number;
  courierId: number;
  lat: number;
  lng: number;
  at: string;
}

/** A message on an order's topic. */
export type LiveMessage = StatusMessage | LocationMessage;

/**
 * A Courier Location as it reached the page: the message, and when it arrived by this browser's clock (ms since the
 * epoch). Whether the courier has gone quiet is judged by arrival, not by the message's `at`, so a browser clock that
 * differs from the services' cannot fade a live courier.
 */
export type ReceivedCourierLocation = LocationMessage & { receivedAt: number };

/** What the fold takes in: each live message, and the order each time it is loaded over REST. */
export type TrackingEvent = StatusMessage | ReceivedCourierLocation | { type: 'ORDER'; order: Order };

/**
 * One step of the timeline: a status the order reached, with its time and actor when they are known. Times come from
 * STATUS messages, and Placed's from the order's `createdAt`; never from `updatedAt`, which also changes when a courier
 * is assigned or unassigned.
 */
export interface Step {
  status: OrderStatus;
  at?: string | undefined;
  actor?: Actor | undefined;
}

/**
 * Everything the order page shows while tracking an order live (spec #163): the order as last loaded, the statuses it
 * has reached in lifecycle order (the last is the current one), and its courier's latest location.
 */
export interface Tracking {
  order?: Order;
  steps: Step[];
  courier?: ReceivedCourierLocation;
}

/** Tracking before the order has loaded and before any message has arrived. */
export const NOTHING_YET: Tracking = { steps: [] };

/** The lifecycle a delivered order goes through; a cancelled order leaves it after Placed or Accepted. */
export const LIFECYCLE: readonly OrderStatus[] = ['PLACED', 'ACCEPTED', 'PREPARING', 'READY', 'PICKED_UP', 'DELIVERED'];

/**
 * Who moves an order into each status of the lifecycle (order-service's OrderCommand), so a step known only from the
 * loaded order still names its actor. Any of three actors can cancel, so a cancellation's actor comes only from its
 * message.
 */
const ACTOR_OF: Partial<Record<OrderStatus, Actor>> = {
  PLACED: 'CUSTOMER',
  ACCEPTED: 'MERCHANT',
  PREPARING: 'MERCHANT',
  READY: 'MERCHANT',
  PICKED_UP: 'COURIER',
  DELIVERED: 'COURIER',
};

/**
 * The live tracking fold: folds one event into the tracking. Pure, so the rules are unit tested directly (spec #163,
 * testing seam 3). The status never moves backwards: a repeated or older status, from a message or from a reloaded
 * order, is ignored, and once the order is Delivered or Cancelled nothing moves it on (a cancelled order can still learn
 * it had been accepted). So messages and loads may arrive in any order, a message before the first load included.
 * The courier is wherever the newest location (by its `at`) puts it, whichever courier sent it: a location from
 * another courier means the order was reassigned, and an older or repeated location is ignored, as is any location
 * once the order is final: the courier is left as it was when the order ended.
 */
export function track(tracking: Tracking, event: TrackingEvent): Tracking {
  switch (event.type) {
    case 'STATUS':
      return {
        ...tracking,
        steps: advance(tracking.steps, { status: event.status, at: event.at, actor: event.actor }),
      };
    case 'LOCATION': {
      const newer = !tracking.courier || Date.parse(event.at) > Date.parse(tracking.courier.at);
      return newer && !isFinal(tracking) ? { ...tracking, courier: event } : tracking;
    }
    case 'ORDER': {
      const { order } = event;
      const steps = order.status
        ? advance(tracking.steps, { status: order.status, actor: ACTOR_OF[order.status] })
        : tracking.steps;
      // The order says when it was placed, which a step filled in from a later message does not know.
      return {
        ...tracking,
        order,
        steps: steps.map((step) => (step.status === 'PLACED' && !step.at ? { ...step, at: order.createdAt } : step)),
      };
    }
  }
}

/** Whether the order is Delivered or Cancelled, after which live tracking has nothing more to follow. */
export function isFinal(tracking: Tracking): boolean {
  return isFinalStatus(tracking.steps.at(-1)?.status);
}

/** Whether an order in this status is Delivered or Cancelled, so it changes no more. */
export function isFinalStatus(status: OrderStatus | undefined): boolean {
  return status === 'DELIVERED' || status === 'CANCELLED';
}

/** How long a courier may go without a location before the map shows it as last seen (spec #163). */
const QUIET_AFTER_MS = 15_000;

/** The courier as the map draws it: where it is, and, once it has gone quiet, how many seconds ago it was last seen. */
export interface CourierOnMap {
  courierId: number;
  lat: number;
  lng: number;
  lastSeenSeconds?: number;
}

/**
 * The courier to draw at `now` (ms since the epoch, the browser's clock), or `undefined` before the first location and
 * once the order is final. The backend says nothing when a courier is unassigned, so a courier with no location for
 * 15 s is shown as last seen rather than removed.
 */
export function courierOnMap(tracking: Tracking, now: number): CourierOnMap | undefined {
  const { courier } = tracking;
  if (!courier || isFinal(tracking)) return undefined;
  const quietFor = now - courier.receivedAt;
  const shown = { courierId: courier.courierId, lat: courier.lat, lng: courier.lng };
  return quietFor < QUIET_AFTER_MS ? shown : { ...shown, lastSeenSeconds: Math.floor(quietFor / 1000) };
}

/** The current status in words: a `label` for the status text, and a `note` the timeline adds under the step. */
export interface StatusWords {
  label: string;
  note?: string;
}

/**
 * The current status in words, on `statusText`'s wording (docs/web/DESIGN.md, Copy voice): a Ready order's courier
 * is on the way once a courier location has arrived (or the loaded order already names its courier), and a
 * cancellation by the system says the merchant did not accept in time.
 */
export function describeStatus(tracking: Tracking): StatusWords | undefined {
  const current = tracking.steps.at(-1);
  if (!current) return undefined;
  if (current.status === 'READY') {
    const onTheWay = courierAssigned(tracking);
    const label = statusText('READY', onTheWay);
    return { label, note: onTheWay ? label : FINDING_A_COURIER };
  }
  if (current.status === 'CANCELLED' && current.actor === 'SYSTEM') return SYSTEM_CANCELLATION;
  return { label: statusText(current.status) };
}

/**
 * Whether a courier has taken the delivery: a courier location has arrived, the loaded order names its courier, or
 * the order has been picked up (an order loaded before its courier was assigned may learn that only from a message).
 */
export function courierAssigned(tracking: Tracking): boolean {
  return (
    tracking.courier !== undefined || tracking.order?.courierId != null || tracking.steps.at(-1)?.status === 'PICKED_UP'
  );
}

/** A fixed place on the route strip: its merchant end, its left third, its middle, or its delivery pin end. */
export type StripPlace = 'merchant' | 'third' | 'middle' | 'pin';

/**
 * The route strip's look (docs/web/DESIGN.md, The route strip): the merchant square, the courier dot (absent before
 * Ready and once delivered), the delivery pin, and the line from the merchant to the place the order has `reached`
 * (where the courier dot sits). A `moving` line is signal over a dotted line on to the pin, an `arrived` one solid
 * ink, and a `stopped` one dashed ink-2 with nothing after it.
 */
export interface StripLook {
  merchant: 'current' | 'passed' | 'stopped';
  courier?: 'finding' | 'on-the-way' | 'stopped';
  pin: 'ahead' | 'arrived' | 'stopped';
  line: { reached: StripPlace; look: 'moving' | 'arrived' | 'stopped' };
}

/** Where on the strip an order is at each status. */
const REACHED: Record<OrderStatus, StripPlace> = {
  PLACED: 'merchant',
  ACCEPTED: 'merchant',
  PREPARING: 'merchant',
  READY: 'third',
  PICKED_UP: 'middle',
  DELIVERED: 'pin',
  CANCELLED: 'merchant',
};

/**
 * The route strip for the tracking, or `undefined` before anything has arrived. Pure, on the fold's own steps, so a
 * repeated, older or late message moves it no more than it moves the timeline, and a cancelled strip stops at the
 * step the order was cancelled from.
 */
export function routeStrip(tracking: Tracking): StripLook | undefined {
  const { steps } = tracking;
  const current = steps.at(-1)?.status;
  if (!current) return undefined;
  if (current === 'CANCELLED') {
    const reached = REACHED[steps.at(-2)?.status ?? 'PLACED'];
    return {
      merchant: 'stopped',
      ...(reached !== 'merchant' && { courier: 'stopped' }),
      pin: 'stopped',
      line: { reached, look: 'stopped' },
    };
  }
  if (current === 'DELIVERED') return { merchant: 'passed', pin: 'arrived', line: { reached: 'pin', look: 'arrived' } };
  const reached = REACHED[current];
  if (reached === 'merchant') return { merchant: 'current', pin: 'ahead', line: { reached, look: 'moving' } };
  return {
    merchant: 'passed',
    courier: courierAssigned(tracking) ? 'on-the-way' : 'finding',
    pin: 'ahead',
    line: { reached, look: 'moving' },
  };
}

/** Steps on to `step` unless it is not ahead of the current one, filling in the lifecycle steps passed on the way. */
function advance(steps: Step[], step: Step): Step[] {
  const last = steps.at(-1);
  // An order is cancelled only from Placed or Accepted (order-service's OrderStatusRules). A cancellation folded before
  // an older load or message can still learn the order had been accepted, and one known only from a load (with no
  // actor) learns who cancelled from its message; nothing else changes a final order.
  if (last?.status === 'CANCELLED') {
    if (step.status === 'CANCELLED') return step.actor && !last.actor ? [...steps.slice(0, -1), step] : steps;
    const learnsAccepted = step.status === 'ACCEPTED' && !steps.some((known) => known.status === 'ACCEPTED');
    return learnsAccepted ? [...steps.slice(0, -1), step, last] : steps;
  }
  const current = last?.status;
  if (current === 'DELIVERED') return steps;
  const from = current ? LIFECYCLE.indexOf(current) : -1;
  // A cancellation comes after whatever step the order was in, and an order is always placed before it is cancelled.
  const to = step.status === 'CANCELLED' ? Math.max(from + 1, 1) : LIFECYCLE.indexOf(step.status);
  if (to <= from) return steps;
  const passed = LIFECYCLE.slice(from + 1, to).map((status) => ({ status, actor: ACTOR_OF[status] }));
  return [...steps, ...passed, step];
}
