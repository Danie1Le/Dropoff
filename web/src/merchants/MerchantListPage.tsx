import { keepPreviousData, useQuery, type UseQueryResult } from '@tanstack/react-query';
import { Link, useSearchParams } from 'react-router';
import { merchantApi } from '../api/clients';
import type { components } from '../api/generated/merchant';
import { dataOf } from '../api/request';
import { LoadFailed } from '../ui/LoadFailed';
import { PageLinks, PastLastPage } from '../ui/PageLinks';
import { pageFrom, useFocusOnPageChange } from '../ui/paging';
import { pill } from '../ui/pill';
import { ReloadButton } from '../ui/ReloadButton';

type MerchantPage = components['schemas']['PagedModelMerchantResponse'];

/** Merchants per page: fills whole rows of the one-, two- and three-column grid. */
const PAGE_SIZE = 12;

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
      <h1 ref={heading} tabIndex={-1} className="text-h1 font-medium">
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
      <ul aria-busy={merchants.isPlaceholderData} className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
        {content.map((m) => (
          <li
            key={m.id}
            aria-labelledby={`merchant-${String(m.id)}`}
            className="relative flex flex-col gap-2 rounded-card border border-line bg-surface p-6 transition duration-150 ease-out hover:-translate-y-0.5"
          >
            <div className="flex items-start justify-between gap-4">
              <h2 id={`merchant-${String(m.id)}`} className="text-2xl font-medium">
                {/* The link covers the whole card, so the card opens from anywhere on it. */}
                <Link to={`/merchants/${String(m.id)}`} className="after:absolute after:inset-0 after:rounded-card">
                  {m.name}
                </Link>
              </h2>
              <span className={`mt-1 ${pill} ${m.open ? 'text-ink' : 'text-muted'}`}>
                {m.open ? 'Open' : 'Closed'}
              </span>
            </div>
            <p>{m.address}</p>
          </li>
        ))}
      </ul>
      {/* Numbered from the page shown, not the address, so it stays true while the next page loads. */}
      <PageLinks page={meta.number + 1} totalPages={meta.totalPages} label="Merchant pages" />
    </>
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
