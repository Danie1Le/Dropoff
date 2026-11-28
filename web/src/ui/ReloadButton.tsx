import type { UseQueryResult } from '@tanstack/react-query';
import { PendingButton } from './PendingButton';

/**
 * A button that loads a query again ("Reload merchants", from the `noun` "merchants"), with a status line while it
 * does ("Loading merchants"). It keeps focus while it reloads, and a press during a reload sends nothing.
 */
export function ReloadButton({ query, noun }: { query: UseQueryResult; noun: string }) {
  return (
    <PendingButton
      pending={query.isFetching}
      pendingText={`Loading ${noun}`}
      className="mt-4"
      onClick={() => {
        if (!query.isFetching) void query.refetch();
      }}
    >
      {`Reload ${noun}`}
    </PendingButton>
  );
}
