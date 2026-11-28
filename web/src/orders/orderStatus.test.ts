import { describe, expect, it } from 'vitest';
import { statusText, type OrderStatus } from './orderStatus';

describe('statusText', () => {
  it.each<[OrderStatus, string]>([
    ['PLACED', 'Waiting for the merchant'],
    ['ACCEPTED', 'Merchant accepted'],
    ['PREPARING', 'Being prepared'],
    ['READY', 'Ready, finding a courier'],
    ['PICKED_UP', 'On its way to you'],
    ['DELIVERED', 'Delivered'],
    ['CANCELLED', 'Cancelled'],
  ])('words %s as "%s" while no courier is assigned', (status, text) => {
    expect(statusText(status)).toBe(text);
    expect(statusText(status, false)).toBe(text);
  });

  it('words a Ready order whose courier has accepted as the courier being on the way to the merchant', () => {
    expect(statusText('READY', true)).toBe('Courier on the way to the merchant');
  });

  it.each<OrderStatus>(['PLACED', 'ACCEPTED', 'PREPARING', 'PICKED_UP', 'DELIVERED', 'CANCELLED'])(
    'words %s the same with or without a courier',
    (status) => {
      expect(statusText(status, true)).toBe(statusText(status, false));
    },
  );
});
