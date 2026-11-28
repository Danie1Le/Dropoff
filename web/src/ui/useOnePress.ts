import type { UseMutationResult } from '@tanstack/react-query';
import { useRef } from 'react';

/**
 * Sends a mutation from a button press, at most one at a time: a press while the last one is unanswered sends nothing,
 * so a double press sends one request. A ref, not `isPending`, decides, since `isPending` only changes on the next
 * render and a second press can come before it.
 */
export function useOnePress<TVariables>(
  mutation: Pick<UseMutationResult<unknown, Error, TVariables>, 'mutate'>,
): (variables: TVariables) => void {
  const sending = useRef(false);
  return (variables) => {
    if (sending.current) return;
    sending.current = true;
    mutation.mutate(variables, {
      onSettled: () => {
        sending.current = false;
      },
    });
  };
}
