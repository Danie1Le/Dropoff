import type { UseQueryResult } from '@tanstack/react-query';
import { errorBanner } from './banner';
import { ReloadButton } from './ReloadButton';

/** The error banner for something that could not be loaded: what failed, in one sentence, and a button to reload it. */
export function LoadFailed({ message, query, noun }: { message: string; query: UseQueryResult; noun: string }) {
  return (
    <div role="alert" className={errorBanner}>
      <p>{message}</p>
      <ReloadButton query={query} noun={noun} />
    </div>
  );
}
