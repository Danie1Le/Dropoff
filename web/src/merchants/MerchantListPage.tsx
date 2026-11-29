import { keepPreviousData, useQuery, type UseQueryResult } from '@tanstack/react-query';
import { Link, useSearchParams } from 'react-router';
import { merchantApi, type Merchant, type MerchantPage } from '../api/clients';
import { dataOf } from '../api/request';
import { Chevron } from '../ui/Chevron';
import { groupedList, groupedRow, rowLink } from '../ui/groupedRows';
import { LoadFailed } from '../ui/LoadFailed';
import { PageLinks, PastLastPage } from '../ui/PageLinks';
import { pageFrom, useFocusOnPageChange } from '../ui/paging';
import { ReloadButton } from '../ui/ReloadButton';

/** Merchants per page: two columns of six rows from 1024px. */
const PAGE_SIZE = 12;

/** Placeholder rows per column while the first page loads: about half a page, so the screen is not left empty. */
const PLACEHOLDER_ROWS = 3;

/**
 * The page's two grouped lists (docs/web/DESIGN.md, Merchants): side by side from 1024px, and below that stacked with
 * a hairline between and squared inner corners, so they read as the one column of rows.
 */
const columns = 'grid items-start max-lg:divide-y max-lg:divide-hairline lg:grid-cols-2 lg:gap-4';
const columnList = `${groupedList} max-lg:not-last:rounded-b-none max-lg:not-first:rounded-t-none`;

/** The merchant list (M9-1): every merchant with its address and whether it is open, a page at a time. */
export function MerchantListPage() {
  const [searchParams] = useSearchParams();
  const page = pageFrom(searchParams);
  const merchants = useQuery({
    queryKey: ['merchants', page],
    queryFn: () => dataOf(merchantApi.GET('/merchants', { params: { query: { page: page - 1, size: PAGE_SIZE } } })),
    placeholderData: keepPreviousData,
  });
  const heading = useFocusOnPageChange(merchants.data?.page.number);

  return (
    <>
      <title>Merchants · Dropoff</title>
      <h1 ref={heading} tabIndex={-1} className="text-title-1">
        Merchants
      </h1>
      <div className="mt-8">
        <MerchantResults merchants={merchants} />
      </div>
    </>
  );
}

/** Whatever the list request has produced so far: placeholders, an error, an empty state or a page of merchants. */
function MerchantResults({ merchants }: { merchants: UseQueryResult<MerchantPage> }) {
  // Branch on the data, not the status: a failed background reload (window focus) sets the status to error but keeps
  // the merchants loaded, and the list stays. Reloading from the error banner shows the loading placeholders (a
  // failed query with no data goes back to pending); the empty state keeps its data.
  if (!merchants.data) {
    return merchants.isError ? (
      <LoadFailed
        message="Merchants could not be loaded; check that the services are running, then reload them."
        query={merchants}
        noun="merchants"
      />
    ) : (
      <Loading />
    );
  }
  const { content, page: meta } = merchants.data;
  if (meta.totalElements === 0) {
    // The demo seeds merchants shortly after the services start, so reloading is the useful next step.
    return (
      <div>
        <p>There are no merchants yet.</p>
        <ReloadButton query={merchants} noun="merchants" />
      </div>
    );
  }
  if (content.length === 0) {
    return (
      <PastLastPage noun="merchant" />
    );
  }
  return (
    <>
      <div aria-busy={merchants.isPlaceholderData} className={columns}>
        {inTwoColumns(content).map((column) => (
          <ul key={column[0]?.id} className={columnList}>
            {column.map((m) => (
              <MerchantRow key={m.id} merchant={m} />
            ))}
          </ul>
        ))}
      </div>
      <PageLinks shown={meta} label="Merchant pages" />
    </>
  );
}

/**
 * Splits a page into its two columns, the first half in the first (it takes the extra row of an odd page), so the
 * rows read, and tab, in the order the services sent them. A page of one merchant has one column.
 */
function inTwoColumns(merchants: Merchant[]): Merchant[][] {
  const half = Math.ceil(merchants.length / 2);
  return [merchants.slice(0, half), merchants.slice(half)].filter((column) => column.length > 0);
}

/** One merchant: its name (a heading that is the row's link), then its address and whether it is open. */
function MerchantRow({ merchant: m }: { merchant: Merchant }) {
  const headingId = `merchant-${String(m.id)}`;
  return (
    <li aria-labelledby={headingId} className={`${groupedRow} flex items-center gap-3`}>
      <div className="min-w-0 flex-1 break-words">
        <h2 id={headingId} className="text-headline">
          {/* A closed merchant stays a link; only its ink changes. */}
          <Link to={`/merchants/${String(m.id)}`} className={m.open ? rowLink : `${rowLink} text-ink-2`}>
            {m.name}
          </Link>
        </h2>
        <p className="text-subhead text-ink-2">
          <span>{m.address}</span>
          <span aria-hidden="true">{' · '}</span>
          <span>{m.open ? 'Open' : 'Closed'}</span>
        </p>
      </div>
      <Chevron />
    </li>
  );
}

/** Placeholder rows in the list's shape while the first page loads; the status line tells screen readers why. */
function Loading() {
  return (
    <>
      <p role="status" className="sr-only">
        Loading merchants
      </p>
      <div className={columns}>
        {[0, 1].map((column) => (
          <ul key={column} aria-hidden="true" className={columnList}>
            {Array.from({ length: PLACEHOLDER_ROWS }, (_, i) => (
              <li key={i} className="flex min-h-16 flex-col justify-center gap-2 px-4 py-3 motion-safe:animate-pulse">
                <div className="h-4 w-2/3 rounded-control bg-canvas" />
                <div className="h-4 w-1/2 rounded-control bg-canvas" />
              </li>
            ))}
          </ul>
        ))}
      </div>
    </>
  );
}
