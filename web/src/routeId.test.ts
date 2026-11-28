import { describe, expect, it } from 'vitest';
import { routeId } from './routeId';

describe('routeId', () => {
  it.each([
    ['1', 1],
    ['1042', 1042],
    ['007', 7],
    ['9007199254740991', 9007199254740991],
  ])('reads %s as id %i', (segment, id) => {
    expect(routeId(segment)).toBe(id);
  });

  it.each(['0', '-1', '1.5', '1e3', ' 1', 'abc', '', '9007199254740992'])('reads "%s" as no id', (segment) => {
    expect(routeId(segment)).toBeNull();
  });

  it('reads a missing segment as no id', () => {
    expect(routeId(undefined)).toBeNull();
  });
});
