import { Link, NavLink, Outlet } from 'react-router';
import { CustomerSwitcher } from './customers/CustomerSwitcher';

/** A header nav link: muted until it names the page shown. */
const navLink = 'inline-flex min-h-11 items-center text-muted hover:text-ink aria-[current=page]:text-ink';

/**
 * The frame around every route: a skip link, the header with the wordmark, nav and customer switcher, and the one
 * content container.
 */
export function Layout() {
  return (
    <>
      <a
        href="#main"
        className="sr-only rounded-control border border-line bg-bg focus:not-sr-only focus:absolute focus:top-2 focus:left-2 focus:z-10 focus:px-4 focus:py-3"
      >
        Skip to main content
      </a>
      <header className="relative border-b border-line">
        <div className="mx-auto flex min-h-16 max-w-content flex-wrap items-center justify-between gap-x-6 px-4 sm:px-6">
          <Link to="/" className="inline-flex min-h-11 items-center text-lg font-medium">
            Dropoff
          </Link>
          <div className="flex flex-wrap items-center gap-x-6">
            <nav aria-label="Main" className="flex gap-x-6">
              <NavLink to="/" end className={navLink}>
                Merchants
              </NavLink>
              <NavLink to="/orders" end className={navLink}>
                Your orders
              </NavLink>
            </nav>
            <CustomerSwitcher />
          </div>
        </div>
      </header>
      <main id="main" tabIndex={-1} className="mx-auto max-w-content px-4 py-8 sm:px-6">
        <Outlet />
      </main>
    </>
  );
}
