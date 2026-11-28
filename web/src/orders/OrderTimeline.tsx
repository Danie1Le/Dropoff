import { describeStatus, LIFECYCLE, type Actor, type Step, type Tracking } from './liveTracking';
import type { OrderStatus } from './orderStatus';

const STEP_NAME: Record<OrderStatus, string> = {
  PLACED: 'Placed',
  ACCEPTED: 'Accepted',
  PREPARING: 'Preparing',
  READY: 'Ready',
  PICKED_UP: 'Picked up',
  DELIVERED: 'Delivered',
  CANCELLED: 'Cancelled',
};

const ACTOR_NAME: Record<Actor, string> = {
  CUSTOMER: 'Customer',
  MERCHANT: 'Merchant',
  COURIER: 'Courier',
  SYSTEM: 'System',
};

const TIME = new Intl.DateTimeFormat('en-US', { hour: 'numeric', minute: '2-digit' });

/**
 * The order's statuses as a vertical timeline (DESIGN.md, Timeline): the steps reached, each with its time and actor
 * when known, then the steps still to come. The current step carries what the customer most wants to know about it:
 * whether a courier is on the way yet, or why the order was cancelled.
 */
export function OrderTimeline({
  tracking,
  headingRef,
}: {
  tracking: Tracking;
  /** For focusing the heading, as the place to land when a control above it goes (it takes focus from code only). */
  headingRef?: React.Ref<HTMLHeadingElement>;
}) {
  const { steps } = tracking;
  const current = steps.at(-1);
  const upcoming =
    current?.status === 'CANCELLED' ? [] : LIFECYCLE.slice(current ? LIFECYCLE.indexOf(current.status) + 1 : 0);
  const note = describeStatus(tracking)?.note;
  return (
    <section aria-labelledby="order-status" className="mt-8">
      <h2 id="order-status" ref={headingRef} tabIndex={-1} className="text-2xl font-medium">
        Order status
      </h2>
      <ol aria-labelledby="order-status" className="mt-4">
        {steps.map((step) => (
          <TimelineStep key={step.status} status={step.status} state={step === current ? 'current' : 'done'}>
            <p className="text-sm text-muted tabular-nums">{detailsOf(step)}</p>
            {step === current && note && <p className="mt-1">{note}</p>}
          </TimelineStep>
        ))}
        {upcoming.map((status) => (
          <TimelineStep key={status} status={status} state="upcoming">
            <p className="sr-only">Not yet</p>
          </TimelineStep>
        ))}
      </ol>
    </section>
  );
}

const DOT = {
  done: 'bg-ink',
  current: 'bg-accent ring-2 ring-accent ring-offset-2 ring-offset-bg',
  upcoming: 'border border-muted',
};

/** One step: its dot on the line, its name, and whatever the caller says about it. */
function TimelineStep({
  status,
  state,
  children,
}: {
  status: OrderStatus;
  state: keyof typeof DOT;
  children: React.ReactNode;
}) {
  const nameId = `step-${status}`;
  return (
    <li aria-labelledby={nameId} aria-current={state === 'current' ? 'step' : undefined} className="group flex gap-3">
      <div aria-hidden="true" className="flex w-4 flex-col items-center">
        <span className="flex h-6 items-center">
          <span className={`size-3 rounded-full ${DOT[state]}`} />
        </span>
        <span className="w-px grow bg-line group-last:hidden" />
      </div>
      <div className="pb-6 group-last:pb-0">
        <p
          id={nameId}
          className={`font-medium ${state === 'current' ? 'text-accent' : state === 'upcoming' ? 'text-muted' : ''}`}
        >
          {STEP_NAME[status]}
        </p>
        {children}
      </div>
    </li>
  );
}

/** "12:01 PM · Merchant": when the step happened and who did it, as far as they are known. */
function detailsOf(step: Step): string {
  return [step.at && TIME.format(new Date(step.at)), step.actor && ACTOR_NAME[step.actor]].filter(Boolean).join(' · ');
}
