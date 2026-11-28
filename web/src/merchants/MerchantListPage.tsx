import { keepPreviousData, useQuery, type UseQueryResult } from '@tanstack/react-query';
import { useEffect, useRef } from 'react';
import { Link, useSearchParams } from 'react-router';
import { merchantApi } from '../api/clients';
import type { components } from '../api/generated/merchant';

type MerchantPage = components['schemas']['PagedModelMerchantResponse'];

/** Merchants per page: fills whole rows of the one-, two- and three-column grid. */
const PAGE_SIZE = 12;

/** The secondary button style (1px line, ink text), on a button or a link. */
const secondaryButton =
  'inline-flex min-h-11 w-full items-center justify-center rounded-full border border-line px-6 font-medium text-ink ' +
  'transition duration-150 ease-out hover:bg-surface active:scale-[0.98] sm:w-auto';

/** The 1-based page in the address (`?page=2`); anything that is not a page merchant-service accepts reads as 1. */
function pageFrom(params: URLSearchParams): number {
  const page = Number(params.get('page'));
  // merchant-service takes a zero-based page that fits a Java int.
  return Number.isInteger(page) && page >= 1 && page <= 2 ** 31 ? page : 1;
}

/** The merchant list (M9-1): every merchant with its address and whether it is open, a page at a time. */
export function MerchantListPage() {
  const [searchParams] = useSearchParams();
  const page = pageFrom(searchParams);
  const merchants = useQuery({
    queryKey: ['merchants', page],
    queryFn: async () => {
      const { data, response } = await merchantApi.GET('/merchants', {
        params: { query: { page: page - 1, size: PAGE_SIZE } },
      });
      if (!data) throw new Error(`GET /merchants answered ${String(response.status)}`);
      return data;
    },
    placeholderData: keepPreviousData,
  });
  const heading = useFocusOnPageChange(merchants.data?.page.number);

  return (
    <>
      <title>Merchants · Dropoff</title>
      <h1 ref={heading} tabIndex={-1} className="text-h1 font-medium">
        Merchants
      </h1>
      <div className="mt-8">
        <MerchantResults merchants={merchants} />
      </div>
    </>
  );
}

/**
 * Returns a ref for the heading to focus when the page shown changes (not when the first one arrives). The paging link
 * the user pressed can disappear with the new page (no "Next page" on the last one), which would drop focus to the
 * document; focusing the heading keeps their place and scrolls the new page to its top.
 */
function useFocusOnPageChange(shownPage: number | undefined) {
  const heading = useRef<HTMLHeadingElement>(null);
  const previous = useRef(shownPage);
  useEffect(() => {
    if (shownPage !== undefined && previous.current !== undefined && shownPage !== previous.current) {
      heading.current?.focus();
    }
    previous.current = shownPage;
  }, [shownPage]);
  return heading;
}

/** Whatever the list request has produced so far: placeholders, an error, an empty state or a page of merchants. */
function MerchantResults({ merchants }: { merchants: UseQueryResult<MerchantPage> }) {
  // aria-disabled, not disabled, so the button keeps focus while it reloads. Reloading from the error banner shows
  // the loading placeholders (a failed query with no data goes back to pending); the empty state keeps its data.
  const reload = (
    <div className="mt-4 flex flex-col gap-3 sm:flex-row sm:items-center">
      <button
        type="button"
        aria-disabled={merchants.isFetching}
        className={`${secondaryButton} aria-disabled:opacity-40`}
        onClick={() => {
          if (!merchants.isFetching) void merchants.refetch();
        }}
      >
        Reload merchants
      </button>
      {merchants.isFetching && <p role="status">Loading merchants</p>}
    </div>
  );

  if (merchants.isPending) return <Loading />;
  if (merchants.isError) {
    return (
      <div role="alert" className="rounded-panel border border-danger bg-surface p-4 text-danger">
        <p>Merchants could not be loaded; check that the services are running, then reload them.</p>
        {reload}
      </div>
    );
  }
  const { content, page: meta } = merchants.data;
  if (meta.totalElements === 0) {
    // The demo seeds merchants shortly after the services start, so reloading is the useful next step.
    return (
      <div>
        <p>There are no merchants yet.</p>
        {reload}
      </div>
    );
  }
  if (content.length === 0) {
    return (
      <p>
        This page is past the last merchant.{' '}
        <Link to="?page=1" className="text-accent hover:underline">
          Go to the first page
        </Link>
      </p>
    );
  }
  return (
    <>
      <ul aria-busy={merchants.isPlaceholderData} className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
        {content.map((m) => (
          <li
            key={m.id}
            aria-labelledby={`merchant-${String(m.id)}`}
            className="flex flex-col gap-2 rounded-card border border-line bg-surface p-6"
          >
            <div className="flex items-start justify-between gap-4">
              <h2 id={`merchant-${String(m.id)}`} className="text-2xl font-medium">
                {m.name}
              </h2>
              <span
                className={`mt-1 shrink-0 rounded-full border border-line px-3 py-1 text-label font-medium ${
                  m.open ? 'text-ink' : 'text-muted'
                }`}
              >
                {m.open ? 'Open' : 'Closed'}
              </span>
            </div>
            <p>{m.address}</p>
          </li>
        ))}
      </ul>
      {/* Numbered from the page shown, not the address, so it stays true while the next page loads. */}
      <PageLinks page={meta.number + 1} totalPages={meta.totalPages} />
    </>
  );
}

/** "Page 2 of 3" with links to the pages either side, kept in the address so a page can be reloaded or shared. */
function PageLinks({ page, totalPages }: { page: number; totalPages: number }) {
  return (
    <nav aria-label="Merchant pages" className="mt-8 flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
      <p className="text-sm text-muted">
        Page {page} of {totalPages}
      </p>
      <div className="flex flex-col gap-3 sm:flex-row">
        {page > 1 && (
          <Link to={`?page=${String(page - 1)}`} className={secondaryButton}>
            Previous page
          </Link>
        )}
        {page < totalPages && (
          <Link to={`?page=${String(page + 1)}`} className={secondaryButton}>
            Next page
          </Link>
        )}
      </div>
    </nav>
  );
}

/** Placeholder cards in the list's shape while the first page loads; the status line tells screen readers why. */
function Loading() {
  return (
    <>
      <p role="status" className="sr-only">
        Loading merchants
      </p>
      <ul aria-hidden="true" className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
        {Array.from({ length: PAGE_SIZE / 2 }, (_, i) => (
          <li key={i} className="flex animate-pulse flex-col gap-4 rounded-card border border-line p-6">
            <div className="h-8 w-2/3 rounded-control bg-surface" />
            <div className="h-6 w-1/2 rounded-control bg-surface" />
          </li>
        ))}
      </ul>
    </>
  );
}
