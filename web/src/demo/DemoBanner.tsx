import { textLink } from '../ui/link';

const REPO = 'https://github.com/Danie1Le/Dropoff';

/** The narrated film as the site serves it, so it plays. Only the Pages workflow adds the file, not a local build. */
const FILM = `${import.meta.env.BASE_URL}media/dropoff-explained.mp4`;

/**
 * The line at the top of every page of the demo build: what a visitor is looking at is simulated in their browser,
 * and where the real system and its measured results are.
 */
export function DemoBanner() {
  return (
    <aside aria-label="Demo mode" className="border-b border-hairline bg-raised">
      <p className="mx-auto max-w-content py-2 ps-(--gutter-start) pe-(--gutter-end) text-footnote text-ink-2">
        <strong className="text-ink">Demo mode:</strong> simulated data running in your browser, sped up so an order is
        delivered in about 30 seconds. The real system is three Spring Boot services talking over Kafka; see{' '}
        <a href={FILM} className={textLink}>
          the film
        </a>
        ,{' '}
        <a href={`${REPO}/blob/main/docs/perf/crash-test.md`} className={textLink}>
          the crash test
        </a>{' '}
        and{' '}
        <a href={REPO} className={textLink}>
          the code
        </a>
        .
      </p>
    </aside>
  );
}
