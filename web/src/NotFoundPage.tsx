import { Link } from 'react-router';
import { textLink } from './ui/link';

/**
 * Shown for any URL the app has no route for, since nginx answers every unknown path with the app; a route whose
 * address names a merchant or order that does not exist shows it with its own heading ("Order not found") and, when
 * there is more to say, its own `reason`.
 */
export function NotFoundPage({
  heading = 'Page not found',
  reason = 'There is nothing at this address.',
}: {
  heading?: string;
  reason?: string | undefined;
}) {
  return (
    <>
      <title>{`${heading} · Dropoff`}</title>
      <h1 className="text-title-1">{heading}</h1>
      <p className="mt-4">
        {reason}{' '}
        <Link to="/" className={textLink}>
          Browse merchants
        </Link>
      </p>
    </>
  );
}
