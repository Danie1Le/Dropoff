import { Link } from 'react-router';
import { textLink } from './ui/link';

/**
 * Shown for any URL the app has no route for, since nginx answers every unknown path with the app; a route whose
 * address names a merchant or order that does not exist shows it with its own heading ("Order not found").
 */
export function NotFoundPage({ heading = 'Page not found' }: { heading?: string }) {
  return (
    <>
      <title>{`${heading} · Dropoff`}</title>
      <h1 className="text-h1 font-medium">{heading}</h1>
      <p className="mt-4">
        There is nothing at this address.{' '}
        <Link to="/" className={textLink}>
          Browse merchants
        </Link>
      </p>
    </>
  );
}
