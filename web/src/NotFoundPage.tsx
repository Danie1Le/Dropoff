import { Link } from 'react-router';

/** Shown for any URL the app has no route for, since nginx answers every unknown path with the app. */
export function NotFoundPage() {
  return (
    <>
      <title>Page not found · Dropoff</title>
      <h1 className="text-h1 font-medium">Page not found</h1>
      <p className="mt-4">
        There is nothing at this address.{' '}
        <Link to="/" className="text-accent hover:underline">
          Browse merchants
        </Link>
      </p>
    </>
  );
}
