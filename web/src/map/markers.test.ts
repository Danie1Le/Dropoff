import { describe, expect, it } from 'vitest';
import { lastSeenText } from './markers';

describe('lastSeenText', () => {
  it.each([
    [15, 'Last seen 15 s ago'],
    [59, 'Last seen 59 s ago'],
    [60, 'Last seen 1 min ago'],
    [75, 'Last seen 1 min ago'],
    [3_599, 'Last seen 59 min ago'],
    [3_600, 'Last seen 1 h ago'],
    [9_000, 'Last seen 2 h ago'],
  ])('describes %i seconds as "%s"', (seconds, text) => {
    expect(lastSeenText(seconds)).toBe(text);
  });
});
