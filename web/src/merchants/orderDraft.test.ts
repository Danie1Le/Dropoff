import { describe, expect, it } from 'vitest';
import { forgetQuantities, savedQuantities, saveQuantities } from './orderDraft';

describe('order draft', () => {
  it('keeps quantities per merchant until they are forgotten', () => {
    saveQuantities(1, { 11: 2, 12: 0 });
    saveQuantities(2, { 21: 1 });

    expect(savedQuantities(1)).toEqual({ 11: 2, 12: 0 });
    forgetQuantities(1);
    expect(savedQuantities(1)).toEqual({});
    expect(savedQuantities(2)).toEqual({ 21: 1 });
  });

  it('drops stored quantities that are not whole numbers from 0 to 999', () => {
    sessionStorage.setItem(
      'dropoff.orderDraft.1',
      JSON.stringify({ 11: 999, 12: 1000, 13: -1, 14: 1.5, 15: '2', 16: null }),
    );

    expect(savedQuantities(1)).toEqual({ 11: 999 });
  });

  it.each(['not json', '"text"', 'null', '7'])('reads %s as no quantities', (stored) => {
    sessionStorage.setItem('dropoff.orderDraft.1', stored);

    expect(savedQuantities(1)).toEqual({});
  });
});
