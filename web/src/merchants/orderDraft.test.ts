import { describe, expect, it } from 'vitest';
import { forgetDraft, saveAttempt, savedAttempt, savedQuantities, saveQuantities, startDraft } from './orderDraft';

const ATTEMPT = { body: '{"customerId":5}', key: '9dbbf48e-fd2a-41c7-b8cc-b602d3e1a6ea' };

describe('order draft', () => {
  it('keeps quantities and the last attempt per merchant until the draft is forgotten', () => {
    saveQuantities(1, { 11: 2, 12: 0 });
    saveAttempt(1, ATTEMPT);
    saveQuantities(2, { 21: 1 });

    expect(savedQuantities(1)).toEqual({ 11: 2, 12: 0 });
    expect(savedAttempt(1)).toEqual(ATTEMPT);
    expect(savedAttempt(2)).toBeNull();
    forgetDraft(1);
    expect(savedQuantities(1)).toEqual({});
    expect(savedAttempt(1)).toBeNull();
    expect(savedQuantities(2)).toEqual({ 21: 1 });
  });

  it('keeps the attempt when the quantities change, and the quantities when the attempt changes', () => {
    saveQuantities(1, { 11: 1 });
    saveAttempt(1, ATTEMPT);
    saveQuantities(1, { 11: 2 });

    expect(savedAttempt(1)).toEqual(ATTEMPT);
    saveAttempt(1, { ...ATTEMPT, key: 'other' });
    expect(savedQuantities(1)).toEqual({ 11: 2 });
  });

  it('starts a new draft in place of the old one, without its attempt', () => {
    saveQuantities(1, { 11: 1, 12: 3 });
    saveAttempt(1, ATTEMPT);

    startDraft(1, { 11: 2 });

    expect(savedQuantities(1)).toEqual({ 11: 2 });
    expect(savedAttempt(1)).toBeNull();
  });

  it('drops stored quantities that are not whole numbers from 0 to 999', () => {
    sessionStorage.setItem(
      'dropoff.orderDraft.1',
      JSON.stringify({ quantities: { 11: 999, 12: 1000, 13: -1, 14: 1.5, 15: '2', 16: null } }),
    );

    expect(savedQuantities(1)).toEqual({ 11: 999 });
  });

  it.each([
    ['no key', { body: '{}' }],
    ['a key that is not text', { body: '{}', key: 7 }],
    ['no body', { key: 'k' }],
    ['not an object', 'k'],
  ])('reads a stored attempt with %s as no attempt', (_, attempt) => {
    sessionStorage.setItem('dropoff.orderDraft.1', JSON.stringify({ quantities: { 11: 1 }, attempt }));

    expect(savedAttempt(1)).toBeNull();
    expect(savedQuantities(1)).toEqual({ 11: 1 });
  });

  it.each(['not json', '"text"', 'null', '7'])('reads %s as an empty draft', (stored) => {
    sessionStorage.setItem('dropoff.orderDraft.1', stored);

    expect(savedQuantities(1)).toEqual({});
    expect(savedAttempt(1)).toBeNull();
  });
});
