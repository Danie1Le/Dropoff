import { courierDotLook, FORK_PATH, PIN_HOLE, PIN_PATH, SQUARE_RADIUS } from '../map/markers';
import { stripAdvance } from '../ui/motion';
import type { StripLook, StripPlace } from './liveTracking';

/** For each place on the strip: how far the filled line runs to it, and the courier dot's place there. */
const PLACE: Record<StripPlace, { fill: string; courier: string }> = {
  merchant: { fill: 'w-0', courier: 'left-0' },
  third: { fill: 'w-1/3', courier: 'left-1/3' },
  middle: { fill: 'w-1/2', courier: 'left-1/2' },
  pin: { fill: 'w-full', courier: 'left-full' },
};

const LINE = {
  moving: 'border-solid border-signal',
  arrived: 'border-solid border-ink',
  stopped: 'border-dashed border-ink-2',
};

/** A courier still being found, or where a cancelled order stopped, is a hollow ring the size of the courier dot. */
const ring = 'block size-4 rounded-full border-2 bg-canvas';
const COURIER = {
  finding: `${ring} border-signal`,
  'on-the-way': courierDotLook,
  stopped: `${ring} border-ink-2`,
};

/** The end glyphs are ink, or ink-2 once the order has stopped. */
const inkOf = (look: string) => (look === 'stopped' ? 'text-ink-2' : 'text-ink');

/**
 * The route strip (docs/web/DESIGN.md, The route strip): merchant square, courier dot and delivery pin on one line,
 * drawn with the map's glyphs, the line filling as the order moves. It is the map reduced to one line, hidden from
 * assistive technology: the status line and the timeline say the same in words. Its look comes from `routeStrip`.
 */
export function RouteStrip({ strip }: { strip: StripLook }) {
  const { merchant, courier, pin, line } = strip;
  return (
    <div aria-hidden="true" className="relative mt-4 h-8">
      {/* The line runs between the centres of the end glyphs, 12 px in from each side. */}
      <div className="absolute inset-x-3 top-1/2">
        {line.look !== 'stopped' && (
          <span className="absolute inset-x-0 -translate-y-1/2 border-t-2 border-dotted border-ink-2" />
        )}
        <span
          className={`absolute left-0 -translate-y-1/2 border-t-2 transition-[width] ${stripAdvance} ${PLACE[line.reached].fill} ${LINE[line.look]}`}
        />
        <MerchantGlyph look={merchant} />
        {courier && (
          <span className={`absolute top-0 -translate-1/2 transition-[left] ${stripAdvance} ${PLACE[line.reached].courier}`}>
            <span className={COURIER[courier]} />
          </span>
        )}
        <PinGlyph look={pin} />
      </div>
    </div>
  );
}

/** The merchant's square, as on the map; a signal ring while the order is at the merchant. */
function MerchantGlyph({ look }: { look: StripLook['merchant'] }) {
  return (
    <svg viewBox="-6 -6 40 40" className={`absolute top-0 left-0 size-6 -translate-1/2 ${inkOf(look)}`}>
      {/* The ring's 3px stroke is centred 4.5px outside the square, so its corners round 3px wider. */}
      {look === 'current' && (
        <rect x="-4.5" y="-4.5" width="37" height="37" rx={SQUARE_RADIUS + 3} strokeWidth="3" className="fill-canvas stroke-signal" />
      )}
      <rect width="28" height="28" rx={SQUARE_RADIUS} fill="currentColor" />
      <path d={FORK_PATH} fill="none" strokeWidth="2" strokeLinecap="round" className="stroke-canvas" />
    </svg>
  );
}

/** The delivery pin, as on the map: an outline until the order arrives, then filled. */
function PinGlyph({ look }: { look: StripLook['pin'] }) {
  return (
    <svg viewBox="-2 -2 32 40" className={`absolute top-0 left-full h-5 w-4 -translate-1/2 ${inkOf(look)}`}>
      {look === 'arrived' ? (
        <>
          <path d={PIN_PATH} fill="currentColor" />
          <circle {...PIN_HOLE} className="fill-canvas" />
        </>
      ) : (
        <>
          <path d={PIN_PATH} strokeWidth="3" className="fill-canvas stroke-current" />
          {/* The outline pin's dot sits in the same hole, 1px smaller, clear of the 3px outline. */}
          <circle cx={PIN_HOLE.cx} cy={PIN_HOLE.cy} r={PIN_HOLE.r - 1} fill="currentColor" />
        </>
      )}
    </svg>
  );
}
