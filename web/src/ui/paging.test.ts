import { describe, expect, it } from 'vitest';
import { pageFrom } from './paging';

describe('pageFrom', () => {
  it.each([
    ['1', 1],
    ['2', 2],
    ['2147483647', 2147483647],
    ['2147483648', 2147483648],
  ])('reads ?page=%s as page %i', (page, expected) => {
    expect(pageFrom(new URLSearchParams({ page }))).toBe(expected);
  });

  it.each(['0', '-1', '1.5', 'abc', '', '2147483649', 'Infinity', 'NaN'])('reads ?page=%s as page 1', (page) => {
    expect(pageFrom(new URLSearchParams({ page }))).toBe(1);
  });

  it('reads a missing page as page 1', () => {
    expect(pageFrom(new URLSearchParams())).toBe(1);
  });
});
