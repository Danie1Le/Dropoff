import { ringIn } from '../ui/motion';
import { describeStatus, isFinal, LIFECYCLE, type Step, type Tracking } from './liveTracking';
import { ACTOR_NAME, STEP_NAME, type OrderStatus } from './orderStatus';

const TIME = new Intl.DateTimeFormat('en-US', { hour: 'numeric', minute: '2-digit' });

/**
 * The order's statuses as a vertical timeline (docs/web/DESIGN.md, Timeline): the steps reached, each with its time
 * and actor when known, then the steps still to come. The current step carries what the customer most wants to know
 * about it: whether a courier is on the way yet, or why the order was cancelled. On the current customer's own order
 * (`yours`) their steps say "You".
 */
export function OrderTimeline({
  tracking,
  yours,
  headingRef,
}: {
  tracking: Tracking;
  yours: boolean;
  /** For focusing the heading, as the place to land when a control above it goes (it takes focus from code only). */
  headingRef?: React.Ref<HTMLHeadingElement>;
}) {
  const { steps } = tracking;
  const current = steps.at(-1);
  const upcoming =
    current?.status === 'CANCELLED' ? [] : LIFECYCLE.slice(current ? LIFECYCLE.indexOf(current.status) + 1 : 0);
  const note = describeStatus(tracking)?.note;
  // Delivered and Cancelled are still the current step, but nothing is moving, so no signal remains.
  const currentState = isFinal(tracking) ? 'final' : 'current';
  return (
    <section aria-labelledby="order-status" className="mt-8">
      <h2 id="order-status" ref={headingRef} tabIndex={-1} className="text-title-2">
        Order status
      </h2>
      {/* One list of children, keyed by status, so a step that is reached keeps its element and its dot can change. */}
      <ol aria-labelledby="order-status" className="mt-4">
        {[
          ...steps.map((step) => (
            <TimelineStep key={step.status} status={step.status} state={step === current ? currentState : 'done'}>
              <p className="text-subhead text-ink-2 tabular-nums">{detailsOf(step, yours)}</p>
              {step === current && note && <p className="mt-1">{note}</p>}
            </TimelineStep>
          )),
          ...upcoming.map((status) => (
            <TimelineStep key={status} status={status} state="upcoming">
              <p className="sr-only">Not yet</p>
            </TimelineStep>
          )),
        ]}
      </ol>
    </section>
  );
}

/**
 * Each step's dot and name: done is filled ink, the current step adds a signal ring and a semibold name. A final
 * step (Delivered, Cancelled) is current without the ring: signal marks only what is moving (docs/web/DESIGN.md).
 */
const DOT = {
  done: 'bg-ink',
  current: 'bg-ink ring-2 ring-signal ring-offset-2 ring-offset-canvas',
  final: 'bg-ink',
  upcoming: 'border border-ink-2',
};
const NAME = { done: '', current: 'font-semibold', final: 'font-semibold', upcoming: 'text-ink-2' };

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
    <li
      aria-labelledby={nameId}
      aria-current={state === 'current' || state === 'final' ? 'step' : undefined}
      className="group flex gap-3"
    >
      <div aria-hidden="true" className="flex w-4 flex-col items-center">
        <span className="flex h-6 items-center">
          <span className={`size-3 rounded-full ${ringIn} ${DOT[state]}`} />
        </span>
        <span className="w-px grow bg-hairline group-last:hidden" />
      </div>
      <div className="pb-6 group-last:pb-0">
        <p id={nameId} className={NAME[state]}>
          {STEP_NAME[status]}
        </p>
        {children}
      </div>
    </li>
  );
}

/** "12:01 PM · Merchant": when the step happened and who did it, as far as they are known; "You" for your own steps. */
function detailsOf(step: Step, yours: boolean): string {
  const actor = step.actor === 'CUSTOMER' && yours ? 'You' : step.actor && ACTOR_NAME[step.actor];
  return [step.at && TIME.format(new Date(step.at)), actor].filter(Boolean).join(' · ');
}
