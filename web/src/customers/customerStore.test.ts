import { describe, expect, it } from 'vitest';
import { createCustomerState, returnPathFrom } from './customerStore';

describe('returnPathFrom', () => {
  it('returns the page Create customer was opened from', () => {
    expect(returnPathFrom(createCustomerState('/merchants/1'))).toBe('/merchants/1');
    expect(returnPathFrom(createCustomerState('/?page=2'))).toBe('/?page=2');
  });

  it.each([
    ['no state', null],
    ['a state without returnTo', { other: 1 }],
    ['a returnTo that is not text', { returnTo: { pathname: '/merchants/1' } }],
    ['a returnTo outside the app', { returnTo: 'https://example.com/' }],
    ['a returnTo to another host', { returnTo: '//example.com/' }],
  ])('returns the merchants for %s', (_, state) => {
    expect(returnPathFrom(state)).toBe('/');
  });
});
