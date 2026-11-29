import { Link } from 'react-router';
import { secondaryButton } from './buttons';
import { textLink } from './link';

/**
 * "Page 2 of 3" with links to the pages either side, kept in the address so a page can be reloaded or shared. `shown`
 * is the page metadata of the page on screen (Spring's zero-based `number`): numbering from it rather than the address
 * keeps the line true while the next page loads. `label` names the navigation ("Merchant pages"). A list of one page
 * shows nothing: a counter with no links would say nothing (docs/web/DESIGN.md, Paging).
 */
export function PageLinks({ shown, label }: { shown: { number: number; totalPages: number }; label: string }) {
  const page = shown.number + 1;
  const { totalPages } = shown;
  if (totalPages <= 1) return null;
  return (
    <nav aria-label={label} className="mt-8 flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
      <p className="text-footnote text-ink-2 tabular-nums">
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

/** What an address naming a page past the last one shows ("This page is past the last merchant."), with a way back. */
export function PastLastPage({ noun }: { noun: string }) {
  return (
    <p>
      This page is past the last {noun}.{' '}
      <Link to="?page=1" className={textLink}>
        Go to the first page
      </Link>
    </p>
  );
}
