import { describe, expect, it } from 'vitest';
import { rememberCustomers } from '../test/storage';
import { DEMO_CUSTOMER } from './backend';
import { rememberDemoCustomer } from './index';

const stored = () => JSON.parse(localStorage.getItem('dropoff.customers') ?? 'null') as unknown;

const DEMO = { id: 1, name: 'Demo customer', address: DEMO_CUSTOMER.address };
const SAM = { id: 2, name: 'Sam Lee' };

describe('rememberDemoCustomer', () => {
  it('makes the demo customer the current one on a first visit, with their address', () => {
    rememberDemoCustomer();

    expect(stored()).toEqual({ customers: [DEMO], currentId: 1 });
  });

  it('fills in the address of a demo customer remembered without one, leaving the rest as it was', () => {
    rememberCustomers([{ id: 1, name: 'Demo customer' }, SAM], 2);

    rememberDemoCustomer();

    expect(stored()).toEqual({ customers: [DEMO, SAM], currentId: 2 });
  });

  it.each([
    ['another name under the same id', { id: 1, name: 'Alex Jansen' }],
    ['an address already', { id: 1, name: 'Demo customer', address: '12 Rainey St' }],
  ])('leaves a customer with %s alone', (_, customer) => {
    rememberCustomers([customer, SAM], 1);

    rememberDemoCustomer();

    expect(stored()).toEqual({ customers: [customer, SAM], currentId: 1 });
  });
});
