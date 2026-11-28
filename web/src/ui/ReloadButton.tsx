import type { UseQueryResult } from '@tanstack/react-query';
import { secondaryButton } from './buttons';

/**
 * A button that loads a query again ("Reload merchants", from the `noun` "merchants"), with a status line while it
 * does ("Loading merchants"). It is aria-disabled, not disabled, so it keeps focus while it reloads, and a press
 * during a reload sends nothing.
 */
export function ReloadButton({ query, noun }: { query: UseQueryResult; noun: string }) {
  return (
    <div className="mt-4 flex flex-col gap-3 sm:flex-row sm:items-center">
      <button
        type="button"
        aria-disabled={query.isFetching}
        className={secondaryButton}
        onClick={() => {
          if (!query.isFetching) void query.refetch();
        }}
      >
        Reload {noun}
      </button>
      {query.isFetching && <p role="status">Loading {noun}</p>}
    </div>
  );
}
