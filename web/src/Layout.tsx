import { Link, NavLink, Outlet, useLocation } from 'react-router';
import { CustomerSwitcher } from './customers/CustomerSwitcher';
import { DemoBanner } from './demo/DemoBanner';
import { DEMO } from './demo/mode';
import { colorChange } from './ui/motion';
import { PageErrorBoundary } from './ui/PageErrorBoundary';

/** A header nav link: ink-2 until it names the page shown, then ink and semibold. */
const navLink = `inline-flex min-h-11 items-center text-ink-2 ${colorChange} hover:text-ink active:text-ink aria-[current=page]:font-semibold aria-[current=page]:text-ink`;

/**
 * The frame around every route: a skip link, the demo banner in the demo build, the header with the wordmark, nav and customer switcher, and the one
 * content container, where a page that fails to render shows an error banner. The header is one row, 56px on phones
 * and 64px from 1024px (docs/web/DESIGN.md, Shell); at large text sizes it wraps rather than clipping.
 */
export function Layout() {
  const { pathname } = useLocation();
  return (
    <>
      <a
        href="#main"
        className="sr-only rounded-control border border-edge bg-canvas focus:not-sr-only focus:absolute focus:top-2 focus:left-2 focus:z-10 focus:px-4 focus:py-3"
      >
        Skip to main content
      </a>
      {DEMO && <DemoBanner />}
      <header className="relative border-b border-hairline">
        <div className="mx-auto flex min-h-14 max-w-content flex-wrap items-center gap-x-4 ps-(--gutter-start) pe-(--gutter-end) sm:gap-x-6 lg:min-h-16">
          <Link
            to="/"
            className="mr-auto inline-flex min-h-11 items-center text-headline font-bold"
          >
            Dropoff
          </Link>
          <div className="flex flex-wrap items-center gap-x-4 sm:gap-x-6">
            <nav
              aria-label="Main"
              className="flex flex-wrap gap-x-4 sm:gap-x-6"
            >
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
      <main
        id="main"
        tabIndex={-1}
        className="mx-auto max-w-content ps-(--gutter-start) pe-(--gutter-end) pt-8 pb-[calc(--spacing(8)+env(safe-area-inset-bottom))]"
      >
        <PageErrorBoundary key={pathname}>
          <Outlet />
        </PageErrorBoundary>
      </main>
    </>
  );
}
