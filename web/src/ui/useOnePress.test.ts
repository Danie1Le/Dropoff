import { renderHook } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { useOnePress } from './useOnePress';

/** A mutation that records each request and settles only when the test says so. */
function heldMutation() {
  const sent: string[] = [];
  let settle = () => {};
  return {
    sent,
    settle: () => {
      settle();
    },
    mutate: (variables: string, options?: { onSettled?: ((...args: never[]) => void) | undefined }) => {
      sent.push(variables);
      settle = () => options?.onSettled?.();
    },
  };
}

describe('useOnePress', () => {
  it('sends nothing more until the request in flight is answered, then sends again', () => {
    const mutation = heldMutation();
    const { result } = renderHook(() => useOnePress(mutation));

    result.current('first');
    result.current('second');
    expect(mutation.sent).toEqual(['first']);

    mutation.settle();
    result.current('third');
    expect(mutation.sent).toEqual(['first', 'third']);
  });
});
